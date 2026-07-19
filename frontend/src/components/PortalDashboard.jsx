import React, { useState, useEffect } from 'react';
import { BookOpen, Bell, Clock, Calendar, ArrowRight, UserCheck } from 'lucide-react';
import { getTodayInfo } from '../api/client';

export default function PortalDashboard({
  user,
  token,
  timetable,
  announcements,
  setTab,
  onRequestLeader,
  requestStatus,
}) {
  const [ongoingClass, setOngoingClass] = useState(null);
  const [nextClass, setNextClass] = useState(null);
  const [minutesRemaining, setMinutesRemaining] = useState(null);
  const [localTime, setLocalTime] = useState(getTodayInfo());
  const [materials, setMaterials] = useState([]);

  // Fetch materials for deadlines tracking
  useEffect(() => {
    if (token) {
      const fetchMaterials = async () => {
        try {
          const res = await fetch(`/api/materials`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            setMaterials(data);
          }
        } catch (e) {
          console.error("Dashboard failed to fetch materials for deadlines:", e);
        }
      };
      fetchMaterials();
    }
  }, [token]);

  // Check if a date string is tomorrow (supports both standard YYYY-MM-DD and day name strings like "Monday")
  const isDueTomorrow = (dueDateStr) => {
    if (!dueDateStr) return false;
    
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];
    
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const tomorrowDayName = days[tomorrow.getDay()];
    
    const cleanDue = String(dueDateStr).toLowerCase().trim();
    return cleanDue === tomorrowStr || cleanDue === tomorrowDayName.toLowerCase();
  };

  const dueTomorrowItems = [
    ...announcements.filter(a => isDueTomorrow(a.due_date)).map(a => ({ type: 'announcement', title: a.title, message: a.message, subject: 'Announcement' })),
    ...materials.filter(m => isDueTomorrow(m.due_date)).map(m => ({ type: 'material', title: m.title, message: `File: ${m.file_name}`, subject: m.subject }))
  ];

  useEffect(() => {
    const tick = () => setLocalTime(getTodayInfo());
    tick();
    const interval = setInterval(tick, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    console.log('Number of cards rendered in UI:', timetable.length);
  }, [timetable]);

  useEffect(() => {
    if (timetable.length === 0) {
      setOngoingClass(null);
      setNextClass(null);
      return;
    }

    const [sh, sm] = localTime.time.split(':').map(Number);
    const currMin = sh * 60 + sm;

    let active = null;
    let upcoming = null;
    let minDiff = Infinity;

    timetable.forEach((c) => {
      const [startH, startM] = c.start_time.split(':').map(Number);
      const [endH, endM] = c.end_time.split(':').map(Number);
      const classStart = startH * 60 + startM;
      const classEnd = endH * 60 + endM;

      if (currMin >= classStart && currMin < classEnd) {
        active = c;
      } else if (classStart > currMin) {
        const diff = classStart - currMin;
        if (diff < minDiff) {
          minDiff = diff;
          upcoming = c;
        }
      }
    });

    setOngoingClass(active);
    setNextClass(upcoming);
    setMinutesRemaining(minDiff !== Infinity ? minDiff : null);
  }, [localTime, timetable]);

  const getRecentNotices = () => announcements.slice(0, 3);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      <div className="welcome-banner">
        <div>
          <h2 className="welcome-title">Welcome back, {user.name}!</h2>
          <p className="welcome-subtitle">
            {user.branch} • Year {user.year} • Section {user.section} • {user.email}
          </p>
        </div>
        {user.role === 'student' && (
          <div className="leader-request-row">
            <span className="leader-request-label">Class Leader access</span>
            {requestStatus === 'Pending' ? (
              <span className="badge badge-admin">Pending review</span>
            ) : requestStatus === 'Approved' ? (
              <span className="badge badge-leader">Approved</span>
            ) : requestStatus === 'Rejected' ? (
              <span className="badge badge-danger">Rejected</span>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={onRequestLeader}>
                <UserCheck size={16} /> Request access
              </button>
            )}
          </div>
        )}
      </div>

      {dueTomorrowItems.length > 0 && (
        <div style={{
          padding: '16px 20px',
          background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.1), rgba(225, 29, 72, 0.15))',
          border: '1px solid rgba(244, 63, 94, 0.3)',
          borderRadius: '16px',
          boxShadow: '0 4px 20px rgba(244, 63, 94, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
          animation: 'pulse 2s infinite ease-in-out'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'rgba(244, 63, 94, 0.85)' }}>
            <span style={{ fontSize: '20px' }}>⚠️</span>
            <h3 style={{ fontSize: '15px', fontWeight: '800', margin: 0 }}>URGENT: Submissions & Deadlines Due Tomorrow!</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {dueTomorrowItems.map((item, idx) => (
              <div key={idx} style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-color)',
                padding: '10px 14px',
                borderRadius: '10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div>
                  <span style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--primary-dark)', background: 'rgba(99, 102, 241, 0.1)', padding: '2px 8px', borderRadius: '8px', marginRight: '8px' }}>
                    {item.subject}
                  </span>
                  <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{item.title}</strong>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>{item.message}</p>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => setTab(item.type === 'announcement' ? 'notices' : 'materials')}>
                  View
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="countdown-banner">
        <div className="countdown-info">
          <div className="stat-icon primary" style={{ width: '56px', height: '56px' }}>
            <Clock size={28} />
          </div>
          <div>
            {ongoingClass ? (
              <>
                <span className="badge badge-leader" style={{ marginBottom: '6px' }}>In progress</span>
                <h3 className="countdown-heading">{ongoingClass.subject}</h3>
                <p className="countdown-meta">
                  {ongoingClass.faculty} • {ongoingClass.start_time} – {ongoingClass.end_time}
                </p>
              </>
            ) : nextClass ? (
              <>
                <span className="badge badge-student" style={{ marginBottom: '6px' }}>Up next</span>
                <h3 className="countdown-heading">{nextClass.subject}</h3>
                <p className="countdown-meta">
                  Starts in {minutesRemaining} min • {nextClass.start_time} • {nextClass.faculty}
                </p>
              </>
            ) : (
              <>
                <span className="badge badge-danger" style={{ marginBottom: '6px' }}>Free</span>
                <h3 className="countdown-heading">No more classes today</h3>
                <p className="countdown-meta">{localTime.day} — enjoy your break</p>
              </>
            )}
          </div>
        </div>
        {nextClass && minutesRemaining != null && (
          <div className="countdown-clock">
            {String(Math.floor(minutesRemaining / 60)).padStart(2, '0')}:
            {String(minutesRemaining % 60).padStart(2, '0')}
          </div>
        )}
      </div>

      <div className="stats-grid">
        <div className="stat-box">
          <div className="stat-info">
            <h3>Today&apos;s classes</h3>
            <p>{timetable.length}</p>
          </div>
          <div className="stat-icon primary"><BookOpen size={24} /></div>
        </div>
        <div className="stat-box">
          <div className="stat-info">
            <h3>Announcements</h3>
            <p>{announcements.length}</p>
          </div>
          <div className="stat-icon secondary"><Bell size={24} /></div>
        </div>
        <div className="stat-box">
          <div className="stat-info">
            <h3>Today</h3>
            <p style={{ fontSize: '20px' }}>{localTime.day}</p>
          </div>
          <div className="stat-icon emerald"><Calendar size={24} /></div>
        </div>
        <div className="stat-box">
          <div className="stat-info">
            <h3>Current time</h3>
            <p>{localTime.time}</p>
          </div>
          <div className="stat-icon rose"><Clock size={24} /></div>
        </div>
      </div>

      <div className="dashboard-split">
        <div className="portal-card">
          <div className="portal-card-header">
            <h3 className="portal-card-title">
              <Calendar size={18} /> Today&apos;s schedule ({localTime.day})
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('timetable')}>
              Full week <ArrowRight size={14} />
            </button>
          </div>
          <div className="schedule-list">
            {timetable.length === 0 ? (
              <div className="empty-state">
                <BookOpen size={36} />
                <p>No classes scheduled for {localTime.day}.</p>
              </div>
            ) : (
              timetable.map((c) => {
                const [startH, startM] = c.start_time.split(':').map(Number);
                const [endH, endM] = c.end_time.split(':').map(Number);
                const [sh, sm] = localTime.time.split(':').map(Number);
                const classStart = startH * 60 + startM;
                const classEnd = endH * 60 + endM;
                const active = sh * 60 + sm >= classStart && sh * 60 + sm < classEnd;

                return (
                  <div key={c.id} className={`schedule-item ${active ? 'active' : ''}`}>
                    <div className="schedule-time">
                      <span>{c.start_time}</span>
                      <small>{c.end_time}</small>
                    </div>
                    <div>
                      <div className="schedule-subject">{c.subject}</div>
                      <div className="schedule-faculty">{c.faculty}</div>
                    </div>
                    {active && <span className="badge badge-leader">Live</span>}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="portal-card">
          <div className="portal-card-header">
            <h3 className="portal-card-title">
              <Bell size={18} /> Recent notices
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('notices')}>
              View all <ArrowRight size={14} />
            </button>
          </div>
          <div className="notice-preview-list">
            {getRecentNotices().length === 0 ? (
              <div className="empty-state">
                <Bell size={36} />
                <p>No announcements yet.</p>
              </div>
            ) : (
              getRecentNotices().map((a) => (
                <div key={a.id} className="notice-preview-item">
                  <div className="notice-preview-meta">
                    <span>{a.created_by}</span>
                    <span>{new Date(a.created_at).toLocaleDateString()}</span>
                  </div>
                  <div className="notice-preview-title">{a.title}</div>
                  <div className="notice-preview-body">{a.message}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
