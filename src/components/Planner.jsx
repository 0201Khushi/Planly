import "./Planner.css";
import { BsChatDots } from "react-icons/bs";
import { useState, useEffect } from "react";
import { classifyCategory } from "../utils/classifyCategory";
import mixpanel from "../utils/analytics";
import {
  cancelOneSignalEvent,
  requestNotificationPermission,
  scheduleOneSignalEvent,
} from "../utils/useNotifications";
import { FiEdit, FiTrash2 } from "react-icons/fi";
import { FiSend } from "react-icons/fi";
import {
  applyRuleBasedExtraction,
  extractDateFromText,
  formatTime12Hour,
  normalizeTimeTo24Hour,
} from "../../lib/parse-utils.js";


const CATEGORIES_KEY = "planly_categories";
const DEFAULT_CATEGORIES = ["All", "Events", "Academics", "Classes"];
const OPTIONAL_POOL = ["Projects", "Career", "Clubs", "Personal"];
const PLANNER_KEY = "planly_planner_data";



function Planner() {

  const [input, setInput] = useState("");
  const [parserNotice, setParserNotice] = useState("");

  // ✅ LOAD TASKS FROM STORAGE
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editTask, setEditTask] = useState(null);
  const [timeFilter, setTimeFilter] = useState("All");
  const [recentlyDeleted, setRecentlyDeleted] = useState(null);
  const [undoTimeout, setUndoTimeout] = useState(null);
  const [categories, setCategories] = useState(() => {
    const saved = localStorage.getItem(CATEGORIES_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
    // Default initial categories if nothing is saved, including "Clubs" from the optional pool
    return [...DEFAULT_CATEGORIES, "Clubs"];
  });
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [isComposerExpanded, setIsComposerExpanded] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState(() => {
    const saved = localStorage.getItem(CATEGORIES_KEY);
    if (saved) {
      const savedCategories = JSON.parse(saved);
      return savedCategories.filter(c => !DEFAULT_CATEGORIES.includes(c));
    }
    return ["Clubs"]; // "Clubs" is initially selected if nothing saved
  });

  const todayMidnight = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  })();

  const tomorrowMidnight = todayMidnight + 24 * 60 * 60 * 1000;
  const dayAfterTomorrow = tomorrowMidnight + 24 * 60 * 60 * 1000;

  // ✅ activeTab stays simple
  const [activeTab, setActiveTab] = useState("All");
  useEffect(() => {
    const saved = localStorage.getItem(PLANNER_KEY);
    if (saved) {
      try {
        const savedTasks = JSON.parse(saved);
        if (!Array.isArray(savedTasks)) throw new Error("Planner data is not an array");

        const migratedTasks = savedTasks.map((task) => ({
          ...task,
          time: normalizeTimeTo24Hour(task.time) || task.time || "",
        }));
        setTasks(migratedTasks);
      } catch (e) {
        console.error("Failed to parse planner data", e);
        setTasks([]);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!loading) {
      localStorage.setItem(PLANNER_KEY, JSON.stringify(tasks));
    }
  }, [tasks, loading]);

  useEffect(() => {
    localStorage.setItem(CATEGORIES_KEY, JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    if (!isComposerExpanded) return;

    const handleClickOutside = (event) => {
      const composer = document.querySelector('.paste-box');
      if (composer && !composer.contains(event.target)) {
        setIsComposerExpanded(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isComposerExpanded]);

  if (loading) {
    return (
      <div className="planner-page">
        <header className="top-bar">
          <h2 className="tab-page-title">Planner</h2>
        </header>
        <p style={{ padding: "16px", opacity: 0.6 }}>
          Loading your schedule…
        </p>
      </div>
    );
  }

  let timeFilteredTasks = [];

  if (timeFilter === "All") {
    // 🔥 Includes EVERYTHING, including tasks with no date
    timeFilteredTasks = tasks;
  }

  if (timeFilter === "Past") {
    timeFilteredTasks = tasks.filter(
      (t) => t.date && t.date < todayMidnight
    );
  }

  if (timeFilter === "Today") {
    timeFilteredTasks = tasks.filter(
      (t) =>
        t.date &&
        t.date >= todayMidnight &&
        t.date < tomorrowMidnight
    );
  }

  if (timeFilter === "Tomorrow") {
    timeFilteredTasks = tasks.filter(
      (t) =>
        t.date &&
        t.date >= tomorrowMidnight &&
        t.date < dayAfterTomorrow
    );
  }

  if (timeFilter === "Upcoming") {
    timeFilteredTasks = tasks.filter(
      (t) => t.date && t.date >= todayMidnight
    );
  }
  const visibleTasks =
    activeTab === "All"
      ? timeFilteredTasks
      : timeFilteredTasks.filter(
        (t) => t.category === activeTab
      );

  const getTaskSortDate = (task) => {
    if (!task?.date) return null;

    if (typeof task.date === "number") return task.date;
    if (task.date instanceof Date) return task.date.getTime();

    const parsed = Date.parse(task.date);
    return Number.isNaN(parsed) ? null : parsed;
  };

  const isTaskPast = (task) => {
    if (task?.completed) return true;
    const taskDate = getTaskSortDate(task);
    return taskDate !== null && taskDate < todayMidnight;
  };

  const sortTasksForDisplay = (tasksToSort) => {
    return [...tasksToSort].sort((a, b) => {
      const aIsPastTask = isTaskPast(a);
      const bIsPastTask = isTaskPast(b);

      if (aIsPastTask === bIsPastTask) {
        const aDate = getTaskSortDate(a);
        const bDate = getTaskSortDate(b);

        if (aDate === null && bDate === null) return 0;
        if (aDate === null) return 1;
        if (bDate === null) return -1;

        return aDate - bDate;
      }

      return aIsPastTask ? 1 : -1;
    });
  };

  const orderedVisibleTasks = sortTasksForDisplay(visibleTasks);
  const displayTasks = [
    ...orderedVisibleTasks.filter((task) => !isTaskPast(task)),
    ...orderedVisibleTasks.filter((task) => isTaskPast(task)),
  ];

  function normalizeEventTexts(raw, fallbackText) {
    let eventTexts;

    if (Array.isArray(raw)) {
      eventTexts = raw
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean);
    } else if (Array.isArray(raw?.events)) {
      eventTexts = raw.events
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean);
    } else if (typeof raw === "string" && raw.trim()) {
      eventTexts = [raw.trim()];
    } else {
      eventTexts = [fallbackText.trim()].filter(Boolean);
    }

    const seen = new Set();
    return eventTexts.filter((text) => {
      const key = text.toLowerCase().replace(/\s+/g, " ").trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async function handleAdd() {
    if (!input.trim()) return;

    setParserNotice("");
    const notificationPermission = await requestNotificationPermission();
    if (notificationPermission === "denied") {
      setParserNotice("Notifications are blocked. Enable them in your browser or phone settings.");
    } else if (notificationPermission === "unsupported") {
      setParserNotice("This browser does not support notifications.");
    }

    try {
      let eventTexts;
      let usedLocalParsing = false;

      try {
        const splitRes = await fetch("/api/split", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text: input }),
        });

        if (!splitRes.ok) {
          throw new Error(`Event splitting failed (${splitRes.status})`);
        }

        const splitPayload = await splitRes.json();
        eventTexts = normalizeEventTexts(splitPayload, input);
      } catch (error) {
        console.error("Event splitting failed:", error);
        eventTexts = [input.trim()];
        usedLocalParsing = true;
      }

      const parsedEvents = await Promise.all(
        eventTexts.map(async (eventText) => {
          let parsed;
          try {
            const res = await fetch("/api/parse", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ text: eventText }),
            });

            if (!res.ok) {
              throw new Error(`Event parsing failed (${res.status})`);
            }

            parsed = await res.json();
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("Event parser returned an invalid response");
            }
          } catch (error) {
            console.error("Event parsing failed:", error);
            parsed = applyRuleBasedExtraction(eventText);
            usedLocalParsing = true;
          }

          const finalDate =
            dateStringToLocalTimestamp(extractDateFromText(eventText)) ||
            inferOrdinalDate(eventText) ||
            inferDateFromText(eventText) ||
            dateStringToLocalTimestamp(parsed.date) ||
            null;

            const normalizedTime = normalizeTimeTo24Hour(parsed.time) || "";

            return {
            id: Date.now() + Math.random(),
            ...parsed,
            date: finalDate,
            time: normalizedTime,
            category: classifyCategory(
              `${parsed.title || ""} ${parsed.notes || ""}`,
              // pass only the currently visible categories
              categories
            ),
          };
        })
      );

      const existingKeys = new Set(
        tasks.map((task) =>
          [
            (task.title || "").toLowerCase().trim(),
            task.date || "",
            normalizeTimeTo24Hour(task.time) || "",
            (task.venue || "").toLowerCase().trim(),
          ].join("|")
        )
      );
      const uniqueParsedEvents = [];
      const seenInPaste = new Set();

      for (const event of parsedEvents) {
        const key = [
          (event.title || "").toLowerCase().trim(),
          event.date || "",
          normalizeTimeTo24Hour(event.time) || "",
          (event.venue || "").toLowerCase().trim(),
        ].join("|");

        if (!existingKeys.has(key) && !seenInPaste.has(key)) {
          seenInPaste.add(key);
          uniqueParsedEvents.push(event);
        }
      }

      const scheduledEvents = await Promise.all(
        uniqueParsedEvents.map(async (event) => ({
          ...event,
          oneSignalNotificationIds: await scheduleOneSignalEvent(event),
        }))
      );

      setTasks((prev) => [...scheduledEvents, ...prev]);
      window.dispatchEvent(
        new CustomEvent("planly:planner-updated", {
          detail: { tasks: scheduledEvents },
        })
      );
      mixpanel.track("planner_tasks_added", { task_count: parsedEvents.length });

      setInput("");
      if (usedLocalParsing) {
        console.log("Some parsing services were unavailable; your message was added using available fallbacks.");
      }
    } catch (err) {
      console.error("Add failed:", err);
      setParserNotice("Could not add this message. Please try again.");
    }
  }
  function handleDelete(id) {
    const deletedTask = tasks.find((t) => t.id === id);
    if (!deletedTask) return;
    void cancelOneSignalEvent(deletedTask);

    // remove immediately
    setTasks((prev) => prev.filter((task) => task.id !== id));
    mixpanel.track("planner_task_deleted");

    // store deleted task for undo
    setRecentlyDeleted(deletedTask);

    // clear any previous timer
    if (undoTimeout) clearTimeout(undoTimeout);

    // auto-clear undo after 5 seconds
    const timeout = setTimeout(() => {
      setRecentlyDeleted(null);
    }, 3000);

    setUndoTimeout(timeout);
  }
  function handleUndo() {
    if (!recentlyDeleted) return;

    const taskToRestore = recentlyDeleted;
    setTasks((prev) => [taskToRestore, ...prev]);
    if (!taskToRestore.completed) {
      void scheduleOneSignalEvent(taskToRestore).then((notificationIds) => {
        if (!notificationIds) return;
        setTasks((prev) =>
          prev.map((task) =>
            task.id === taskToRestore.id
              ? { ...task, oneSignalNotificationIds: notificationIds }
              : task
          )
        );
      });
    }
    setRecentlyDeleted(null);

    if (undoTimeout) clearTimeout(undoTimeout);
  }

  function toggleTaskCompletion(id) {
    const task = tasks.find((item) => item.id === id);
    if (task) {
      mixpanel.track("planner_task_completion_changed", {
        completed: !task.completed,
      });
    }

    if (!task) return;

    const updatedTask = { ...task, completed: !task.completed };
    setTasks((prev) =>
      prev.map((item) => item.id === id ? updatedTask : item)
    );

    if (updatedTask.completed) {
      void cancelOneSignalEvent(updatedTask);
    } else {
      void scheduleOneSignalEvent(updatedTask).then((notificationIds) => {
        if (!notificationIds) return;
        setTasks((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, oneSignalNotificationIds: notificationIds }
              : item
          )
        );
      });
    }
  }

  function handleAddCategory() {
    const nextCategories = [...DEFAULT_CATEGORIES, ...selectedOptions];
    setCategories(nextCategories);

    // If the currently active tab was removed from the selection, reset to "All"
    if (!nextCategories.includes(activeTab)) {
      setActiveTab("All");
    }
    setShowAddCategory(false);
  }

  /* =========================
      EDIT TASK
      ========================= */
  function startEdit(task) {
    setEditingId(task.id);
    setEditTask({ ...task }); // clone entire task
  }

  function saveEdit(id) {
    const normalizedEditTask = {
      ...editTask,
      time: normalizeTimeTo24Hour(editTask.time) || "",
    };
    const previousTask = tasks.find((task) => task.id === id);
    if (previousTask) void cancelOneSignalEvent(previousTask);

    setTasks(prev =>
      prev.map(task =>
        task.id === id ? normalizedEditTask : task
      )
    );
    void scheduleOneSignalEvent(normalizedEditTask).then((notificationIds) => {
      if (!notificationIds) return;
      setTasks((prev) =>
        prev.map((task) =>
          task.id === id
            ? { ...task, oneSignalNotificationIds: notificationIds }
            : task
        )
      );
    });
    mixpanel.track("planner_task_edited");
    setEditingId(null);
    setEditTask(null);
  }

  function inferDateFromText(text) {
    if (!text) return null;

    const lower = text.toLowerCase();

    const today = new Date();
    const base = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    ); // LOCAL midnight

    const weekdays = [
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ];

    if (lower.includes("day after tomorrow")) {
      base.setDate(base.getDate() + 2);
      return toLocalMidnightTimestamp(base);
    }

    if (lower.includes("today")) {
      return toLocalMidnightTimestamp(base);
    }

    if (lower.includes("tomorrow")) {
      base.setDate(base.getDate() + 1);
      return toLocalMidnightTimestamp(base);
    }

    if (lower.includes("yesterday")) {
      base.setDate(base.getDate() - 1);
      return toLocalMidnightTimestamp(base);
    }

    for (let i = 0; i < weekdays.length; i++) {
      if (lower.includes(weekdays[i])) {
        let diff = i - base.getDay();
        if (diff <= 0) diff += 7;
        if (lower.includes("next")) diff += 7;

        base.setDate(base.getDate() + diff);
        return toLocalMidnightTimestamp(base);
      }
    }

    return null;
  }

  // convert Date → local timestamp (no timezone bugs)
  function toLocalMidnightTimestamp(date) {
    return new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate()
    ).getTime();
  }
  // normalize short months → full months
  function normalizeMonths(text) {
    const MONTH_MAP = {
      jan: "january",
      feb: "february",
      mar: "march",
      apr: "april",
      jun: "june",
      jul: "july",
      aug: "august",
      sep: "september",
      sept: "september",
      oct: "october",
      nov: "november",
      dec: "december",
    };

    let normalized = text.toLowerCase();

    Object.keys(MONTH_MAP).forEach((short) => {
      const regex = new RegExp(`\\b${short}\\b`, "gi");
      normalized = normalized.replace(regex, MONTH_MAP[short]);
    });

    return normalized;
  }


  // infer ordinal dates like "3rd December"
  function inferOrdinalDate(text) {
    if (!text) return null;

    const normalizedText = normalizeMonths(text);

    const match = normalizedText.match(
      /\b(\d{1,2})(st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/i
    );

    if (!match) return null;

    const day = parseInt(match[1], 10);
    const monthName = match[3].toLowerCase();

    const monthIndex = [
      "january", "february", "march", "april", "may", "june",
      "july", "august", "september", "october", "november", "december"
    ].indexOf(monthName);

    const now = new Date();
    let year = now.getFullYear();

    // if date already passed → assume next year
    const candidate = new Date(year, monthIndex, day);
    if (candidate < now) year += 1;

    return toLocalMidnightTimestamp(
      new Date(year, monthIndex, day)
    );
  }

  function dateStringToLocalTimestamp(value) {
    if (typeof value !== "string") return null;

    const isoMatch = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const numericMatch = value.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
    const match = isoMatch
      ? [isoMatch[0], isoMatch[1], isoMatch[2], isoMatch[3]]
      : numericMatch
        ? [
            numericMatch[0],
            numericMatch[3].length === 2
              ? String(Number(numericMatch[3]) < 70 ? 2000 + Number(numericMatch[3]) : 1900 + Number(numericMatch[3]))
              : numericMatch[3],
            numericMatch[2],
            numericMatch[1],
          ]
        : null;
    if (!match) return null;

    const [, year, month, day] = match;
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    if (
      date.getFullYear() !== Number(year) ||
      date.getMonth() !== Number(month) - 1 ||
      date.getDate() !== Number(day)
    ) {
      return null;
    }

    return toLocalMidnightTimestamp(date);
  }
  function formatDateWithDay(timestamp) {
    if (!timestamp) return "";

    const date = new Date(timestamp);
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });

  }
  function timestampToInputDate(ts) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }





  return (
    <div className="planner-page">

      {/* Header */}
      <header className="top-bar">
        <p className="tab-page-title">Planner</p>
      </header>

    
      {/* Category Tabs */}
      <div className="tab-container">
        {categories.map((tab) => (
          <div
            key={tab}
            className={`tab ${activeTab === tab ? "active" : ""}`}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </div>
        ))}
        <button
          className="tab-add-button"
          onClick={() => {
            // Initialize selectedOptions with currently active optional categories
            setSelectedOptions(categories.filter(c => !DEFAULT_CATEGORIES.includes(c)));
            setShowAddCategory(true);
          }}>+</button>
      </div>

      {/* Filter Pills */}
      <div className="filter-row">
        {["Past", "All", "Upcoming", "Today", "Tomorrow"].map((f) => (
          <div
            key={f}
            className={`filter-pill ${timeFilter === f ? "active" : ""}`}
            onClick={() => setTimeFilter(f)}
          >
            {f}
          </div>

        ))}
      </div>


      {/* Sample Card */}

      {displayTasks.map((task) => {
        const isPast = isTaskPast(task);

        return (
          <div
            key={task.id}
            className={`event-card ${(task.category || "events")
              .trim()
              .toLowerCase()} ${isPast ? "past-event" : ""}`}
          >
            <div className="event-header-row">
              <div className="event-type">
                {task.category?.toUpperCase() || "EVENT"}
              </div>
              <div className="action-icons">
                <button
                  className={`complete-btn ${task.completed ? "completed" : ""}`}
                  onClick={() => toggleTaskCompletion(task.id)}
                  aria-label={task.completed ? "Mark as incomplete" : "Mark as complete"}
                >
                  ✓
                </button>
                <button
                  className="edit-btn"
                  onClick={() => startEdit(task)}
                >
                  <FiEdit size={16} />
                </button>
                <button
                  className="delete-btn"
                  onClick={() => handleDelete(task.id)}
                >
                  <FiTrash2 size={16} />
                </button>
              </div>
            </div>

            {editingId === task.id ? (
              <div className="edit-card">
                <select
                  value={editTask.category || "Events"}
                  onChange={(e) =>
                    setEditTask((prev) => ({
                      ...prev,
                      category: e.target.value,
                    }))
                  }>
                  {categories.filter(c => c !== "All").map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>

                <input
                  value={editTask.title || ""}
                  onChange={(e) =>
                    setEditTask((prev) => ({
                      ...prev,
                      title: e.target.value,
                    }))
                  }
                  placeholder="Event title"
                  autoFocus
                />

                <div className="field">
                  <label className="field-label">Date</label>
                  <input
                    type="date"
                    value={editTask.date ? timestampToInputDate(editTask.date) : ""}
                    onChange={(e) => {
                      const [y, m, d] = e.target.value.split("-").map(Number);
                      setEditTask((prev) => ({
                        ...prev,
                        date: new Date(y, m - 1, d).getTime(),
                      }));
                    }}
                  />
                </div>

                <div className="field">
                  <label className="field-label">Time</label>
                  <input
                    type="time"
                    value={normalizeTimeTo24Hour(editTask.time) || ""}
                    onChange={(e) =>
                      setEditTask((prev) => ({
                        ...prev,
                        time: normalizeTimeTo24Hour(e.target.value),
                      }))
                    }
                  />
                </div>

                <input
                  value={editTask.venue || ""}
                  onChange={(e) =>
                    setEditTask((prev) => ({
                      ...prev,
                      venue: e.target.value,
                    }))
                  }
                  placeholder="Venue"
                />

                <textarea
                  value={editTask.notes || ""}
                  onChange={(e) =>
                    setEditTask((prev) => ({
                      ...prev,
                      notes: e.target.value,
                    }))
                  }
                  placeholder="Notes"
                />

                <div className="save-row">
                  <button
                    className="save"
                    onClick={() => saveEdit(task.id)}
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="event-title">{task.title}</div>

                {task.date && (
                  <div className="event-date">
                    {formatDateWithDay(task.date)}
                  </div>
                )}

                {task.time && (
                  <div className="event-time">{formatTime12Hour(task.time)}</div>
                )}

                {task.venue && (
                  <div className="event-venue">{task.venue}</div>
                )}

                {task.notes && (
                  <div className="event-notes">{task.notes}</div>
                )}
              </>
            )}
          </div>
        );
      })}
      {recentlyDeleted && (
        <div className="undo-bar">
          <span>Event deleted</span>
          <button onClick={handleUndo}>Undo</button>
        </div>
      )}

      {/* Input Box */}
      <div className={`paste-box ${isComposerExpanded ? "expanded" : "collapsed"}`} style={{ marginTop: "16px" }}>
        {parserNotice && (
          <p className="parser-notice" role="status">{parserNotice}</p>
        )}
        <div className="paste-header">
          <span className="paste-title">< BsChatDots style={{ marginRight: "8px" }} />Paste messages</span>
          <button className="add-btn" onClick={handleAdd} aria-label="Send message">
            <FiSend size={16} />
          </button>
        </div>

        {isComposerExpanded && (
          <>
            <p style={{
              fontSize: "12px",
              color: "#94A3B8",
              margin: "6px 0 12px 0",
              fontFamily: "Inter, sans-serif",
            }}>Paste notices, class messages and let Planly organise them</p>

            <textarea
              className="paste-input"
              placeholder="Paste or Type messages in English"
              value={input}
              onFocus={() => setIsComposerExpanded(true)}
              onChange={(e) => setInput(e.target.value)}
            />
          </>
        )}

        {!isComposerExpanded && (
          <div
            className="paste-collapsed-hint"
            onClick={() => setIsComposerExpanded(true)}
          >
            Tap to type a message
          </div>
        )}
      </div>

      {/* ADD CATEGORY MODAL */}
      {showAddCategory && (
        <div className="modal-overlay" onClick={() => setShowAddCategory(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{color: '#1b1a1a', marginBottom: '8px',fontSize: '18px' }}>Manage Tabs</h3>
            <p style={{ fontSize: '14px', marginBottom: '16px', opacity: 0.6,color: '#1b1a1a' }}>
              Select up to 2 additional categories to show as tabs:
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '24px' }}>
              {OPTIONAL_POOL.map(opt => (
                <div
                  key={opt}
                  className={`filter-pill ${selectedOptions.includes(opt) ? "active" : ""}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    if (selectedOptions.includes(opt)) {
                      setSelectedOptions(prev => prev.filter(o => o !== opt));
                    } else {
                      if (selectedOptions.length < 2) {
                        setSelectedOptions(prev => [...prev, opt]);
                      } else {
                        alert("You can only choose at most two extra categories.");
                      }
                    }
                  }}
                >
                  {opt}
                </div>
              ))}
            </div>

            <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button className="cancel-btn" onClick={() => setShowAddCategory(false)}>
                Cancel
              </button>
              <button className="confirm-btn" onClick={handleAddCategory}>
                Add
              </button>
            </div>
          </div>
        </div>
      )}

    </div>

  );
}

export default Planner;
