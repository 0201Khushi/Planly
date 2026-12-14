import { useEffect } from 'react';
import { formatTime12Hour, normalizeTimeTo24Hour } from '../../lib/parse-utils.js';

const PLANNER_KEY = "planly_planner_data";
const TIMETABLE_KEY = "planly_savedWeek";
const NOTIFICATIONS_STATE_KEY = "planly_notifications_state";
const TIMETABLE_NOTIFICATION_IDS_KEY = "planly_timetable_notification_ids";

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

export function getTimetableClassOccurrences(savedWeek, overrides = {}, now = new Date(), daysAhead = 7) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const occurrences = [];

  for (let dayOffset = 0; dayOffset < daysAhead; dayOffset += 1) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + dayOffset);

    const dayName = days[date.getDay()];
    const dateKey = formatLocalIsoDate(date);
    const dayOverrides = overrides[dateKey] || { cancelled: [], postponed: {} };

    (savedWeek?.[dayName] || []).forEach((cls, originalIndex) => {
      if (dayOverrides.cancelled.includes(originalIndex)) return;
      const postponed = dayOverrides.postponed[originalIndex];
      const effectiveClass = postponed ? { ...cls, ...postponed } : cls;
      const classStart = new Date(date);
      classStart.setHours(
        Math.floor(effectiveClass.start),
        Math.round((effectiveClass.start - Math.floor(effectiveClass.start)) * 60),
        0,
        0
      );

      occurrences.push({
        id: `class_${dateKey}_${originalIndex}_${effectiveClass.subject}_${effectiveClass.start}`,
        dateKey,
        originalIndex,
        subject: effectiveClass.subject,
        venue: effectiveClass.venue || "",
        start: effectiveClass.start,
        startTimestamp: classStart.getTime(),
      });
    });
  }

  return occurrences;
}

export async function requestNotificationPermission() {
  if (!("Notification" in window)) return "unsupported";

  let permission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch (error) {
      console.error("[Planly Notifications] Native notification permission request failed:", error);
      return "denied";
    }
  }

  if (permission === "granted") {
    console.log("[Planly Notifications] Permission granted; initializing OneSignal.");
    await initializeOneSignal();
  } else {
    console.warn(`[Planly Notifications] Permission is "${permission}"; OneSignal unavailable.`);
    console.log("[Planly Notifications] Browser fallback will not run until notification permission is granted.");
  }

  return permission;
}

const ONE_SIGNAL_EXTERNAL_ID_KEY = "planly_onesignal_external_id";

export function isOneSignalSubscriptionActive() {
  return Boolean(localStorage.getItem("planly_onesignal_subscription_id"));
}

