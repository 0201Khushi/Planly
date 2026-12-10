# 🚀 Planly  
### A Student Academic Control Panel  
**Built by Khushi Singh**
https://planly-two.vercel.app/
---

## 📌 Overview

Planly is a web-based student management system designed to eliminate the cognitive overload caused by fragmented academic information.

Students constantly lose mental bandwidth tracking:

- Attendance  
- Assignment deadlines  
- Timetables  
- Exam dates  

Information is scattered across:

- WhatsApp groups  
- Notice boards  
- PDFs  
- LMS portals  
- Emails  
- Personal notes  

Students don’t miss deadlines because they are careless.  
They miss them because the system is fragmented.

Planly centralises everything into a single, student-first dashboard.

---

## 🎯 Problem Statement

Undergraduate students:

- Waste the first 10 minutes of every day asking, “What do I have today?”
- Struggle to track attendance percentages accurately
- Miss assignments due to scattered communication
- Feel overwhelmed by inconsistent information flow
- Use generic tools (Notion, Google Calendar) not tailored to college workflow

There is no unified academic-specific control panel built for student life.

---

## 💡 Solution

Planly combines:

- Timetable  
- Attendance  
- Assignments  
- Deadlines  
- Events  

Into one structured system.

When the app opens, students immediately see a **Today View**, eliminating friction and decision fatigue.

Planly functions as a lightweight academic operating system.

---

## 🧩 Core Features

### 🏠 Home — Daily Control Dashboard

The Home tab provides an instant overview of the day.

Features:

- Greeting message  
- Dynamic motivational quote  
- Number of classes today  
- Number of deadlines/events today  
- Today & Tomorrow event overview  
- **Must Attend Classes Section**
  - Flags subjects below 75% attendance  
  - Predicts risk if the next class is missed  
- Contact & Feedback integration  

The goal is to reduce cognitive load within seconds.

---

### 📅 Timetable Management

Students can create and manage their weekly timetable.

Visual indicators provide instant clarity:

- Grey → Past classes  
- Green → Ongoing class  
- Blue → Upcoming classes  

This enables quick scanning without mental processing.

---

### 🧠 AI-Powered Planner

Users can paste:

- Plain English messages  
- Forwarded WhatsApp messages  
- Raw, unstructured text  

The system:

- Uses AI parsing (GPT-OSS via Groq API)
- Applies deterministic date, time, and venue extraction when those fields are missing
- Keeps dates and times out of generated event titles
- Converts text into structured event cards  
- Automatically classifies items into:
  - Today  
  - Tomorrow  
  - Upcoming  
  - Past  
- Categorises entries:
  - Academic  
  - Exams  
  - Clubs  
  - Events  

This removes manual entry friction and converts chaos into structured planning.

---

### 📊 Attendance Tracker

Subject-wise attendance monitoring with:

- Dedicated subject cards  
- Marking attended/missed classes  
- Automatic subject creation if added in Timetable  

Ensures data consistency across the system.

---

## ⚙️ Technology Stack

| Purpose | Technology |
|----------|------------|
| Frontend | React (Vite) |
| Styling | HTML, Vanilla CSS, JSX |
| AI Parsing | Groq API (GPT-OSS) |
| UI Design | Figma |
| Deployment | Vercel |

---

## 👥 Target Users

- Undergraduate students  
- Hostellers with dense schedules  
- Students who miss assignments due to scattered communication  
- Students who want one reliable dashboard  

Works on:

- Basic smartphones  
- Modern browsers  
- Minimal setup  

---

## 🧠 Product Philosophy

Students don’t need another productivity app.

They need clarity.

Planly reduces decision fatigue so students can focus on execution rather than coordination.

---

## 🌐 Deployment

Planly is deployed as a web application and accessible via browser.

---

## 📩 Feedback

User feedback is integrated directly within the application through a linked feedback form.

---

## 📜 License

This project is intended for academic and portfolio purposes.
