import assert from "node:assert/strict";
import process from "node:process";
import test from "node:test";
import parseHandler from "../api/parse.js";
import splitHandler from "../api/split.js";
import scheduleHandler from "../api/onesignal-schedule.js";

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("split and parse handlers return fallback data when Groq is unavailable", async () => {
  const originalApiKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;

  try {
    const text = "Quiz tomorrow at 9:00 AM in Room 101";
    const splitResponse = createResponse();
    await splitHandler({ method: "POST", body: { text } }, splitResponse);

    assert.equal(splitResponse.statusCode, 200);
    assert.deepEqual(splitResponse.body, [text]);

    const parseResponse = createResponse();
    await parseHandler({ method: "POST", body: { text } }, parseResponse);

    assert.equal(parseResponse.statusCode, 200);
    assert.equal(parseResponse.body.time, "09:00");
    assert.equal(parseResponse.body.venue, "Room 101");
    assert.equal(parseResponse.body.title, "Quiz in Room 101");
  } finally {
    if (originalApiKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalApiKey;
    }
  }
});

test("split handler keeps every event with a numeric day-month date", async () => {
  const events = [
    "Quiz on 10.12.2026",
    "Exam on 11-12-26",
    "Project due 12/12/2026",
  ];
  const response = createResponse();

  await splitHandler(
    { method: "POST", body: { text: events.join("\n") } },
    response
  );

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, events);
});

test("OneSignal schedule handler rejects a missing push subscription", async () => {
  const response = createResponse();

  await scheduleHandler(
    { method: "POST", body: { event: { id: "test", title: "Test" } } },
    response
  );

  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, { error: "Invalid push subscription" });
});

test("OneSignal schedule handler reports missing server configuration", async () => {
  const originalAppId = process.env.ONESIGNAL_APP_ID;
  const originalRestKey = process.env.ONESIGNAL_REST_API_KEY;
  delete process.env.ONESIGNAL_APP_ID;
  delete process.env.ONESIGNAL_REST_API_KEY;

  try {
    const response = createResponse();
    await scheduleHandler(
      {
        method: "POST",
        body: {
          subscriptionId: "test-subscription",
          event: { id: "test", title: "Test" },
        },
      },
      response
    );

    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.body, { error: "OneSignal server configuration is missing" });
  } finally {
    if (originalAppId === undefined) {
      delete process.env.ONESIGNAL_APP_ID;
    } else {
      process.env.ONESIGNAL_APP_ID = originalAppId;
    }
    if (originalRestKey === undefined) {
      delete process.env.ONESIGNAL_REST_API_KEY;
    } else {
      process.env.ONESIGNAL_REST_API_KEY = originalRestKey;
    }
  }
});
