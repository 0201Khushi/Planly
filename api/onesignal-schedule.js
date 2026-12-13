import process from "node:process";

const ONESIGNAL_API_URL = "https://api.onesignal.com";

function jsonResponse(res, status, payload) {
  res.status(status);
  return res.json(payload);
}

async function sendOneSignalRequest(path, method, restApiKey, body) {
  let response;
  try {
    response = await fetch(`${ONESIGNAL_API_URL}${path}`, {
      method,
      headers: {
        "Authorization": `Key ${restApiKey}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new Error(`OneSignal request failed: ${error?.message || String(error)}`);
  }

  const payload = await response.json();
  if (!response.ok) {
    return { response, payload, ok: false };
  }
  return { response, payload, ok: true };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return jsonResponse(res, 405, { error: "Method not allowed" });
  }

  const { subscriptionId, event, immediate = true } = req.body || {};
  const appId =
    process.env.ONESIGNAL_APP_ID ||
    process.env.ONE_SIGNAL_APP_ID;
  const restApiKey =
    process.env.ONESIGNAL_REST_API_KEY ||
    process.env.ONE_SIGNAL_REST_API_KEY;

  if (typeof subscriptionId !== "string" || !subscriptionId.trim()) {
    return jsonResponse(res, 400, { error: "Invalid push subscription" });
  }
  if (!event?.id) {
    return jsonResponse(res, 400, { error: "Invalid push subscription or event" });
  }
  if (!appId || !restApiKey) {
    return jsonResponse(res, 503, { error: "OneSignal server configuration is missing" });
  }

  const title = String(event.title || "Planly event").slice(0, 100);
  const displayTime = String(event.displayTime || "").trim();
  const exactBody = displayTime ? `Starts now at ${displayTime}` : "The event starts now";
  const notificationIds = {};
  const targeting = { include_subscription_ids: [subscriptionId] };

  if (immediate) {
    let result;
    try {
      result = await sendOneSignalRequest("/notifications", "POST", restApiKey, {
        app_id: appId,
        ...targeting,
        headings: { en: `Event added: ${title}` },
        contents: { en: event.immediateBody || "Your event was added to Planly" },
        data: { eventId: String(event.id), type: "event_added" },
      });
    } catch (error) {
      console.error("OneSignal immediate scheduling request failed:", error.message);
      return jsonResponse(res, 502, { error: "OneSignal scheduling service unavailable" });
    }
    if (!result.ok) {
      console.error("OneSignal immediate scheduling rejected:", result.payload);
      return jsonResponse(res, result.response.status, { error: "OneSignal immediate notification failed", details: result.payload });
    }
    notificationIds.immediate = result.payload.id;
  }

  const exactTimestamp = event.exactTimestamp;
  if (exactTimestamp) {
    const exactDate = new Date(exactTimestamp);
    if (!Number.isNaN(exactDate.getTime()) && exactDate.getTime() > Date.now()) {
      let result;
      try {
        result = await sendOneSignalRequest("/notifications", "POST", restApiKey, {
          app_id: appId,
          ...targeting,
          headings: { en: `Now: ${title}` },
          contents: { en: exactBody },
          send_after: exactDate.toISOString(),
          data: { eventId: String(event.id), type: "exact_event_time" },
        });
      } catch (error) {
        console.error("OneSignal exact-time scheduling request failed:", error.message);
        return jsonResponse(res, 502, { error: "OneSignal scheduling service unavailable" });
      }
      if (!result.ok) {
        console.error("OneSignal exact-time scheduling rejected:", result.payload);
        return jsonResponse(res, result.response.status, { error: "OneSignal exact-time notification failed", details: result.payload });
      }
      notificationIds.exact = result.payload.id;
    }
  }

  const reminders = Array.isArray(event.reminders) ? event.reminders : [];
  for (const reminder of reminders) {
    const reminderDate = new Date(reminder.timestamp);
    if (!reminder.key || Number.isNaN(reminderDate.getTime()) || reminderDate.getTime() <= Date.now()) {
      continue;
    }

    let result;
    try {
      result = await sendOneSignalRequest("/notifications", "POST", restApiKey, {
        app_id: appId,
        ...targeting,
        headings: { en: String(reminder.title || `Reminder: ${title}`).slice(0, 100) },
        contents: { en: String(reminder.body || `Reminder for ${title}`).slice(0, 100) },
        send_after: reminderDate.toISOString(),
        data: {
          eventId: String(event.id),
          type: String(reminder.key),
        },
      });
    } catch (error) {
      console.error("OneSignal reminder scheduling request failed:", error.message);
      return jsonResponse(res, 502, { error: "OneSignal scheduling service unavailable" });
    }
    if (!result.ok) {
      console.error("OneSignal reminder scheduling rejected:", result.payload);
      return jsonResponse(res, result.response.status, {
        error: "OneSignal reminder notification failed",
        details: result.payload,
      });
    }
    notificationIds[String(reminder.key)] = result.payload.id;
  }

  return jsonResponse(res, 200, { notificationIds });
}
