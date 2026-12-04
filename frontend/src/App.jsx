import React, { useState, useEffect, useCallback } from 'react';
import PortalDashboard from './components/PortalDashboard';
import PortalTimetable from './components/PortalTimetable';
import PortalNotices from './components/PortalNotices';
import PortalAdmin from './components/PortalAdmin';
import PortalMaterials from './components/PortalMaterials';
import PortalProfile from './components/PortalProfile';

import AuthModal from './components/AuthModal';

import { 
  BookOpen, Bell, Calendar, RefreshCw, Users, Book, X, User, Shield, LogOut, Sun, Moon
} from 'lucide-react';

import {
  API_BASE,
  saveSession,
  clearSession,
  loadStoredSession,
  registerStudent,
  loginUser,
  fetchProfile,
  fetchLeaderRequestStatus,
  checkServerHealth,
  resolveDay,
  apiRequest,
} from './api/client';

export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('timetable_token') || '');
  const [activeTab, setActiveTab] = useState('dashboard'); // dashboard, timetable, notices, materials, admin
  const [clock, setClock] = useState({ day: 'Monday', time: '08:00', enabled: false });
  const [timetable, setTimetable] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [notificationsHistory, setNotificationsHistory] = useState([]);
  const [lastViewedAlerts, setLastViewedAlerts] = useState(localStorage.getItem('alerts_last_viewed') || new Date(0).toISOString());
  
  const [theme, setTheme] = useState(localStorage.getItem('timetable_theme') || 'light');
  
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark-theme');
    } else {
      document.documentElement.classList.remove('dark-theme');
    }
    localStorage.setItem('timetable_theme', theme);
  }, [theme]);

  // Auth Modal/Drawer State for Landing Page
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [registerMode, setRegisterMode] = useState(false);
  const [registerForm, setRegisterForm] = useState({
    name: '', email: '', rollNumber: '', password: '', confirmPassword: '', branch: 'AI&DS', year: '3rd', section: 'A'
  });
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [serverOnline, setServerOnline] = useState(null);
  
  // UI Panels
  const [isNotificationsDrawerOpen, setIsNotificationsDrawerOpen] = useState(false);
  const [requestStatus, setRequestStatus] = useState('');
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Ask for browser push notifications
  useEffect(() => {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission();
      }
    }
  }, []);

  // Fetch initial clock settings
  const fetchClock = async () => {
    try {
      const res = await fetch(`${API_BASE}/system/clock`);
      if (res.ok) {
        const data = await res.json();
        setClock(data);
      }
    } catch (e) {
      console.error("Could not fetch clock settings:", e);
    }
  };

  useEffect(() => {
    fetchClock();
    checkServerHealth().then(setServerOnline);
  }, []);

  const applySession = useCallback((profile, jwtToken) => {
    setUser(profile);
    setToken(jwtToken);
    saveSession(profile, jwtToken);
  }, []);

  const refreshLeaderRequestStatus = useCallback(async (jwtToken) => {
    try {
      const request = await fetchLeaderRequestStatus(jwtToken);
      if (request?.status) {
        setRequestStatus(request.status);
      } else {
        setRequestStatus('');
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  // Restore and validate session on load
  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      const stored = loadStoredSession();
      if (!stored) {
        if (!cancelled) setSessionLoading(false);
        return;
      }

      try {
        const profile = await fetchProfile(stored.token);
        if (cancelled) return;
        applySession(profile, stored.token);
        await refreshLeaderRequestStatus(stored.token);
        fetchNotificationsHistory(stored.token);
      } catch {
        if (!cancelled) {
          clearSession();
          setUser(null);
          setToken('');
        }
      } finally {
        if (!cancelled) setSessionLoading(false);
      }
    }

    restoreSession();
    return () => { cancelled = true; };
  }, [applySession, refreshLeaderRequestStatus]);

  // Fetch timetable, announcements and alerts history
  useEffect(() => {
    if (user) {
      fetchTimetable();
      fetchAnnouncements();
      fetchNotificationsHistory(token);
    }
  }, [user, clock, refreshTrigger]);

  // Refresh profile from server when opening My Profile
  useEffect(() => {
    if (activeTab !== 'profile' || !token) return;
    let cancelled = false;
    (async () => {
      try {
        const profile = await fetchProfile(token);
        if (!cancelled) {
          setUser(profile);
          saveSession(profile, token);
        }
      } catch {
        /* keep cached profile */
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab, token]);

  // Connect to live SSE notification stream
  useEffect(() => {
    if (!user) return;

    const params = new URLSearchParams({
      role: user.role,
      branch: user.branch || '',
      year: user.year || '',
      section: user.section || ''
    }).toString();

    const eventSource = new EventSource(`${API_BASE}/notifications/stream?${params}`);

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'connected') return;

        console.log("Real-time Alert Received:", data);

        // Sound chime & trigger native browser notification
        playSynthesizedTone(data.type);
        triggerNativeNotification(data.title, data.message);
        
        // Refresh local dashboard data
        setRefreshTrigger(prev => prev + 1);
      } catch (err) {
        console.error("SSE parsing error:", err);
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, [user]);

  const fetchTimetable = async (jwtToken) => {
    const activeToken = jwtToken || token;
    if (!activeToken || !user) return;
    const day = resolveDay(clock);
    try {
      const data = await apiRequest(
        `/timetable?branch=${encodeURIComponent(user.branch)}&year=${encodeURIComponent(user.year)}&section=${encodeURIComponent(user.section)}&day=${encodeURIComponent(day)}&t=${Date.now()}`,
        { token: activeToken }
      );
      console.log('Dashboard fetch results:', data);
      setTimetable(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAnnouncements = async (jwtToken) => {
    const activeToken = jwtToken || token;
    if (!activeToken || !user) return;
    try {
      const data = await apiRequest(
        `/announcements?branch=${encodeURIComponent(user.branch)}&year=${encodeURIComponent(user.year)}&section=${encodeURIComponent(user.section)}&t=${Date.now()}`,
        { token: activeToken }
      );
      setAnnouncements(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchNotificationsHistory = async (jwtToken) => {
    const activeToken = jwtToken || token;
    if (!activeToken) return;
    try {
      const data = await apiRequest('/notifications', { token: activeToken });
      setNotificationsHistory(data);
    } catch (e) {
      console.error(e);
    }
  };

  const triggerNativeNotification = (title, message) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body: message,
          tag: 'timetable-alert',
          requireInteraction: true
        });
      } catch (e) {
        console.warn("Native Notification block:", e);
      }
    }
  };

  const playSynthesizedTone = (type) => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);

      if (type === 'emergency') {
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(850, audioCtx.currentTime);
        osc1.frequency.linearRampToValueAtTime(250, audioCtx.currentTime + 0.3);
        
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(950, audioCtx.currentTime + 0.1);
        osc2.frequency.linearRampToValueAtTime(350, audioCtx.currentTime + 0.5);

        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.6);
        osc1.start(audioCtx.currentTime);
        osc1.stop(audioCtx.currentTime + 0.35);
        osc2.start(audioCtx.currentTime + 0.1);
        osc2.stop(audioCtx.currentTime + 0.6);
      } else {
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(880, audioCtx.currentTime);
        osc2.frequency.setValueAtTime(1180, audioCtx.currentTime + 0.08);

        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.45);
        osc1.start(audioCtx.currentTime);
        osc1.stop(audioCtx.currentTime + 0.15);
        osc2.start(audioCtx.currentTime + 0.08);
        osc2.stop(audioCtx.currentTime + 0.45);
      }
    } catch (e) {
      console.warn("Audio chime block:", e);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const data = await loginUser({
        email: loginForm.email.trim(),
        password: loginForm.password,
      });
      applySession(data.user, data.token);
      setShowAuthModal(false);
      setActiveTab('dashboard');
      setRegisterMode(false);
      await refreshLeaderRequestStatus(data.token);
      fetchNotificationsHistory(data.token);
    } catch (err) {
      setAuthError(err.message || 'Invalid credentials');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setAuthError('');

    if (registerForm.password.length < 6) {
      setAuthError('Password must be at least 6 characters');
      return;
    }
    if (registerForm.password !== registerForm.confirmPassword) {
      setAuthError('Passwords do not match');
      return;
    }

    setAuthLoading(true);
    try {
      const data = await registerStudent({
        name: registerForm.name.trim(),
        email: registerForm.email.trim(),
        roll_number: registerForm.rollNumber.trim(),
        password: registerForm.password,
        branch: registerForm.branch || 'AI&DS',
        year: registerForm.year,
        section: registerForm.section,
      });
      applySession(data.user, data.token);
      setLoginForm({ email: registerForm.email.trim(), password: '' });
      setShowAuthModal(false);
      setActiveTab('dashboard');
      setRegisterMode(false);
      setRequestStatus('');
      fetchNotificationsHistory(data.token);
    } catch (err) {
      setAuthError(err.message || 'Registration failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    clearSession();
    setUser(null);
    setToken('');
    setRequestStatus('');
    setLoginForm({ email: '', password: '' });
    setRegisterForm({
      name: '', email: '', rollNumber: '', password: '', confirmPassword: '', branch: 'AI&DS', year: '3rd', section: 'A'
    });
  };

  const handleRequestLeader = async () => {
    if (!user) return;
    try {
      await apiRequest('/leader/request', {
        method: 'POST',
        token,
        body: { student_id: user.student_id },
      });
      setRequestStatus('Pending');
    } catch (err) {
      console.error(err);
    }
  };

  const handleRefreshData = () => {
    console.log('[App] handleRefreshData triggered — refreshing timetable + announcements');
    setRefreshTrigger(prev => prev + 1);
    fetchTimetable();
    fetchAnnouncements();
    fetchNotificationsHistory(token);
  };

  const markAllAlertsAsRead = () => {
    const timestamp = new Date().toISOString();
    setLastViewedAlerts(timestamp);
    localStorage.setItem('alerts_last_viewed', timestamp);
  };

  // Count alerts that arrived after lastViewedAlerts timestamp
  const unreadAlertsCount = notificationsHistory.filter(n => new Date(n.created_at) > new Date(lastViewedAlerts)).length;

  // --- PUBLIC LANDING VIEW IF NOT LOGGED IN ---
  if (sessionLoading) {
    return (
      <div className="landing-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          <RefreshCw size={28} className="pulse-dot" style={{ margin: '0 auto 16px', background: 'transparent' }} />
          <p>Loading your session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="landing-container">
        {serverOnline === false && (
          <div className="server-offline-banner">
            Backend is not running. Start it with <code>cd backend && npm start</code>, then refresh this page.
          </div>
        )}
        {serverOnline?.online && (
          <div className="server-online-banner">Server connected • Database ready</div>
        )}

        <header className="landing-header">
          <div className="landing-brand">
            <div className="sidebar-logo">AC</div>
            <div>
              <h1>Academic Connect</h1>
              <span>Academic dashboard for students</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              type="button"
              className="icon-btn theme-toggle-btn"
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)'
              }}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setRegisterMode(false); setAuthError(''); setShowAuthModal(true); }}
            >
              Sign In
            </button>
          </div>
        </header>

        <section className="landing-hero">
          <h2>Your class schedule, reminders &amp; notices — in one place</h2>
          <p>
            Register with your own college email id, pick your branch, year, and section, and access your timetable,
            announcements, and study materials anytime.
          </p>
          <div className="landing-hero-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => { setRegisterMode(true); setAuthError(''); setShowAuthModal(true); }}
            >
              Register as Student
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => { setRegisterMode(false); setAuthError(''); setShowAuthModal(true); }}
            >
              Sign In
            </button>
          </div>
        </section>

        <div className="landing-grid">
          <div className="landing-card">
            <div className="landing-card-icon"><Calendar size={22} /></div>
            <h3>Daily &amp; weekly timetable</h3>
            <p>View classes filtered by your branch, year, and section with faculty and timings.</p>
          </div>
          <div className="landing-card">
            <div className="landing-card-icon"><Bell size={22} /></div>
            <h3>Smart notifications</h3>
            <p>Morning reminders, pre-class alerts, and section announcements delivered live.</p>
          </div>
          <div className="landing-card">
            <div className="landing-card-icon"><Book size={22} /></div>
            <h3>Study materials</h3>
            <p>Download PDF notes uploaded by your class representatives.</p>
          </div>
        </div>

        {/* About the Portal Section */}
        <section className="landing-about" style={{
          maxWidth: '960px',
          margin: '60px auto 20px',
          padding: '40px',
          background: 'rgba(255, 255, 255, 0.4)',
          backdropFilter: 'blur(10px)',
          borderRadius: '16px',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          textAlign: 'left'
        }}>
          <h2 style={{ fontSize: '22px', fontWeight: '800', marginBottom: '16px', color: 'var(--text-primary)', textAlign: 'center' }}>
            About Academic Connect
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', marginBottom: '14px' }}>
            Academic Connect is an advanced, automated student portal designed to consolidate class schedules, announcements, and study materials in one responsive dashboard. By registering with their own college email ids, students can view their specific class planner.
          </p>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', marginBottom: '14px' }}>
            <strong>AI-Powered Timetable Uploads:</strong> Instead of manually typing in every lecture, Class Representatives and Administrators can upload an image of their class timetable. The integrated <strong>Gemini 1.5 Flash Vision API</strong> automatically analyzes the image, extracts the classes, timings, and faculty names, and populates the database instantly.
          </p>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', lineHeight: '1.6', marginBottom: '0' }}>
            <strong>CR Access Controls:</strong> To maintain schedule integrity, students requesting Class Representative privileges must be vetted and approved by an Administrator through the console before they are allowed to modify calendars or broadcast notifications.
          </p>
        </section>

        {/* Footer with Copyright and License */}
        <footer className="landing-footer" style={{
          textAlign: 'center',
          padding: '40px 20px',
          marginTop: '60px',
          borderTop: '1px solid var(--border-color)',
          color: 'var(--text-muted)',
          fontSize: '13px',
          lineHeight: '1.5'
        }}>
          <p style={{ marginBottom: '8px' }}>
            <strong>Academic Connect</strong> — Bridging academic schedules with real-time sync.
          </p>
          <p style={{ fontSize: '12px', opacity: 0.8 }}>
            Copyright © 2026 Academic Connect. All Rights Reserved.
          </p>
          <p style={{ fontSize: '11px', marginTop: '6px', opacity: 0.6 }}>
            Licensed under the <a href="#mit-license" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>MIT License</a>. Open source college portal utility.
          </p>
        </footer>

        {showAuthModal && (
          <AuthModal
            registerMode={registerMode}
            setRegisterMode={(mode) => { setRegisterMode(mode); setAuthError(''); }}
            loginForm={loginForm}
            setLoginForm={setLoginForm}
            registerForm={registerForm}
            setRegisterForm={setRegisterForm}
            authError={authError}
            authLoading={authLoading}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onClose={() => { setShowAuthModal(false); setAuthError(''); }}
          />
        )}
      </div>
    );
  }

  // --- LOGGED IN APPLICATION LAYOUT ---
  return (
    <div className="portal-wrapper">
      
      {/* 1. Sidebar Navigation */}
      <aside className="portal-sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo">AC</div>
          <div>
            <h1 style={{ fontSize: '16px', fontWeight: '800', lineHeight: 1.1 }}>Academic Connect</h1>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
              {user.role === 'admin' ? 'All Branches' : `${user.branch} Branch`}
            </span>
          </div>
        </div>

        <nav className="sidebar-menu">
          <button 
            className={`sidebar-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <Users size={18} /> Overview Dashboard
          </button>
          <button 
            className={`sidebar-item ${activeTab === 'timetable' ? 'active' : ''}`}
            onClick={() => setActiveTab('timetable')}
          >
            <Calendar size={18} /> Lectures Planner
          </button>
          <button 
            className={`sidebar-item ${activeTab === 'notices' ? 'active' : ''}`}
            onClick={() => setActiveTab('notices')}
          >
            <Bell size={18} /> Notice Bulletin
          </button>
          <button 
            className={`sidebar-item ${activeTab === 'materials' ? 'active' : ''}`}
            onClick={() => setActiveTab('materials')}
          >
            <Book size={18} /> Study Material Library
          </button>
          <button 
            className={`sidebar-item ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <User size={18} /> My Profile
          </button>
          
          {user.role === 'admin' && (
            <button 
              className={`sidebar-item ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => setActiveTab('admin')}
            >
              <Shield size={18} /> Administrative Console
            </button>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-sidebar-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '13px', color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '120px' }}>
                {user.name}
              </strong>
              <button 
                className="icon-btn" 
                onClick={handleLogout} 
                title="Log Out" 
                style={{ padding: '2px', color: 'var(--accent-rose)', marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                <LogOut size={14} />
              </button>
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)', marginTop: '2px' }}>
              {user.branch} - Sec {user.section}
            </div>
            <span className={`badge badge-${user.role}`} style={{ fontSize: '9px', textAlign: 'center', display: 'block', marginTop: '6px' }}>
              {user.role === 'class_leader' ? 'Class Rep' : user.role}
            </span>
          </div>
        </div>
      </aside>

      {/* 2. Main Portal Body */}
      <div className="portal-content-area">
        
        {/* Header Title bar */}
        <header className="portal-topbar">
          <h2>
            {activeTab === 'dashboard' && 'Academic Overview'}
            {activeTab === 'timetable' && 'Schedule Grid'}
            {activeTab === 'notices' && 'Announcement Board'}
            {activeTab === 'materials' && 'Course Documents Library'}
            {activeTab === 'profile' && 'My Profile'}
            {activeTab === 'admin' && 'College Admin Console'}
          </h2>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <span style={{ color: 'var(--accent-emerald)', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
              <RefreshCw size={13} className="pulse-dot" style={{ backgroundColor: 'transparent' }} /> Live Alerts Linked
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button 
              className="btn btn-secondary" 
              style={{ padding: '8px 14px', position: 'relative' }}
              onClick={() => {
                fetchNotificationsHistory(token);
                setIsNotificationsDrawerOpen(true);
                markAllAlertsAsRead();
              }}
            >
              <Bell size={16} />
              {unreadAlertsCount > 0 && (
                <span 
                  style={{ 
                    position: 'absolute', 
                    top: '-3px', 
                    right: '-3px', 
                    width: '8px', 
                    height: '8px', 
                    borderRadius: '50%', 
                    backgroundColor: 'var(--accent-rose)',
                    animation: 'pulse-glow 1.5s infinite'
                  }}
                ></span>
              )}
            </button>
          </div>
        </header>

        {/* Page Content viewport */}
        <div className="portal-page-content">
          
          {/* Dashboard Panel */}
          {activeTab === 'dashboard' && (
            <PortalDashboard 
              user={user}
              token={token}
              timetable={timetable}
              announcements={announcements}
              setTab={setActiveTab}
              onRequestLeader={handleRequestLeader}
              requestStatus={requestStatus}
            />
          )}

          {/* Timetable Planner Grid Tab */}
          {activeTab === 'timetable' && (
            <PortalTimetable 
              user={user}
              token={token}
              clock={clock}
              onRefreshData={handleRefreshData}
              refreshTrigger={refreshTrigger}
            />
          )}

          {/* Notices Board Tab */}
          {activeTab === 'notices' && (
            <PortalNotices 
              user={user}
              token={token}
              announcements={announcements}
              onRefreshData={handleRefreshData}
            />
          )}

          {/* Study Materials Tab */}
          {activeTab === 'materials' && (
            <PortalMaterials 
              user={user}
              token={token}
              timetable={timetable}
              onRefreshData={handleRefreshData}
            />
          )}

          {activeTab === 'profile' && (
            <PortalProfile 
              user={user} 
              token={token}
              requestStatus={requestStatus} 
              onRequestLeader={handleRequestLeader} 
              onUpdateProfile={(updatedUser) => {
                setUser(updatedUser);
                saveSession(updatedUser, token);
              }}
            />
          )}

          {/* Admin Console Tab */}
          {activeTab === 'admin' && (
            <PortalAdmin 
              user={user}
              token={token}
              onRefreshData={handleRefreshData}
              refreshTrigger={refreshTrigger}
            />
          )}

        </div>
      </div>

      {/* 3. SLIDE-OUT NOTIFICATIONS HISTORY DRAWER */}
      {isNotificationsDrawerOpen && (
        <div className="drawer-overlay" onClick={() => setIsNotificationsDrawerOpen(false)} />
      )}
      <div className={`notifications-drawer ${isNotificationsDrawerOpen ? 'open' : ''}`}>
        <div className="drawer-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bell size={18} style={{ color: 'var(--primary-light)' }} /> System Alerts History
          </h3>
          <button className="icon-btn" onClick={() => setIsNotificationsDrawerOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>
        <div className="drawer-content">
          {notificationsHistory.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
              No notification alerts log found.
            </div>
          ) : (
            notificationsHistory.map(alert => (
              <div 
                key={alert.id} 
                className={`drawer-alert-card ${alert.type}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <span style={{ fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {alert.type.replace('_', ' ')}
                  </span>
                  <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                    {new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <h4 style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', marginTop: '4px' }}>
                  {alert.title}
                </h4>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>
                  {alert.message}
                </p>
                {alert.branch && alert.branch !== 'ALL' && (
                  <span style={{ alignSelf: 'flex-start', fontSize: '9px', backgroundColor: 'rgba(255,255,255,0.05)', padding: '2px 6px', borderRadius: '4px', marginTop: '6px', color: 'var(--text-muted)' }}>
                    Target: {alert.branch}-{alert.year}-{alert.section}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
