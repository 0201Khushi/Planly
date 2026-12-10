import assert from "node:assert/strict";
import test from "node:test";
import {
  applyRuleBasedExtraction,
  extractDateFromText,
  formatTime12Hour,
  normalizeTimeTo24Hour,
} from "../lib/parse-utils.js";

test("fills missing fields from the original message and removes date/time from title", () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const expectedDate = [
    tomorrow.getFullYear(),
    String(tomorrow.getMonth() + 1).padStart(2, "0"),
    String(tomorrow.getDate()).padStart(2, "0"),
  ].join("-");
  const result = applyRuleBasedExtraction(
    "Biology quiz tomorrow at 9:30 PM in Room 204",
    {}
  );

  assert.equal(result.date, expectedDate);
  assert.equal(result.time, "21:30");
  assert.equal(formatTime12Hour(result.time), "9:30 PM");
  assert.equal(result.venue, "Room 204");
  assert.equal(result.title, "Biology quiz in Room 204");
});

test("keeps supplied values while cleaning temporal details from the event title", () => {
  const result = applyRuleBasedExtraction(
    "Exam on 12 December at 13:00 in FN-1",
    {
      title: "Exam on 12 December at 13:00",
      date: "2027-12-12",
      time: "1:00 PM",
      venue: "Auditorium",
    }
  );

  assert.equal(result.title, "Exam");
  assert.equal(result.date, "2027-12-12");
  assert.equal(result.time, "13:00");
  assert.equal(formatTime12Hour(result.time), "1:00 PM");
  assert.equal(result.venue, "Auditorium");
});

test("extracts numeric dates and 24-hour times", () => {
  const dateFormats = [
    "10.12.2026",
    "10.12.26",
    "10-12-2026",
    "10-12-26",
    "10/12/2026",
    "10/12/26",
  ];

  for (const dateText of dateFormats) {
    assert.equal(extractDateFromText(dateText), "2026-12-10");
  }

  const result = applyRuleBasedExtraction("Project review on 07.11.25 at 14:30", {});

  assert.equal(result.date, "2025-11-07");
  assert.equal(result.time, "14:30");
  assert.equal(formatTime12Hour(result.time), "2:30 PM");
  assert.equal(result.title, "Project review");
});

test("extracts month-name dates in either order, with or without ordinal suffixes", () => {
  const dateFormsWithYear = [
    "Dec 10 2027",
    "10 Dec 2027",
    "10th Dec 2027",
    "Dec 10th 2027",
  ];

  for (const dateText of dateFormsWithYear) {
    assert.equal(extractDateFromText(dateText), "2027-12-10");
  }

  const dateFormsWithoutYear = ["Dec 10", "10 Dec", "10th Dec", "Dec 10th"];
  const inferredDates = dateFormsWithoutYear.map(extractDateFromText);
  assert.ok(inferredDates.every((date) => date === inferredDates[0]));
});

test("normalizes a month-name date returned by the LLM", () => {
  const result = applyRuleBasedExtraction("Quiz on Dec 10", {
    title: "Quiz",
    date: "Dec 10",
  });

  assert.equal(result.date, extractDateFromText("Dec 10"));
});

test("normalizes 12-hour and 24-hour values and formats display consistently", () => {
  assert.equal(normalizeTimeTo24Hour("9:30 AM"), "09:30");
  assert.equal(normalizeTimeTo24Hour("12:05 AM"), "00:05");
  assert.equal(normalizeTimeTo24Hour("12:05 PM"), "12:05");
  assert.equal(normalizeTimeTo24Hour("14:30"), "14:30");
  assert.equal(formatTime12Hour("00:05"), "12:05 AM");
  assert.equal(formatTime12Hour("12:05"), "12:05 PM");
  assert.equal(formatTime12Hour("14:30"), "2:30 PM");
});

test("extracts relative weekdays and time-of-day phrases", () => {
  const result = applyRuleBasedExtraction(
    "Project demo next Friday evening",
    {}
  );

  const target = new Date();
  target.setDate(target.getDate() + ((5 - target.getDay() + 7) % 7) + 7);
  const expectedDate = [
    target.getFullYear(),
    String(target.getMonth() + 1).padStart(2, "0"),
    String(target.getDate()).padStart(2, "0"),
  ].join("-");

  assert.equal(result.date, expectedDate);
  assert.equal(result.time, "Evening");
  assert.equal(result.title, "Project demo");
});
