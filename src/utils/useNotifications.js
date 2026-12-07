import { useEffect } from 'react';

const PLANNER_KEY = "planly_planner_data";
const TIMETABLE_KEY = "planly_savedWeek";
const NOTIFICATIONS_STATE_KEY = "planly_notifications_state";

const formatTime = (hour) => {
  const totalMinutes = Math.round(hour * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const period = h >= 12 ? "PM" : "AM";
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  const minutes = String(m).padStart(2, "0");
  return `${displayHour}:${minutes} ${period}`;
};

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

    const checkNotifications = () => {
      if (Notification.permission !== "granted") return;

      let plannerData = [];
      let notifiedState = {};
      let savedWeek = {};
      let allOverrides = {};

      try {
        plannerData = JSON.parse(localStorage.getItem(PLANNER_KEY)) || [];
        notifiedState = JSON.parse(localStorage.getItem(NOTIFICATIONS_STATE_KEY)) || {};
        savedWeek = JSON.parse(localStorage.getItem(TIMETABLE_KEY)) || {};
        const overridesStr = sessionStorage.getItem("planly_timetableOverrides");
        allOverrides = overridesStr ? JSON.parse(overridesStr) : {};
      } catch (error) {
        console.error("Error reading storage for notifications:", error);
        return; // Avoid further crashes if storage is corrupt
      }

      const now = Date.now();

      plannerData.forEach(task => {
        if (!task.date || task.completed) return; // Skip if no date or already completed

        const taskId = task.id;
        if (!notifiedState[taskId]) {
          notifiedState[taskId] = [];
        }

        // Calculate absolute time of deadline
        let deadlineTime = task.date; // Midnight of the deadline day
        let hasTime = false;

        if (task.time) {
          const [hours, minutes] = task.time.split(":").map(Number);
          deadlineTime += (hours * 60 * 60 * 1000) + (minutes * 60 * 1000);
          hasTime = true;
        } else {
          // If no time is specified, assume deadline is effectively end of day, but we'll notify at 9 AM
          deadlineTime += 9 * 60 * 60 * 1000;
        }

        // Define thresholds
        const thresholds = {
          "1_week": deadlineTime - 7 * 24 * 60 * 60 * 1000,
          "3_days": deadlineTime - 3 * 24 * 60 * 60 * 1000,
          "1_day": deadlineTime - 1 * 24 * 60 * 60 * 1000,
          "0_days": deadlineTime, // On the deadline day (at 9AM if no time, or exact time)
        };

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
                  const daysLeft = Math.round((deadlineTime - now) / (24 * 60 * 60 * 1000));

                  if (key === "1_week") {
                    body = `Due in ${daysLeft > 1 ? daysLeft : 7} days`;
                  } else if (key === "3_days") {
                    body = `Due in ${daysLeft > 1 ? daysLeft : 3} days`;
                  } else if (key === "1_day") {
                    body = "Due tomorrow";
                  } else if (key === "0_days") {
                    body = hasTime ? `Due today at ${task.time}` : "Due today";
                  } else if (key === "30_mins") {
                    const minsLeft = Math.max(0, Math.round((deadlineTime - now) / 60000));
                    body = minsLeft === 0 ? `Due now (${task.time})` : `Due in ${minsLeft} minutes (${task.time})`;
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

      const todayIso = new Date().toISOString().slice(0, 10);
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

    // Check every minute
    const intervalId = setInterval(checkNotifications, 60 * 1000);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("click", requestPerm); // Fix: Remove event listener on unmount
    };
  }, []);
}
