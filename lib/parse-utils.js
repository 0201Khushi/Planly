const MONTHS = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

const WEEKDAYS = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function toIsoDate(year, month, day) {
  const date = new Date(year, month, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return "";
  }

  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeTimeTo24Hour(value) {
  if (typeof value !== "string") return "";

  const time = value.trim().replace(/\./g, "").replace(/\s+/g, " ");
  const meridiemMatch = time.match(/^(\d{1,2})(?::([0-5]\d))?\s*(AM|PM)$/i);
  if (meridiemMatch) {
    let hour = Number(meridiemMatch[1]);
    const minute = meridiemMatch[2] || "00";
    const meridiem = meridiemMatch[3].toUpperCase();

    if (hour < 1 || hour > 12) return "";
    if (meridiem === "AM") hour = hour === 12 ? 0 : hour;
    if (meridiem === "PM") hour = hour === 12 ? 12 : hour + 12;

    return `${String(hour).padStart(2, "0")}:${minute}`;
  }

  const twentyFourHourMatch = time.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (twentyFourHourMatch) {
    return `${String(Number(twentyFourHourMatch[1])).padStart(2, "0")}:${twentyFourHourMatch[2]}`;
  }

  return "";
}

export function formatTime12Hour(value) {
  const normalized = normalizeTimeTo24Hour(value);
  if (!normalized) return typeof value === "string" ? value.trim() : "";

  const [hourText, minute] = normalized.split(":");
  const hour = Number(hourText);
  const meridiem = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${minute} ${meridiem}`;
}

function dateForMonthDay(day, month, year) {
  const now = new Date();
  let resolvedYear = year ?? now.getFullYear();
  let date = toIsoDate(resolvedYear, month, day);

  if (!date) return "";
  if (year === undefined && date < toIsoDate(now.getFullYear(), now.getMonth(), now.getDate())) {
    resolvedYear += 1;
    date = toIsoDate(resolvedYear, month, day);
  }

  return date;
}

export function extractDateFromText(text) {
  const lower = text.toLowerCase();
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (/\bday after tomorrow\b/.test(lower)) {
    date.setDate(date.getDate() + 2);
    return toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  }
  if (/\btomorrow\b/.test(lower)) {
    date.setDate(date.getDate() + 1);
    return toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  }
  if (/\byesterday\b/.test(lower)) {
    date.setDate(date.getDate() - 1);
    return toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  }
  const daysFromNow = lower.match(/\bin\s+(\d{1,2})\s+days?\b/);
  if (daysFromNow) {
    date.setDate(date.getDate() + Number(daysFromNow[1]));
    return toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  }
  if (/\btoday\b/.test(lower)) {
    return toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  }

  const isoDate = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (isoDate) {
    return toIsoDate(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));
  }

  const numericDate = text.match(/\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\b/);
  if (numericDate) {
    const day = Number(numericDate[1]);
    const month = Number(numericDate[2]) - 1;
    if (!numericDate[3]) return dateForMonthDay(day, month);

    let year = Number(numericDate[3]);
    if (year < 100) year += year < 70 ? 2000 : 1900;
    return toIsoDate(year, month, day);
  }

  const monthPattern = Object.keys(MONTHS).join("|");
  const dayMonth = text.match(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthPattern})(?:\\s+(\\d{4}))?\\b`, "i")
  );
  if (dayMonth) {
    return dateForMonthDay(
      Number(dayMonth[1]),
      MONTHS[dayMonth[2].toLowerCase()],
      dayMonth[3] ? Number(dayMonth[3]) : undefined
    );
  }

  const monthDay = text.match(
    new RegExp(`\\b(${monthPattern})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, "i")
  );
  if (monthDay) {
    return dateForMonthDay(
      Number(monthDay[2]),
      MONTHS[monthDay[1].toLowerCase()],
      monthDay[3] ? Number(monthDay[3]) : undefined
    );
  }

  const weekdayMatch = lower.match(/\b(?:next|this)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
  if (weekdayMatch) {
    const targetDay = WEEKDAYS[weekdayMatch[1].trim()];
    let daysAhead = (targetDay - date.getDay() + 7) % 7;
    if (daysAhead === 0 || /\bnext\b/.test(lower)) daysAhead += 7;
    date.setDate(date.getDate() + daysAhead);
    return toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  }

  return "";
}

function extractTime(text) {
  const periodTime = text.match(
    /\b(?:at\s*)?(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(?:in the\s+)?(morning|afternoon|evening|tonight)\b/i
  );
  if (periodTime) {
    const meridiem = /morning/i.test(periodTime[3]) ? "AM" : "PM";
    return normalizeTimeTo24Hour(
      `${Number(periodTime[1])}:${periodTime[2] || "00"} ${meridiem}`
    );
  }

  const meridiemTime = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/i);
  if (meridiemTime) {
    const meridiem = meridiemTime[3].replace(/\./g, "").toUpperCase();
    return normalizeTimeTo24Hour(
      `${Number(meridiemTime[1])}:${meridiemTime[2] || "00"} ${meridiem}`
    );
  }

  const oClockTime = text.match(/\b(?:at\s*)?(1[0-2]|0?[1-9])\s*o['’]?clock\b/i);
  if (oClockTime) return normalizeTimeTo24Hour(`${Number(oClockTime[1])}:00`);

  const bareHour = text.match(/\b(?:at\s+)(1[0-2]|0?[1-9])(?::([0-5]\d))?\b/i);
  if (bareHour) {
    return normalizeTimeTo24Hour(`${Number(bareHour[1])}:${bareHour[2] || "00"}`);
  }

  const twentyFourHourTime = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (twentyFourHourTime) {
    return normalizeTimeTo24Hour(
      `${twentyFourHourTime[1]}:${twentyFourHourTime[2]}`
    );
  }

  if (/\bnoon\b/i.test(text)) return "12:00";
  if (/\bmidnight\b/i.test(text)) return "00:00";
  const dayPeriod = text.match(/\b(morning|afternoon|evening|tonight)\b/i);
  if (dayPeriod) return dayPeriod[1][0].toUpperCase() + dayPeriod[1].slice(1).toLowerCase();
  return "";
}

function extractVenue(text) {
  const labeledVenue = text.match(
    /\b(?:room|classroom|lab(?:oratory)?|hall|auditorium|building|block)\s*(?:no\.?\s*)?(?:[A-Z]?\s*[-#]?\s*\d+[A-Z]?|[A-Z])\b/i
  );
  if (labeledVenue) return labeledVenue[0].trim();

  const roomCode = text.match(/\b[A-Z]{1,3}-\d\b/g);
  if (roomCode) return roomCode.join(", ");

  const namedVenue = text.match(
    /\b(?:main hall|lecture hall|hall|auditorium|library|lab(?:oratory)?|online|zoom|google meet|microsoft teams)\b/i
  );
  return namedVenue ? namedVenue[0] : "";
}

function stripDateAndTime(text) {
  const monthPattern = Object.keys(MONTHS).join("|");
  return text
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/g, " ")
    .replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${monthPattern})(?:\\s+\\d{4})?\\b`, "gi"), " ")
    .replace(new RegExp(`\\b(?:${monthPattern})\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, "gi"), " ")
    .replace(/\bday after tomorrow\b|\btomorrow\b|\btoday\b|\byesterday\b/gi, " ")
    .replace(/\bin\s+\d{1,2}\s+days?\b/gi, " ")
    .replace(/\b(?:next|this)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, " ")
    .replace(/\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, " ")
    .replace(/\b\d{1,2}(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\b/gi, " ")
    .replace(/\b(?:at\s*)?\d{1,2}\s*o['’]?clock\b/gi, " ")
    .replace(/\b(?:at\s*)?\d{1,2}(?::[0-5]\d)?\s*(?:in the\s+)?(?:morning|afternoon|evening|tonight)\b/gi, " ")
    .replace(/\b(?:morning|afternoon|evening|tonight)\b/gi, " ")
    .replace(/\bat\s+(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\b/gi, " ")
    .replace(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g, " ")
    .replace(/\bnoon\b|\bmidnight\b/gi, " ")
    .replace(/\s+\b(?:at|on|by)\b\s*/gi, " ")
    .replace(/[,:;–—-]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b(?:at|on|by|for|in)\b\s*$/i, "")
    .trim();
}

export function applyRuleBasedExtraction(text, parsed = {}) {
  const result = {
    title: typeof parsed.title === "string" ? parsed.title.trim() : "",
    date: typeof parsed.date === "string" ? parsed.date.trim() : "",
    time: typeof parsed.time === "string" ? parsed.time.trim() : "",
    venue: typeof parsed.venue === "string" ? parsed.venue.trim() : "",
    notes: typeof parsed.notes === "string" ? parsed.notes.trim() : "",
  };

  if (result.date) {
    result.date =
      extractDateFromText(result.date) ||
      extractDateFromText(text) ||
      result.date;
  } else {
    result.date = extractDateFromText(text);
  }
  if (result.time) {
    result.time = normalizeTimeTo24Hour(result.time) || extractTime(text);
  } else {
    result.time = extractTime(text);
  }
  if (!result.venue) result.venue = extractVenue(text);

  result.title = stripDateAndTime(result.title || text) || "Event";
  result.title = result.title.split(/\s+/).slice(0, 7).join(" ");
  if (!result.notes) result.notes = text;

  return result;
}
