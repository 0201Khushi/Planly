import { useEffect } from 'react';
import { formatTime12Hour, normalizeTimeTo24Hour } from '../../lib/parse-utils.js';

const PLANNER_KEY = "planly_planner_data";
const TIMETABLE_KEY = "planly_savedWeek";
const NOTIFICATIONS_STATE_KEY = "planly_notifications_state";

export function getLocalMidnight(value) {
  let date;

  if (typeof value === "number") {
    date = new Date(value);
  } else if (typeof value === "string") {
    const isoDate = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoDate) {
      date = new Date(
        Number(isoDate[1]),
        Number(isoDate[2]) - 1,
        Number(isoDate[3])
      );
    } else {
      const parsed = new Date(value);
      date = Number.isNaN(parsed.getTime()) ? null : parsed;
    }
  }

  if (!date || Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date;
}

function addCalendarDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function getCalendarDayDistance(deadlineDate, now) {
  const deadlineMidnight = getLocalMidnight(deadlineDate);
  if (!deadlineMidnight) return null;

  const nowMidnight = new Date(now);
  nowMidnight.setHours(0, 0, 0, 0);

  return Math.round(
    (Date.UTC(
      deadlineMidnight.getFullYear(),
      deadlineMidnight.getMonth(),
      deadlineMidnight.getDate()
    ) -
      Date.UTC(
        nowMidnight.getFullYear(),
        nowMidnight.getMonth(),
        nowMidnight.getDate()
      )) /
      (24 * 60 * 60 * 1000)
  );
}

export function getTaskDeadline(task) {
  const dateMidnight = getLocalMidnight(task?.date);
  if (!dateMidnight) return null;

  if (task.time) {
    const normalizedTime = normalizeTimeTo24Hour(task.time);
    if (normalizedTime) {
      const [hours, minutes] = normalizedTime.split(":").map(Number);
      dateMidnight.setHours(hours, minutes, 0, 0);
      return { deadlineTime: dateMidnight.getTime(), hasTime: true };
    }
  }

  dateMidnight.setHours(9, 0, 0, 0);
  return { deadlineTime: dateMidnight.getTime(), hasTime: false };
}

export function getImmediateEventNotification(task, now = Date.now()) {
  if (!task?.date || task.completed) return null;

  const taskDeadline = getTaskDeadline(task);
  if (!taskDeadline) return null;

  const daysLeft = getCalendarDayDistance(task.date, now);
  if (daysLeft === null || daysLeft < 0) return null;

  const displayTime = task.time ? formatTime12Hour(task.time) : "";
  let body;

  if (daysLeft === 0) {
    body = displayTime ? `Due today at ${displayTime}` : "Due today";
  } else if (daysLeft === 1) {
    body = displayTime ? `Due tomorrow at ${displayTime}` : "Due tomorrow";
  } else {
    body = displayTime
      ? `Due in ${daysLeft} days at ${displayTime}`
      : `Due in ${daysLeft} days`;
  }

  return {
    title: `Event added: ${task.title || "Untitled event"}`,
    body,
  };
}

export function getExactEventNotification(task, now = Date.now()) {
  const taskDeadline = getTaskDeadline(task);
  if (!taskDeadline?.hasTime) return null;

  if (now < taskDeadline.deadlineTime) return null;

  return {
    title: `Now: ${task.title || "Untitled event"}`,
    body: `Starts now at ${formatTime12Hour(task.time)}`,
  };
}

function formatLocalIsoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDeadlineThreshold(deadlineMidnight, daysBefore, deadlineTime) {
  const threshold = addCalendarDays(deadlineMidnight, -daysBefore);
  const deadlineDate = new Date(deadlineTime);
  threshold.setHours(
    deadlineDate.getHours(),
    deadlineDate.getMinutes(),
    0,
    0
  );
  return threshold.getTime();
}

