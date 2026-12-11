import './App.css';
import mixpanel from "./utils/analytics";
import logo from './assets/logo.png';
import desktopImage from './assets/desktop.png';
import { useState, useEffect } from "react";
import Home from "./components/Home";
import Attendance from "./components/Attendance";
import Planner from "./components/Planner";
import Timetable from "./components/Timetable";
import { MdHome, MdEventNote, MdAccessTime, MdChecklist } from "react-icons/md";
import { FiEdit, FiTrash2 } from "react-icons/fi";
import { useNotifications } from "./utils/useNotifications";

function App() {
  const [activeTab, setActiveTab] = useState("home");
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showInstallButton, setShowInstallButton] = useState(false);

  useNotifications();

  useEffect(() => {
    mixpanel.track("app_opened");

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
      setShowInstallButton(true);
    };

    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setShowInstallButton(false);
      mixpanel.track("pwa_installed");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;

    if (choice.outcome === "accepted") {
      setShowInstallButton(false);
    }
    setInstallPrompt(null);
  };

  return (
    <div className="app-root">
      {/* Desktop Message */}
      <div className="desktop-message">
        <img
          className="desktop-fullscreen-image"
          src={desktopImage}
          alt="Planly desktop view"
        />
      </div>

      {/* Mobile App */}
      <div className="mobile-app">
        <div className="page-wrapper">
          {/* TOP BAR */}
          {activeTab === "home" && (
            <header className="top-bar">
              <img src={logo} alt="Planly" className="logo" />
              {showInstallButton && installPrompt && (
                <button className="install-app-button" type="button" onClick={handleInstall}>
                  Install app
                </button>
              )}
            </header>)}

          {/* MAIN CONTENT */}
          <main className="app-content">
            {activeTab === "home" && <Home />}
            {activeTab === "attendance" && <Attendance />}
            {activeTab === "planner" && <Planner />}
            {activeTab === "timetable" && <Timetable />}
          </main>
        </div>
        <footer className="bottom-nav">
          <div
            className={`nav-item ${activeTab === "home" ? "active" : ""}`}
            onClick={() => setActiveTab("home")}
          >
            <MdHome size={20} />
            <p>Home</p>
          </div>

          <div
            className={`nav-item ${activeTab === "attendance" ? "active" : ""}`}
            onClick={() => setActiveTab("attendance")}
          >
            <MdChecklist size={20} />
            <p>Attendance</p>
          </div>

          <div className={`nav-item ${activeTab === "planner" ? "active" : ""}`} onClick={() => setActiveTab("planner")}>
            <MdEventNote size={20} />
            <p>Planner</p>
          </div>

          <div className={`nav-item ${activeTab === "timetable" ? "active" : ""}`} onClick={() => setActiveTab("timetable")}>
            <MdAccessTime size={20} />
            <p>Timetable</p>
          </div>
        </footer>

      </div>
    </div>
  );
}

export default App;
