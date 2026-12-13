import process from "node:process";

const ONESIGNAL_API_URL = "https://api.onesignal.com";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405);
    return res.json({ error: "Method not allowed" });
  }

  const { notificationIds } = req.body || {};
  const appId =
    process.env.ONESIGNAL_APP_ID ||
    process.env.ONE_SIGNAL_APP_ID;
  const restApiKey =
    process.env.ONESIGNAL_REST_API_KEY ||
    process.env.ONE_SIGNAL_REST_API_KEY;

  if (!appId || !restApiKey) {
    res.status(503);
    return res.json({ error: "OneSignal server configuration is missing" });
  }

  const ids = notificationIds && typeof notificationIds === "object"
    ? Object.values(notificationIds).filter((value) => typeof value === "string")
    : [];

  for (const notificationId of ids) {
    try {
      await fetch(
        `${ONESIGNAL_API_URL}/notifications/${encodeURIComponent(notificationId)}?app_id=${encodeURIComponent(appId)}`,
        {
          method: "DELETE",
          headers: { "Authorization": `Key ${restApiKey}` },
        }
      );
    } catch (error) {
      console.error("OneSignal cancellation request failed:", error);
      return res.status(502).json({ error: "OneSignal scheduling service unavailable" });
    }
  }

  return res.status(200).json({ cancelled: ids.length });
}
