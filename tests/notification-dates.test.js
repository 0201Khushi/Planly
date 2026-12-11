import assert from "node:assert/strict";
import test from "node:test";
import {
  getCalendarDayDistance,
  getExactEventNotification,
  getImmediateEventNotification,
  getLocalMidnight,
  getTaskDeadline,
  getTimetableClassOccurrences,
} from "../src/utils/useNotifications.js";

test("calculates today and tomorrow using local calendar dates", () => {
  const today = new Date(2026, 11, 10, 12, 0, 0);
  const todayDate = new Date(2026, 11, 10).getTime();
  const tomorrowDate = new Date(2026, 11, 11).getTime();

  assert.equal(getCalendarDayDistance(todayDate, today), 0);
  assert.equal(getCalendarDayDistance(tomorrowDate, today), 1);
  assert.equal(getCalendarDayDistance("2026-12-10", today), 0);
  assert.equal(getCalendarDayDistance("2026-12-11", today), 1);
});

test("normalizes numeric and ISO stored dates to local midnight", () => {
  const numericMidnight = getLocalMidnight(new Date(2026, 11, 10).getTime());
  const isoMidnight = getLocalMidnight("2026-12-10");

  assert.equal(numericMidnight?.getFullYear(), 2026);
  assert.equal(numericMidnight?.getMonth(), 11);
  assert.equal(numericMidnight?.getDate(), 10);
  assert.equal(numericMidnight?.getHours(), 0);
  assert.equal(isoMidnight?.getTime(), numericMidnight?.getTime());
});

test("combines 24-hour task time with the local event date", () => {
  const deadline = getTaskDeadline({
    date: new Date(2026, 11, 10).getTime(),
    time: "14:30",
  });

  const deadlineDate = new Date(deadline.deadlineTime);
  assert.equal(deadline.hasTime, true);
  assert.equal(deadlineDate.getFullYear(), 2026);
  assert.equal(deadlineDate.getMonth(), 11);
  assert.equal(deadlineDate.getDate(), 10);
  assert.equal(deadlineDate.getHours(), 14);
  assert.equal(deadlineDate.getMinutes(), 30);
});

test("creates an immediate today or tomorrow notification for a newly added event", () => {
  const now = new Date(2026, 11, 10, 12, 0, 0);
  const today = getImmediateEventNotification({
    title: "Project review",
    date: new Date(2026, 11, 10).getTime(),
    time: "14:30",
  }, now);
  const tomorrow = getImmediateEventNotification({
    title: "Quiz",
    date: new Date(2026, 11, 11).getTime(),
    time: "09:00",
  }, now);

  assert.equal(today?.title, "Event added: Project review");
  assert.equal(today?.body, "Due today at 2:30 PM");
  assert.equal(tomorrow?.title, "Event added: Quiz");
  assert.equal(tomorrow?.body, "Due tomorrow at 9:00 AM");
});

test("creates a separate notification at the exact event time", () => {
  const event = {
    title: "Project review",
    date: new Date(2026, 11, 10).getTime(),
    time: "14:30",
  };

  const before = getExactEventNotification(
    event,
    new Date(2026, 11, 10, 14, 29, 59)
  );
  const atTime = getExactEventNotification(
    event,
    new Date(2026, 11, 10, 14, 30, 0)
  );

  assert.equal(before, null);
  assert.equal(atTime?.title, "Now: Project review");
  assert.equal(atTime?.body, "Starts now at 2:30 PM");
});

test("creates timetable class occurrences with one-hour, fifteen-minute, and exact-time data", () => {
  const now = new Date(2026, 11, 10, 8, 0, 0);
  const savedWeek = {
    Thu: [
      { start: 10, end: 11, subject: "Database Systems", venue: "Lab 2" },
    ],
  };

  const occurrences = getTimetableClassOccurrences(savedWeek, {}, now, 1);
  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0].subject, "Database Systems");
  assert.equal(occurrences[0].startTimestamp, new Date(2026, 11, 10, 10, 0, 0).getTime());
});

test("postponed timetable classes use their override start time and cancelled classes are excluded", () => {
  const now = new Date(2026, 11, 10, 8, 0, 0);
  const savedWeek = {
    Thu: [
      { start: 9, end: 10, subject: "Cancelled class", venue: "" },
      { start: 10, end: 11, subject: "Operating Systems", venue: "Room 4" },
    ],
  };
  const overrides = {
    "2026-12-10": {
      cancelled: [0],
      postponed: { 1: { start: 12.5, end: 13.5 } },
    },
  };

  const occurrences = getTimetableClassOccurrences(savedWeek, overrides, now, 1);
  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0].subject, "Operating Systems");
  assert.equal(occurrences[0].start, 12.5);
  assert.equal(occurrences[0].startTimestamp, new Date(2026, 11, 10, 12, 30, 0).getTime());
});

test("a Wednesday postponement is not reused on the following Wednesday", () => {
  const now = new Date(2026, 11, 9, 8, 0, 0); // Wednesday
  const savedWeek = {
    Wed: [
      { start: 10, end: 11, subject: "Software Engineering", venue: "Room 5" },
    ],
  };
  const overrides = {
    "2026-12-09": {
      cancelled: [],
      postponed: { 0: { start: 12, end: 13 } },
    },
  };

  const currentWednesday = getTimetableClassOccurrences(savedWeek, overrides, now, 1)[0];
  const nextWednesday = getTimetableClassOccurrences(savedWeek, overrides, now, 8).find(
    (occurrence) => occurrence.dateKey === "2026-12-16"
  );

  assert.equal(currentWednesday.start, 12);
  assert.equal(currentWednesday.startTimestamp, new Date(2026, 11, 9, 12, 0, 0).getTime());
  assert.equal(nextWednesday.start, 10);
  assert.equal(nextWednesday.startTimestamp, new Date(2026, 11, 16, 10, 0, 0).getTime());
});