const formatTime = (hour) => {
  const totalMinutes = Math.round(hour * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const period = h >= 12 ? "PM" : "AM";
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  const minutes = String(m).padStart(2, "0");
  return `${displayHour}:${minutes} ${period}`;
};

export async function requestNotificationPermission() {
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";

  try {
    return await Notification.requestPermission();
  } catch (error) {
    console.error("Failed to request notification permission:", error);
    return "denied";
  }
}

// Helper function to safely show a notification, checking for Service Worker first
const showNotificationSafely = async (title, options) => {
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && registration.active && registration.showNotification) {
        await registration.showNotification(title, options);
        return;
      }
    }
    // Fallback for desktop browsers without SW (or if SW failed)
    new Notification(title, options);
  } catch (error) {
    console.error("Failed to show notification:", error);
  }
};

export function useNotifications() {
  useEffect(() => {
    // Check if browser supports notifications
    if (!("Notification" in window)) {
      console.warn("This browser does not support desktop notification");
      return;
    }

    const exactTimers = new Map();

    const scheduleExactNotifications = (plannerData, notifiedState) => {
      const activeTaskIds = new Set();

      plannerData.forEach((task) => {
        if (!task?.id || task.completed) return;

        const taskDeadline = getTaskDeadline(task);
        if (!taskDeadline?.hasTime) return;

        const taskId = String(task.id);
        activeTaskIds.add(taskId);

        if (notifiedState[taskId]?.includes("exact_time")) return;

        const delay = taskDeadline.deadlineTime - Date.now();
        if (delay <= 0) return;

        if (delay > 2147483647) return;
        const existingTimer = exactTimers.get(taskId);
        if (existingTimer?.deadlineTime === taskDeadline.deadlineTime) return;
        if (existingTimer) {
          window.clearTimeout(existingTimer.timerId);
          exactTimers.delete(taskId);
        }

        const timerId = window.setTimeout(() => {
          exactTimers.delete(taskId);
          checkNotifications();
        }, delay);

        exactTimers.set(taskId, {
          timerId,
          deadlineTime: taskDeadline.deadlineTime,
        });
      });

      exactTimers.forEach((timer, taskId) => {
        if (!activeTaskIds.has(taskId)) {
          window.clearTimeout(timer.timerId);
          exactTimers.delete(taskId);
        }
      });
    };

    const checkNotifications = (plannerOverride = null, immediateTasks = []) => {
      if (Notification.permission !== "granted") return;

      let plannerData = [];
      let notifiedState = {};
      let savedWeek = {};
      let allOverrides = {};

      try {
        plannerData = JSON.parse(localStorage.getItem(PLANNER_KEY)) || [];
        if (Array.isArray(plannerOverride)) {
          const mergedTasks = new Map(plannerData.map((task) => [task.id, task]));
          plannerOverride.forEach((task) => mergedTasks.set(task.id, task));
          plannerData = [...mergedTasks.values()];
        }
        notifiedState = JSON.parse(localStorage.getItem(NOTIFICATIONS_STATE_KEY)) || {};
        savedWeek = JSON.parse(localStorage.getItem(TIMETABLE_KEY)) || {};
        const overridesStr = sessionStorage.getItem("planly_timetableOverrides");
        allOverrides = overridesStr ? JSON.parse(overridesStr) : {};
      } catch (error) {
        console.error("Error reading storage for notifications:", error);
        return; // Avoid further crashes if storage is corrupt
      }

      const now = Date.now();
      scheduleExactNotifications(plannerData, notifiedState);

      immediateTasks.forEach((task) => {
        if (!task?.id || task.completed) return;

        const taskId = task.id;
        const createdKey = `created_${taskId}`;
        if (notifiedState[taskId]?.includes(createdKey)) return;

        const immediateNotification = getImmediateEventNotification(task, now);
        if (!immediateNotification) return;

        showNotificationSafely(immediateNotification.title, {
          body: immediateNotification.body,
          tag: createdKey,
        });

        if (!notifiedState[taskId]) notifiedState[taskId] = [];
        notifiedState[taskId].push(createdKey);
      });

      plannerData.forEach(task => {
        if (!task.date || task.completed) return; // Skip if no date or already completed

        const taskId = task.id;
        if (!notifiedState[taskId]) {
          notifiedState[taskId] = [];
        }

        const taskDeadline = getTaskDeadline(task);
        if (!taskDeadline) return;

        const { deadlineTime, hasTime } = taskDeadline;
        const deadlineMidnight = getLocalMidnight(task.date);
        const daysLeft = getCalendarDayDistance(task.date, now);
        if (daysLeft === null || daysLeft < 0) return;

        if (hasTime && now >= deadlineTime) {
          const exactKey = "exact_time";
          if (!notifiedState[taskId].includes(exactKey)) {
            const exactNotification = getExactEventNotification(task, now);
            if (exactNotification) {
              showNotificationSafely(exactNotification.title, {
                body: exactNotification.body,
                tag: `task_${taskId}_${exactKey}`,
              });
            }
            notifiedState[taskId].push(exactKey);
          }
        }

        const thresholds = {};

        if (daysLeft >= 7) {
          thresholds["1_week"] = getDeadlineThreshold(deadlineMidnight, 7, deadlineTime);
        }
        if (daysLeft >= 3) {
          thresholds["3_days"] = getDeadlineThreshold(deadlineMidnight, 3, deadlineTime);
        }
        if (daysLeft >= 1) {
          thresholds["1_day"] = getDeadlineThreshold(deadlineMidnight, 1, deadlineTime);
        }
        if (!hasTime) {
          thresholds["0_days"] = deadlineTime;
        }

        if (hasTime) {
          thresholds["30_mins"] = deadlineTime - 30 * 60 * 1000;
        }

        // Sort thresholds from most recent to oldest
        const sortedThresholdKeys = Object.keys(thresholds).sort((a, b) => thresholds[b] - thresholds[a]);
        let triggeredAny = false;

        for (const key of sortedThresholdKeys) {
          const thresholdTime = thresholds[key];

          if (now >= thresholdTime) {
            if (!notifiedState[taskId].includes(key)) {
              if (now < deadlineTime + (hasTime ? 2 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000)) {
                if (!triggeredAny) {
                  const title = `Reminder: ${task.title}`;
                  let body = "";
                  const currentDaysLeft = getCalendarDayDistance(task.date, now) ?? 0;

                  if (key === "1_week") {
                    body = `Due in ${Math.max(7, currentDaysLeft)} days`;
                  } else if (key === "3_days") {
                    body = `Due in ${Math.max(3, currentDaysLeft)} days`;
                  } else if (key === "1_day") {
                    body = currentDaysLeft === 1 ? "Due tomorrow" : "Due today";
                  } else if (key === "0_days") {
                    body = hasTime
                      ? `Due today at ${formatTime12Hour(task.time)}`
                      : "Due today";
                  } else if (key === "30_mins") {
                    const minsLeft = Math.max(0, Math.round((deadlineTime - now) / 60000));
                    const displayTime = formatTime12Hour(task.time);
                    body = minsLeft === 0
                      ? `Due now (${displayTime})`
                      : `Due in ${minsLeft} minutes (${displayTime})`;
                  }

                  showNotificationSafely(title, { body, tag: `task_${taskId}` });
                  triggeredAny = true;
                }
              }
              notifiedState[taskId].push(key);
            }
          }
        }
      });

      // --- TIMETABLE CLASSES ---
      const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const todayDay = days[new Date().getDay()];
      const baseTodayClasses = savedWeek[todayDay] || [];

      const todayIso = formatLocalIsoDate(new Date());
      const todayOverrides = allOverrides[todayIso] || { cancelled: [], postponed: {} };

      const todayClasses = baseTodayClasses
        .map((cls, idx) => ({ ...cls, originalIndex: idx }))
        .filter(cls => !todayOverrides.cancelled.includes(cls.originalIndex))
        .map(cls => {
          const postponed = todayOverrides.postponed[cls.originalIndex];
          return postponed ? { ...cls, ...postponed } : cls;
        });

      const todayMidnight = new Date();
      todayMidnight.setHours(0, 0, 0, 0);
      const midnightMs = todayMidnight.getTime();

      todayClasses.forEach((cls) => {
        const classId = `class_${midnightMs}_${cls.subject}_${cls.start}`;
        if (!notifiedState[classId]) {
          notifiedState[classId] = [];
        }

        const classStartTime = midnightMs + Number(cls.start) * 60 * 60 * 1000;
        const classReminders = [
          { key: "1_hour", time: classStartTime - 60 * 60 * 1000 },
          { key: "15_mins", time: classStartTime - 15 * 60 * 1000 },
        ];

        classReminders.forEach((reminder, index) => {
          if (notifiedState[classId].includes(reminder.key)) return;

          const nextReminderTime = classReminders[index + 1]?.time;
          const isWithinReminderWindow =
            now >= reminder.time && (nextReminderTime === undefined || now < nextReminderTime);

          if (isWithinReminderWindow && now < classStartTime) {
            const title = `Class Reminder: ${cls.subject}`;
            const diffMins = Math.round((classStartTime - now) / 60000);
            const timeString = formatTime(cls.start);
            const body = `Starts in ${diffMins} minutes (${timeString})${cls.venue ? ` at ${cls.venue}` : ""}`;

            showNotificationSafely(title, { body, tag: `${classId}_${reminder.key}` });
          }

          if (now >= reminder.time) notifiedState[classId].push(reminder.key);
        });
      });

      try {
        localStorage.setItem(NOTIFICATIONS_STATE_KEY, JSON.stringify(notifiedState));
      } catch (error) {
        console.error("Error writing storage for notifications:", error);
      }
    };

    // Check immediately on mount
    checkNotifications();

    // Ask for permission on first user interaction to bypass browser blocking
    const requestPerm = async () => {
      if (Notification.permission === "default") {
        try {
          const perm = await Notification.requestPermission();
          if (perm === "granted") {
            checkNotifications();
          }
        } catch (error) {
          console.error("Error requesting permission", error);
        }
      }
      document.removeEventListener("click", requestPerm);
    };
    
    document.addEventListener("click", requestPerm);

    const handlePlannerUpdated = (event) => {
      const immediateTasks = Array.isArray(event?.detail?.tasks)
        ? event.detail.tasks
        : [];

      if (Notification.permission === "granted") {
        checkNotifications(immediateTasks, immediateTasks);
      } else if (Notification.permission === "default") {
        Notification.requestPermission()
          .then((permission) => {
            if (permission === "granted") {
              checkNotifications(immediateTasks, immediateTasks);
            }
          })
          .catch((error) => {
            console.error("Failed to request notification permission:", error);
          });
      }
    };

    const handleStorageUpdated = (event) => {
      if (event.key === PLANNER_KEY || event.key === NOTIFICATIONS_STATE_KEY) {
        checkNotifications();
      }
    };

    const handleVisibilityChanged = () => {
      if (document.visibilityState === "visible") {
        checkNotifications();
      }
    };

    window.addEventListener("planly:planner-updated", handlePlannerUpdated);
    window.addEventListener("storage", handleStorageUpdated);
    document.addEventListener("visibilitychange", handleVisibilityChanged);

    // Check frequently so timed events notify close to their exact local time.
    const intervalId = setInterval(checkNotifications, 15 * 1000);

    return () => {
      clearInterval(intervalId);
      exactTimers.forEach((timer) => window.clearTimeout(timer.timerId));
      exactTimers.clear();
      document.removeEventListener("click", requestPerm); // Fix: Remove event listener on unmount
      window.removeEventListener("planly:planner-updated", handlePlannerUpdated);
      window.removeEventListener("storage", handleStorageUpdated);
      document.removeEventListener("visibilitychange", handleVisibilityChanged);
    };
  }, []);
}