export function getOneSignalExternalId() {
  let externalId = localStorage.getItem(ONE_SIGNAL_EXTERNAL_ID_KEY);
  if (!externalId) {
    externalId =
      typeof crypto?.randomUUID === "function"
        ? crypto.randomUUID()
        : `planly_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(ONE_SIGNAL_EXTERNAL_ID_KEY, externalId);
  }
  return externalId;
}

let oneSignalInitializationPromise = null;

async function withOneSignalTimeout(promise, label, timeoutMs = 5000) {
  let timeoutId;
  const timeoutPromise = new Promise((resolve) => {
    timeoutId = window.setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });

  const result = await Promise.race([
    Promise.resolve(promise).then((value) => ({ value })),
    timeoutPromise,
  ]);
  window.clearTimeout(timeoutId);

  if (result.timedOut) {
    console.warn(`[Planly Notifications] ${label} timed out.`);
    return null;
  }
  if (typeof result.value === "undefined") return null;
  return result.value;
}

async function ensureOneSignalPageSdk() {
  const sdkUrl = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
  const existingScript = Array.from(document.scripts).find((script) =>
    script.src.includes("/sdks/web/v16/OneSignalSDK.page.js")
  );

  if (existingScript) {
    return;
  }

  await new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = sdkUrl;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

async function ensureOneSignalWorkerRegistration() {
  if (!("serviceWorker" in navigator)) {
    console.warn("[Planly Notifications] Service workers are not supported in this browser.");
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register(
      "/OneSignalSDKWorker.js",
      { scope: "/", updateViaCache: "none" }
    );
    await navigator.serviceWorker.ready;
    console.log(
      "[Planly Notifications] OneSignal service worker registered:",
      registration.active?.scriptURL || "/OneSignalSDKWorker.js"
    );
    return registration;
  } catch (error) {
    console.error("[Planly Notifications] OneSignal service worker registration failed:", error);
    return null;
  }
}

export async function initializeOneSignal() {
  const appId =
    import.meta.env.VITE_ONESIGNAL_APP_ID ||
    import.meta.env.VITE_ONE_SIGNAL_APP_ID ||
    "e910c8f2-4e6b-41cc-83e0-4d0619b6fb9c";

  if (!appId) {
    console.warn("[Planly Notifications] OneSignal App ID is not configured; using browser fallback/local timers.");
    return null;
  }

  console.log("[Planly Notifications] OneSignal App ID is configured.");

  if ("serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((registration) => {
            const scripts = [
              registration.active?.scriptURL,
              registration.waiting?.scriptURL,
              registration.installing?.scriptURL,
            ].filter(Boolean);
            return scripts.some((scriptUrl) => /\/sw\.js(?:\?|$)/i.test(scriptUrl));
          })
          .map((registration) => registration.unregister())
      );
    } catch (error) {
      console.warn("[Planly Notifications] Could not remove the legacy service worker:", error);
    }
  }

  await ensureOneSignalWorkerRegistration();

  if (oneSignalInitializationPromise) {
    return oneSignalInitializationPromise;
  }
  if (!window.OneSignalDeferred) {
    window.OneSignalDeferred = [];
  }

  await ensureOneSignalPageSdk();

  oneSignalInitializationPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const timeoutId = window.setTimeout(() => {
      localStorage.removeItem("planly_onesignal_subscription_id");
      oneSignalInitializationPromise = null;
      console.error("[Planly Notifications] OneSignal SDK callback timed out; check network access to cdn.onesignal.com and browser ad-block settings.");
      console.log("[Planly Notifications] Scheduling mode: browser fallback/local timers.");
      finish(null);
    }, 10000);

    window.OneSignalDeferred.push((OneSignal) => {
      const configure = async () => {
        window.clearTimeout(timeoutId);
        try {
          await OneSignal.init({
            appId,
            safari_web_id: "web.onesignal.auto.66c89079-ab76-4c24-84be-2fca07f56f6c",
            allowLocalhostAsSecureOrigin: true,
            serviceWorkerParam: { scope: "/" },
            serviceWorkerPath: "/OneSignalSDKWorker.js",
            notifyButton: {
              enable: true,
            },
          });
        } catch (error) {
          const alreadyInitialized =
            /already initialized/i.test(String(error?.message || error));
          if (!alreadyInitialized) {
            console.error("OneSignal initialization failed:", error);
            localStorage.removeItem("planly_onesignal_subscription_id");
            oneSignalInitializationPromise = null;
            finish(null);
            return;
          }
        }

        try {
          const pushSubscription = OneSignal.User?.PushSubscription;
          console.log("[Planly Notifications] Native notification permission:", Notification.permission);
          console.log("[Planly Notifications] OneSignal push supported:", OneSignal.Notifications?.isPushSupported());
          console.log("[Planly Notifications] OneSignal subscription opted in:", pushSubscription?.optedIn);

          if (pushSubscription?.optedIn === false) {
            console.log("[Planly Notifications] Opting this device into OneSignal push.");
            await withOneSignalTimeout(
              pushSubscription.optIn(),
              "OneSignal push opt-in",
              5000
            );
          }

          let subscriptionId = pushSubscription?.id || null;
          if (!subscriptionId && typeof pushSubscription?.getId === "function") {
            subscriptionId = await withOneSignalTimeout(
              pushSubscription.getId(),
              "OneSignal subscription ID lookup",
              5000
            );
          }

          if (!subscriptionId) {
            for (let attempt = 1; attempt <= 10 && !subscriptionId; attempt += 1) {
              await new Promise((resolve) => window.setTimeout(resolve, 300));
              subscriptionId = pushSubscription?.id || null;
              if (!subscriptionId && typeof pushSubscription?.getId === "function") {
                subscriptionId = await withOneSignalTimeout(
                  pushSubscription.getId(),
                  "OneSignal subscription ID lookup",
                  1000
                );
              }
              console.log(
                `[Planly Notifications] Subscription ID check ${attempt}/10:`,
                subscriptionId || "not ready"
              );
            }
          }

          if (subscriptionId) {
            localStorage.setItem("planly_onesignal_subscription_id", subscriptionId);
            console.log("[Planly Notifications] OneSignal ready; device subscription found.");
            console.log("[Planly Notifications] Scheduling mode: OneSignal REST API.");
          } else {
            localStorage.removeItem("planly_onesignal_subscription_id");
            console.warn("[Planly Notifications] OneSignal initialized but no push subscription ID was found.");
            console.log("[Planly Notifications] Scheduling mode: browser fallback/local timers.");
          }

          pushSubscription?.addEventListener?.("change", (event) => {
            const changedId = event?.current?.id || pushSubscription.id;
            if (changedId) {
              localStorage.setItem("planly_onesignal_subscription_id", changedId);
              console.log("[Planly Notifications] OneSignal subscription changed; new subscription ID captured.");
              console.log("[Planly Notifications] Scheduling mode: OneSignal REST API.");
            }
          });
          finish(OneSignal);
        } catch (error) {
          console.error("OneSignal login failed:", error);
          oneSignalInitializationPromise = null;
          finish(null);
        }
      };

      void configure();
    });
  });

  return oneSignalInitializationPromise;
}

export async function scheduleOneSignalEvent(task, immediate = true) {
  if (!task?.id) return null;

  let subscriptionId =
    localStorage.getItem("planly_onesignal_subscription_id");

  if (!subscriptionId) {
    await initializeOneSignal();
    subscriptionId =
      localStorage.getItem("planly_onesignal_subscription_id");
  }
  if (!subscriptionId) {
    console.log("[Planly Notifications] Scheduling mode: browser fallback/local timers.");
    return null;
  }

  const taskDeadline = getTaskDeadline(task);
  if (!taskDeadline) {
    console.error("[Planly Notifications] OneSignal scheduling skipped; event date is invalid.");
    console.log("[Planly Notifications] Scheduling mode: browser fallback/local timers.");
    return null;
  }

  const exactTimestamp = taskDeadline.hasTime
    ? new Date(taskDeadline.deadlineTime).toISOString()
    : null;
  const immediateNotification = getImmediateEventNotification(task);

  try {
    const response = await fetch("/api/onesignal-schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscriptionId,
        immediate,
        event: {
          id: task.id,
          title: task.title,
          displayTime: task.time ? formatTime12Hour(task.time) : "",
          exactTimestamp,
          immediateBody: immediateNotification?.body || "Your event was added to Planly",
        },
      }),
    });

    const payload = await response.json();
    if (!response.ok) {
      console.error("[Planly Notifications] OneSignal API scheduling failed; using browser fallback.", payload);
      console.log("[Planly Notifications] Scheduling mode: browser fallback/local timers.");
      return null;
    }

    console.log(
      `[Planly Notifications] OneSignal API scheduled event "${task.title || "Untitled event"}".`
    );
    if (payload.notificationIds?.exact) {
      console.log(
        `[Planly Notifications] Exact-time push scheduled for ${new Date(taskDeadline.deadlineTime).toLocaleString()}.`
      );
    }
    return payload.notificationIds || null;
  } catch (error) {
    console.error("[Planly Notifications] OneSignal API request failed; using browser fallback.", error);
    console.log("[Planly Notifications] Scheduling mode: browser fallback/local timers.");
    return null;
  }
}

export async function scheduleOneSignalClass(classOccurrence) {
  if (!classOccurrence?.id || !classOccurrence.subject) return null;

  let subscriptionId =
    localStorage.getItem("planly_onesignal_subscription_id");

  if (!subscriptionId) {
    await initializeOneSignal();
    subscriptionId =
      localStorage.getItem("planly_onesignal_subscription_id");
  }
  if (!subscriptionId) return null;

  const classStart = new Date(classOccurrence.startTimestamp);
  if (Number.isNaN(classStart.getTime()) || classStart.getTime() <= Date.now()) {
    return null;
  }

  const displayTime = formatTime(classOccurrence.start);
  const venueText = classOccurrence.venue ? ` at ${classOccurrence.venue}` : "";

  try {
    const response = await fetch("/api/onesignal-schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscriptionId,
        immediate: false,
        event: {
          id: classOccurrence.id,
          title: classOccurrence.subject,
          displayTime,
          exactTimestamp: classStart.toISOString(),
          reminders: [
            {
              key: "1_hour",
              timestamp: new Date(classStart.getTime() - 60 * 60 * 1000).toISOString(),
              title: `Class in 1 hour: ${classOccurrence.subject}`,
              body: `Starts at ${displayTime}${venueText}`,
            },
            {
              key: "15_mins",
              timestamp: new Date(classStart.getTime() - 15 * 60 * 1000).toISOString(),
              title: `Class in 15 minutes: ${classOccurrence.subject}`,
              body: `Starts at ${displayTime}${venueText}`,
            },
          ],
        },
      }),
    });

    const payload = await response.json();
    if (!response.ok) {
      console.error("[Planly Notifications] OneSignal class scheduling failed.", payload);
      return null;
    }
    return payload.notificationIds || null;
  } catch (error) {
    console.error("[Planly Notifications] OneSignal class scheduling request failed.", error);
    return null;
  }
}

export async function syncTimetableNotifications(savedWeekOverride = null) {
  if (!isOneSignalSubscriptionActive()) {
    await initializeOneSignal();
  }
  if (!isOneSignalSubscriptionActive()) return;

  let savedWeek = savedWeekOverride;
  if (!savedWeek) {
    try {
      savedWeek = JSON.parse(localStorage.getItem(TIMETABLE_KEY)) || {};
    } catch (error) {
      console.error("Failed to read timetable for notification sync:", error);
      savedWeek = {};
    }
  }

  let overrides = {};
  try {
    overrides = JSON.parse(localStorage.getItem("planly_timetableOverrides")) || {};
  } catch {
    overrides = {};
  }

  let previousIds = {};
  try {
    previousIds = JSON.parse(localStorage.getItem(TIMETABLE_NOTIFICATION_IDS_KEY)) || {};
  } catch {
    previousIds = {};
  }

  const occurrences = getTimetableClassOccurrences(savedWeek, overrides);
  const desiredIds = new Set(occurrences.map((occurrence) => occurrence.id));

  for (const [occurrenceId, notificationIds] of Object.entries(previousIds)) {
    if (desiredIds.has(occurrenceId)) continue;
    await cancelOneSignalEvent({ oneSignalNotificationIds: notificationIds });
  }

  const nextIds = {};
  for (const occurrence of occurrences) {
    const existingIds = previousIds[occurrence.id];
    const hasCompleteSchedule =
      existingIds?.exact &&
      existingIds?.["1_hour"] &&
      existingIds?.["15_mins"];

    if (hasCompleteSchedule) {
      nextIds[occurrence.id] = existingIds;
      continue;
    }

    if (existingIds) {
      await cancelOneSignalEvent({
        oneSignalNotificationIds: existingIds,
      });
    }

    const notificationIds = await scheduleOneSignalClass(occurrence);
    if (notificationIds) {
      nextIds[occurrence.id] = notificationIds;
    }
  }

  localStorage.setItem(TIMETABLE_NOTIFICATION_IDS_KEY, JSON.stringify(nextIds));
}

export async function cancelOneSignalEvent(task) {
  if (!task?.oneSignalNotificationIds) return;

  try {
    await fetch("/api/onesignal-cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        notificationIds: task.oneSignalNotificationIds,
      }),
    });
  } catch (error) {
    console.error("OneSignal cancellation request failed:", error);
  }
}

// Helper function to safely show a notification, checking for Service Worker first
const showNotificationSafely = async (title, options) => {
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && registration.active && registration.showNotification) {
        console.log(`[Planly Notifications] Browser fallback displayed "${title}" via service worker.`);
        await registration.showNotification(title, options);
        return;
      }
    }
    // Fallback for desktop browsers without SW (or if SW failed)
    console.log(`[Planly Notifications] Browser fallback displayed "${title}" via Notification API.`);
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

    void initializeOneSignal();

    const exactTimers = new Map();
    console.log("[Planly Notifications] Legacy polling/timer logic enabled as a fallback.");
    console.log("[Planly Notifications] Reminder poll interval: 15 seconds.");

    const scheduleExactNotifications = (plannerData, notifiedState) => {
      const activeTaskIds = new Set();

      plannerData.forEach((task) => {
        if (!task?.id || task.completed) return;
        if (isOneSignalSubscriptionActive()) {
          return;
        }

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
          console.log(
            `[Planly Notifications] Exact-time local timer fired for task ${taskId}; rechecking notification state.`
          );
          checkNotifications();
        }, delay);

        exactTimers.set(taskId, {
          timerId,
          deadlineTime: taskDeadline.deadlineTime,
        });
        console.log(
          `[Planly Notifications] Exact-time local timer scheduled for ${new Date(taskDeadline.deadlineTime).toLocaleString()} (task ${taskId}).`
        );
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
        const overridesStr = localStorage.getItem("planly_timetableOverrides");
        allOverrides = overridesStr ? JSON.parse(overridesStr) : {};
      } catch (error) {
        console.error("Error reading storage for notifications:", error);
        return; // Avoid further crashes if storage is corrupt
      }

      const now = Date.now();
      scheduleExactNotifications(plannerData, notifiedState);

      immediateTasks.forEach((task) => {
        if (!task?.id || task.completed) return;
        if (isOneSignalSubscriptionActive()) {
          console.log(
            `[Planly Notifications] Skipping browser immediate notification for "${task.title || "Untitled event"}"; OneSignal REST API owns delivery.`
          );
          return;
        }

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

        if (hasTime && now >= deadlineTime && !isOneSignalSubscriptionActive()) {
          const exactKey = "exact_time";
          if (!notifiedState[taskId].includes(exactKey)) {
            const exactNotification = getExactEventNotification(task, now);
            if (exactNotification) {
              console.log(
                `[Planly Notifications] Exact-time browser fallback triggered for "${task.title || "Untitled event"}".`
              );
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
        if (isOneSignalSubscriptionActive()) {
          return;
        }

        if (now >= classStartTime && now < classStartTime + 60 * 1000) {
          const exactKey = "exact_time";
          if (!notifiedState[classId].includes(exactKey)) {
            showNotificationSafely(`Now: ${cls.subject}`, {
              body: `Starts now at ${formatTime(cls.start)}${cls.venue ? ` at ${cls.venue}` : ""}`,
              tag: `${classId}_${exactKey}`,
            });
            notifiedState[classId].push(exactKey);
          }
        }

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

    const syncExistingTimedEvents = async () => {
      if (Notification.permission !== "granted") return;

      try {
        await syncTimetableNotifications();

        const storedTasks = JSON.parse(localStorage.getItem(PLANNER_KEY)) || [];
        if (!Array.isArray(storedTasks)) return;

        let changed = false;
        const updatedTasks = await Promise.all(
          storedTasks.map(async (task) => {
            if (
              !task?.time ||
              task.completed ||
              task.oneSignalNotificationIds?.exact
            ) {
              return task;
            }

            const notificationIds = await scheduleOneSignalEvent(task, false);
            if (!notificationIds?.exact) return task;

            changed = true;
            return { ...task, oneSignalNotificationIds: notificationIds };
          })
        );

        if (changed) {
          localStorage.setItem(PLANNER_KEY, JSON.stringify(updatedTasks));
        }
      } catch (error) {
        console.error("Failed to sync existing timed events with OneSignal:", error);
      }
    };

    void syncExistingTimedEvents();

    const handlePlannerUpdated = (event) => {
      const immediateTasks = Array.isArray(event?.detail?.tasks)
        ? event.detail.tasks
        : [];

      if (Notification.permission === "granted") {
        checkNotifications(immediateTasks, immediateTasks);
      }
    };

    const handleStorageUpdated = (event) => {
      if (event.key === PLANNER_KEY || event.key === NOTIFICATIONS_STATE_KEY) {
        checkNotifications();
      }
      if (event.key === TIMETABLE_KEY) {
        void syncTimetableNotifications();
      }
    };

    const handleVisibilityChanged = () => {
      if (document.visibilityState === "visible") {
        checkNotifications();
        void syncTimetableNotifications();
      }
    };

    window.addEventListener("planly:planner-updated", handlePlannerUpdated);
    window.addEventListener("storage", handleStorageUpdated);
    document.addEventListener("visibilitychange", handleVisibilityChanged);

    // Check frequently so timed events notify close to their exact local time.
    const intervalId = setInterval(checkNotifications, 15 * 1000);
    const timetableSyncIntervalId = setInterval(() => {
      void syncTimetableNotifications();
    }, 60 * 60 * 1000);

    return () => {
      clearInterval(intervalId);
      clearInterval(timetableSyncIntervalId);
      exactTimers.forEach((timer) => window.clearTimeout(timer.timerId));
      exactTimers.clear();
      window.removeEventListener("planly:planner-updated", handlePlannerUpdated);
      window.removeEventListener("storage", handleStorageUpdated);
      document.removeEventListener("visibilitychange", handleVisibilityChanged);
    };
  }, []);
}
