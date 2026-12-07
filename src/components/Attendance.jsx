import { useEffect, useState } from "react";
import "./Attendance.css";
import { FiEdit, FiTrash2 } from "react-icons/fi";
import { useRef } from "react";
import mixpanel from "../utils/analytics";

const normalize = (s) => s.trim().toLowerCase();

const SUBJECTS_KEY = "planly_subjects";
const ATTENDANCE_KEY = "planly_attendance";
const TARGET_KEY = "planly_attendance_target";


export default function Attendance() {
  const [subjects, setSubjects] = useState([]);
  const [target, setTarget] = useState(() => {
    const storedTarget = Number(localStorage.getItem(TARGET_KEY));
    if (Number.isFinite(storedTarget) && storedTarget >= 0 && storedTarget <= 100) {
      return storedTarget;
    }
    return 75;
  });

  const [showModal, setShowModal] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [openMenuId, setOpenMenuId] = useState(null);
  const [editSubject, setEditSubject] = useState(null);
  const [editAttended, setEditAttended] = useState("");
  const [editTotal, setEditTotal] = useState("");
  const [undoAction, setUndoAction] = useState(null);
  const undoTimerRef = useRef(null);

  useEffect(() => {
    const handleDocumentClick = (event) => {
      if (!event.target.closest(".menu-wrapper") && !event.target.closest(".more")) {
        setOpenMenuId(null);
      }
    };

    if (openMenuId !== null) {
      document.addEventListener("click", handleDocumentClick);
      return () => {
        document.removeEventListener("click", handleDocumentClick);
      };
    }
  }, [openMenuId]);

  const todayDate = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  /* LOAD */
  useEffect(() => {
    const storedSubjects =
      JSON.parse(localStorage.getItem(SUBJECTS_KEY)) || [];

    const storedAttendance =
      JSON.parse(localStorage.getItem(ATTENDANCE_KEY)) || {};

    const merged = storedSubjects.map((name) => ({
      id: normalize(name), // stable id
      name,
      attended: storedAttendance[name]?.attended || 0,
      total: storedAttendance[name]?.total || 0,
    }));

    setSubjects(merged);
  }, []);


  /* SAVE */
  useEffect(() => {
    localStorage.setItem(TARGET_KEY, String(target));
  }, [target]);

  useEffect(() => {
    const attendanceObj = {};

    subjects.forEach((s) => {
      attendanceObj[s.name] = {
        attended: s.attended,
        total: s.total,
      };
    });

    localStorage.setItem(
      ATTENDANCE_KEY,
      JSON.stringify(attendanceObj)
    );
  }, [subjects]);


  const handleTargetChange = (event) => {
    const rawValue = event.target.value;
    if (rawValue === "") {
      setTarget("");
      return;
    }
    const value = Number(rawValue);

    if (!Number.isFinite(value)) return;

    const clampedValue = Math.min(100, Math.max(0, value));
    setTarget(clampedValue);
    mixpanel.track("attendance_target_changed", { target_percent: clampedValue });
  };

  const updateSubject = (id, updated) => {
    setSubjects(prev =>
      prev.map(s => (s.id === id ? updated : s))
    );
  };

  const markPresent = subject => {
    updateSubject(subject.id, {
      ...subject,
      attended: subject.attended + 1,
      total: subject.total + 1
    });
    mixpanel.track("attendance_marked_present", {
      attended_count: subject.attended + 1,
      total_count: subject.total + 1,
    });
  };

  const markAbsent = subject => {
    updateSubject(subject.id, {
      ...subject,
      total: subject.total + 1
    });
    mixpanel.track("attendance_marked_absent", { total_count: subject.total + 1 });
  };

  const confirmAddSubject = () => {
    const name = newSubjectName.trim();
    if (!name) return;

    const existing =
      JSON.parse(localStorage.getItem(SUBJECTS_KEY)) || [];

    if (existing.map(normalize).includes(normalize(name))) {
      alert("Subject already exists");
      return;
    }

    // update subject registry
    const updatedSubjects = [...existing, name];
    localStorage.setItem(
      SUBJECTS_KEY,
      JSON.stringify(updatedSubjects)
    );

    // update attendance
    const updatedAttendance =
      JSON.parse(localStorage.getItem(ATTENDANCE_KEY)) || {};

    updatedAttendance[name] = { attended: 0, total: 0 };
    localStorage.setItem(
      ATTENDANCE_KEY,
      JSON.stringify(updatedAttendance)
    );

    // update UI
    setSubjects((prev) => [
      ...prev,
      {
        id: normalize(name),
        name,
        attended: 0,
        total: 0,
      },
    ]);

    setNewSubjectName("");
    setShowModal(false);
    mixpanel.track("attendance_subject_added");
  };


  const getStatusText = (attended, total) => {
    const t = Number(target) || 0;
    if (total === 0) return "No classes yet";

    const percentage = (attended / total) * 100;

    if (percentage >= t) return "On Track";

    if (t === 100) return "Attend all remaining classes to get back on track";

    const needed = Math.ceil(
      ((t / 100) * total - attended) / (1 - t / 100)
    );

    return `Attend next ${needed} classes to get back on track`;
  };
  const getLeaveMessage = (attended, total) => {
    const t = Number(target) || 0;
    if (total === 0) return "";
    if ((attended / total) * 100 < t || t === 0) {
      return "";
    }

    const maxLeaves = Math.floor(
      (attended * 100) / t - total
    );

    if (maxLeaves <= 0) {
      return "Do NOT leave the next class";
    }

    if (maxLeaves === 1) {
      return "You may leave the next class";
    }

    return `You may leave the next ${maxLeaves} classes`;
  };


  const getStatusClass = (attended, total) => {
    const t = Number(target) || 0;
    if (total === 0) return "safe";
    return (attended / total) * 100 >= t ? "safe" : "danger";
  };

  const totalAttendance = (() => {
    const attended = subjects.reduce((s, x) => s + x.attended, 0);
    const total = subjects.reduce((s, x) => s + x.total, 0);
    if (total === 0) return 0;
    return Math.round((attended / total) * 100);
  })();
  const deleteSubject = (id) => {
    const subject = subjects.find((s) => s.id === id);
    if (!subject) return;
    showUndo({
      type: "delete",
      payload: subject,
    });

    // remove from UI
    setSubjects((prev) => prev.filter((s) => s.id !== id));

    // remove from subject registry
    const existing =
      JSON.parse(localStorage.getItem(SUBJECTS_KEY)) || [];

    localStorage.setItem(
      SUBJECTS_KEY,
      JSON.stringify(
        existing.filter(
          (s) => normalize(s) !== normalize(subject.name)
        )
      )
    );

    // remove attendance data
    const attendance =
      JSON.parse(localStorage.getItem(ATTENDANCE_KEY)) || {};

    delete attendance[subject.name];

    localStorage.setItem(
      ATTENDANCE_KEY,
      JSON.stringify(attendance)
    );

    setOpenMenuId(null);
    mixpanel.track("attendance_subject_deleted");
  };


  const resetAttendance = (id) => {
    const subject = subjects.find(s => s.id === id);
    if (!subject) return;

    // 🔁 SAVE FOR UNDO (treat as "edit")
    showUndo({
      type: "reset",
      payload: subject,
    });


    // reset attendance
    setSubjects(prev =>
      prev.map(s =>
        s.id === id ? { ...s, attended: 0, total: 0 } : s
      )
    );

    setOpenMenuId(null);
    mixpanel.track("attendance_reset");
  };


  const openEditModal = (subject) => {
    setEditSubject(subject);
    setEditAttended(subject.attended);
    setEditTotal(subject.total);
  };

  const saveEditAttendance = () => {
    if (editAttended === "" || editTotal === "") return;

    setSubjects(prev =>
      prev.map(s =>
        s.id === editSubject.id
          ? {
            ...s,
            attended: Number(editAttended),
            total: Number(editTotal),
          }
          : s
      )
    );

    setEditSubject(null);
    mixpanel.track("attendance_manually_updated", {
      attended_count: Number(editAttended),
      total_count: Number(editTotal),
    });
  };


  const ProgressRing = ({ percentage }) => {
    const radius = 40;
    const stroke = 7;
    const normalizedRadius = radius - stroke * 2;
    const circumference = normalizedRadius * 2 * Math.PI;

    const strokeDashoffset =
      circumference - (percentage / 100) * circumference;

    return (
      <svg height={radius * 2} width={radius * 2}>
        {/* background ring */}
        <circle
          stroke="#e6e6e6"
          fill="transparent"
          strokeWidth={stroke}
          r={normalizedRadius}
          cx={radius}
          cy={radius}
        />

        {/* progress ring */}
        <circle
          stroke="#14b8a6"
          fill="transparent"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference + " " + circumference}
          style={{ strokeDashoffset }}
          r={normalizedRadius}
          cx={radius}
          cy={radius}
        />

        {/* percentage text */}
        <text
          x="50%"
          y="50%"
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize="11"
          fontWeight="600"
          fill="#111"
        >
          {percentage}%
        </text>
      </svg>
    );
  };
  const handleUndo = () => {
    if (!undoAction) return;

    if (undoAction.type === "delete") {
      setSubjects(prev => [
        undoAction.payload,
        ...prev,
      ]);
    }

    if (undoAction.type === "edit") {
      setSubjects(prev =>
        prev.map(s =>
          s.id === undoAction.payload.id
            ? undoAction.payload
            : s
        )
      );
    }

    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }
    setUndoAction(null);

  };
  const showUndo = (action) => {
    setUndoAction(action);

    // clear existing timer
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }

    // auto-dismiss after 3 seconds
    undoTimerRef.current = setTimeout(() => {
      setUndoAction(null);
    }, 3000);
  };



  return (
    <div className="attendance-page">
      <header className="top-bar">
        <h2
          style={{
            fontFamily: "Inter",
            fontSize: "22px",
            fontWeight: "200",
            color: "#000",
            margin: 0,
          }}
        >
          Attendance
        </h2>
      </header>

      {/* SUMMARY */}
      <div className="attendance-summary">
        <div>
          <p className="summary-percent" style={{
            fontSize: "16px",
          }}>Overall: {totalAttendance}%</p>
          <label className="target-editor">
            <span>Target</span>
            <input
              type="number"
              min="0"
              max="100"
              placeholder="Enter attendance target"
              value={target}
              onChange={handleTargetChange}
            />
            <span>%</span>
          </label>
          <p style={{
            fontSize: "16px",
          }}>{todayDate}</p>
        </div>

        <button
          className="add-subject-btn"
          onClick={() => setShowModal(true)}
        >
          + Add Subject
        </button>
      </div>

      {/* SUBJECT CARDS */}
      {subjects.map(subject => {
        const percent =
          subject.total === 0
            ? 0
            : ((subject.attended / subject.total) * 100).toFixed(1);

        return (
          <div
            key={subject.id}
            className={`subject-card ${getStatusClass(
              subject.attended,
              subject.total
            )}`}
          >
            <div className="left">
              <input
                className="subject-name"
                value={subject.name}
                onChange={e =>
                  updateSubject(subject.id, {
                    ...subject,
                    name: e.target.value
                  })
                }
              />

              <p className="count">
                Attendance: {subject.attended}/{subject.total}
              </p>

              <p className="status-text">
                {getStatusText(subject.attended, subject.total)}
              </p>
              <p className="leave-text">
                {getLeaveMessage(subject.attended, subject.total)}
              </p>
            </div>

            <div className="right">
              <ProgressRing percentage={Number(percent)} />

              <div className="actions">
                <button onClick={() => markPresent(subject)}>✓</button>
                <button onClick={() => markAbsent(subject)}>✕</button>
                <div className="menu-wrapper">
                  <button
                    className="more"
                    onClick={() =>
                      setOpenMenuId(
                        openMenuId === subject.id ? null : subject.id
                      )
                    }
                  >
                    ⋮
                  </button>

                  {openMenuId === subject.id && (
                    <div className="menu">
                      <button onClick={() => openEditModal(subject)}>
                        Edit attendance
                      </button>


                      <button onClick={() => resetAttendance(subject.id)}>
                        Reset attendance
                      </button>

                      <button
                        className="danger"
                        onClick={() => deleteSubject(subject.id)}
                      >
                        Delete subject
                      </button>
                    </div>
                  )}
                </div>

              </div>
            </div>
          </div>
        );
      })}

      {/* ADD SUBJECT MODAL */}
      {showModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowModal(false)}
        >
          <div
            className="modal-card"
            onClick={e => e.stopPropagation()}
          >
            <h3>Add Subject</h3>

            <input
              type="text"
              placeholder="Subject name"
              value={newSubjectName}
              onChange={e => setNewSubjectName(e.target.value)}
              autoFocus
            />

            <div className="modal-actions">
              <button
                className="cancel-btn"
                onClick={() => setShowModal(false)}
              >
                Cancel
              </button>

              <button
                className="confirm-btn"
                onClick={confirmAddSubject}
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
      {editSubject && (
        <div className="modal-overlay" onClick={() => setEditSubject(null)}>
          <div
            className="modal-card"
            onClick={e => e.stopPropagation()}
          >

            <div className="field">
              <label className="text1" style={{
                fontFamily: "Inter",
                fontSize: "16px",
                fontWeight: "600",
              }}>Classes Attended</label>
              <input
                type="number"
                value={editAttended}
                onChange={e => setEditAttended(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="text1" style={{
                fontFamily: "Inter",
                fontSize: "16px",
                fontWeight: "600",
              }}>Total Classes</label>
              <input
                type="number"
                value={editTotal}
                onChange={e => setEditTotal(e.target.value)}
              />
            </div>

            <div className="modal-actions">
              <button
                className="cancel-btn"
                onClick={() => setEditSubject(null)}
              >
                Cancel
              </button>

              <button
                className="confirm-btn"
                onClick={saveEditAttendance}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
      {undoAction && (
        <div className="undo-bar">
          <span>
            {undoAction.type === "delete"
              ? "Subject deleted"
              : "Attendance updated"}
          </span>
          <button onClick={() => handleUndo()}>
            Undo
          </button>
        </div>
      )}

    </div>
  );
}
