import React, { useState, useEffect } from 'react';
import { Bell, Plus, Trash, Send, X, ShieldAlert, Sparkles, Megaphone, Clock, Calendar, RefreshCw, Pencil } from 'lucide-react';

import { API_BASE, apiRequest } from '../api/client';

export default function PortalNotices({ user, token, announcements, onRefreshData }) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState(null);
  const [noticeForm, setNoticeForm] = useState({ title: '', message: '', due_date: '' });
  
  // Tab within Notices: 'bulletin' (announcements) vs 'alerts' (persistent notification logs)
  const [noticesSubTab, setNoticesSubTab] = useState('bulletin');
  const [notificationsHistory, setNotificationsHistory] = useState([]);
  
  const [targetScope, setTargetScope] = useState({
    branch: user ? user.branch : 'AI&DS',
    year: user ? user.year : '3rd',
    section: user ? user.section : 'A'
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (user && user.role !== 'admin') {
      setTargetScope({
        branch: user.branch,
        year: user.year,
        section: user.section
      });
    }
  }, [user]);

  // Fetch notifications history whenever sub-tab is flipped to 'alerts'
  useEffect(() => {
    if (noticesSubTab === 'alerts' && token) {
      fetchNotificationsHistory();
    }
  }, [noticesSubTab, token]);

  const fetchNotificationsHistory = async () => {
    try {
      const res = await fetch(`${API_BASE}/notifications`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotificationsHistory(data);
      }
    } catch (e) {
      console.error("Error fetching notifications history:", e);
    }
  };

  const resetNoticeForm = () => {
    setEditingNotice(null);
    setNoticeForm({ title: '', message: '', due_date: '' });
    setErrorMsg('');
    setSuccessMsg('');
  };

  const openCreateModal = () => {
    resetNoticeForm();
    setIsModalOpen(true);
  };

  const openEditModal = (announcement) => {
    setEditingNotice(announcement);
    setNoticeForm({
      title: announcement.title || '',
      message: announcement.message || '',
      due_date: announcement.due_date || ''
    });
    setTargetScope({
      branch: announcement.branch || user?.branch || 'AI&DS',
      year: announcement.year || user?.year || '3rd',
      section: announcement.section || user?.section || 'A'
    });
    setErrorMsg('');
    setSuccessMsg('');
    setIsModalOpen(true);
  };

  const handlePostNotice = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`${API_BASE}/announcements${editingNotice ? `/${editingNotice.id}` : ''}`, {
        method: editingNotice ? 'PUT' : 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title: noticeForm.title,
          message: noticeForm.message,
          branch: targetScope.branch,
          year: targetScope.year,
          section: targetScope.section,
          due_date: noticeForm.due_date || null
        })
      });
      if (res.ok) {
        resetNoticeForm();
        setSuccessMsg(editingNotice ? 'Announcement updated successfully!' : 'Announcement published and notifications sent!');
        onRefreshData();
        setTimeout(() => {
          setIsModalOpen(false);
          setSuccessMsg('');
        }, 1200);
      } else {
        const data = await res.json();
        setErrorMsg(data.error || (editingNotice ? 'Failed to update announcement' : 'Failed to publish announcement'));
      }
    } catch (err) {
      setErrorMsg('Server connection failed');
    }
  };

  const handleDeleteNotice = async (id) => {
    if (!window.confirm("Are you sure you want to delete this notice?")) return;
    try {
      const res = await fetch(`${API_BASE}/announcements/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        onRefreshData();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete announcement');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteAlertLog = async (id) => {
    if (!window.confirm("Delete this system log entry?")) return;
    try {
      const res = await fetch(`${API_BASE}/notifications/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        await fetchNotificationsHistory();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete system log');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const filteredNotices = announcements.filter(a => {
    const term = searchTerm.toLowerCase();
    return (
      a.title.toLowerCase().includes(term) ||
      a.message.toLowerCase().includes(term) ||
      a.created_by.toLowerCase().includes(term)
    );
  });

  const formatNotifyTime = (isoString) => {
    const d = new Date(isoString);
    let h = d.getHours();
    let m = d.getMinutes();
    const amp = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${String(m).padStart(2, '0')} ${amp}`;
  };

  return (
    <div className="notice-board-container">
      
      {/* Scope Filter Bar */}
      <div className="timetable-filters">
        <div style={{ display: 'flex', gap: '8px' }}>
          <button 
            className={`btn ${noticesSubTab === 'bulletin' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '8px 16px', fontSize: '12px' }}
            onClick={() => setNoticesSubTab('bulletin')}
          >
            📢 Announcements Board
          </button>
          <button 
            className={`btn ${noticesSubTab === 'alerts' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '8px 16px', fontSize: '12px' }}
            onClick={() => setNoticesSubTab('alerts')}
          >
            🔔 System Alerts Log ({notificationsHistory.length})
          </button>
        </div>

        {noticesSubTab === 'bulletin' && (
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <Megaphone size={16} style={{ color: 'var(--primary-light)' }} />
            <input 
              type="text" 
              className="input-field" 
              placeholder="Search announcements..." 
              style={{ width: '220px', padding: '6px 12px' }}
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
            {user && (user.role === 'class_leader' || user.role === 'admin') && (
              <button className="btn btn-primary" onClick={openCreateModal} style={{ padding: '8px 16px' }}>
                <Plus size={16} /> Post Notice
              </button>
            )}
          </div>
        )}

        {noticesSubTab === 'alerts' && (
          <button className="btn btn-secondary" onClick={fetchNotificationsHistory} style={{ padding: '8px 16px' }}>
            <RefreshCw size={14} /> Refresh Logs
          </button>
        )}
      </div>

      {/* A. BULLETIN BOARD ANNOUNCEMENTS TAB */}
      {noticesSubTab === 'bulletin' && (
        <div className="notice-grid">
          {filteredNotices.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
              <Bell size={48} style={{ marginBottom: '12px', opacity: 0.3 }} />
              <p>No announcements posted for your section.</p>
            </div>
          ) : (
            filteredNotices.map(a => {
              const isEmergency = a.title.includes('EMERGENCY') || a.branch === 'ALL' || !a.branch;
              const scopeText = isEmergency ? 'Global Broadcast' : `${a.branch} - Year ${a.year} - Sec ${a.section}`;
              
              return (
                <div key={a.id} className={`notice-card ${isEmergency ? 'emergency' : ''}`}>
                  <div>
                    <div className="notice-card-header">
                      <span className="notice-card-author">{a.created_by}</span>
                      <span className={`badge ${isEmergency ? 'badge-danger' : 'badge-student'}`}>
                        {isEmergency ? 'Emergency' : 'Class Notice'}
                      </span>
                    </div>
                    {/* Date displayed at the top of the announcement content */}
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px', opacity: 0.8 }}>
                      <Calendar size={12} />
                      <span>{new Date(a.created_at).toLocaleDateString()}</span>
                    </div>
                    <h4 className="notice-card-title">{a.title}</h4>
                    <p className="notice-card-body">{a.message}</p>
                  </div>
                  
                  <div className="notice-card-footer">
                    <span>Scope: {scopeText}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {a.due_date && (
                        <span style={{ color: 'var(--accent-rose)', fontWeight: 'bold', marginRight: '8px' }}>Due: {a.due_date}</span>
                      )}
                      {user && (user.role === 'admin' || (user.role === 'class_leader' && a.branch === user.branch && a.year === user.year && a.section === user.section)) && (
                        <>
                          <button 
                            className="icon-btn delete" 
                            onClick={() => openEditModal(a)}
                            style={{ padding: '2px', color: 'var(--accent-cyan)', background: 'none', border: 'none', cursor: 'pointer' }}
                            title="Edit notice"
                          >
                            <Pencil size={12} />
                          </button>
                          <button 
                            className="icon-btn delete" 
                            onClick={() => handleDeleteNotice(a.id)}
                            style={{ padding: '2px', color: 'var(--accent-rose)', background: 'none', border: 'none', cursor: 'pointer' }}
                            title="Delete notice"
                          >
                            <Trash size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* B. PERSISTENT SYSTEM ALERTS LOGS TAB */}
      {noticesSubTab === 'alerts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '800px', margin: '0 auto' }}>
          {notificationsHistory.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
              <Clock size={48} style={{ marginBottom: '12px', opacity: 0.3 }} />
              <p>No persistent notifications log history found. Trigger simulators to log items!</p>
            </div>
          ) : (
            notificationsHistory.map(notif => (
              <div 
                key={notif.id} 
                style={{
                  display: 'flex',
                  gap: '16px',
                  padding: '16px 20px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  borderLeftWidth: '4px',
                  borderLeftColor: 
                    notif.type === 'emergency' ? 'var(--accent-rose)' :
                    notif.type === 'announcement' ? 'var(--accent-emerald)' :
                    notif.type === 'morning' ? 'var(--accent-cyan)' : 'var(--accent-amber)',
                  borderRadius: 'var(--radius-lg)'
                }}
              >
                <div style={{ fontSize: '20px' }}>
                  {notif.type === 'emergency' && '🚨'}
                  {notif.type === 'announcement' && '📢'}
                  {notif.type === 'morning' && '☀️'}
                  {notif.type === 'night' && '🌙'}
                  {notif.type === 'before_class' && '⏰'}
                </div>
                
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <span style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: '800', color: 'var(--text-muted)' }}>
                      {notif.type} Alert
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {formatNotifyTime(notif.created_at)} • {new Date(notif.created_at).toLocaleDateString()}
                      </span>
                      {user && (user.role === 'admin' || (user.role === 'class_leader' && (notif.branch === 'ALL' || notif.branch === user.branch) && notif.year === user.year && notif.section === user.section)) && (
                        <button
                          className="icon-btn delete"
                          onClick={() => handleDeleteAlertLog(notif.id)}
                          style={{ padding: '2px', color: 'var(--accent-rose)', background: 'none', border: 'none', cursor: 'pointer' }}
                          title="Delete log entry"
                        >
                          <Trash size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                  <h4 style={{ fontSize: '14px', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '4px' }}>
                    {notif.title}
                  </h4>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                    {notif.message}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Post Notice Modal */}
      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Send size={18} /> {editingNotice ? 'Edit Announcement' : 'Post Announcement notice'}
              </h3>
              <button className="icon-btn" onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handlePostNotice}>
              <div className="modal-body">
                {errorMsg && (
                  <div style={{ padding: '8px 12px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '6px', color: '#F87171', fontSize: '12px', marginBottom: '14px' }}>
                    {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div style={{ padding: '8px 12px', backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '6px', color: '#34D399', fontSize: '12px', marginBottom: '14px' }}>
                    {successMsg}
                  </div>
                )}

                {user.role === 'admin' ? (
                  <div className="admin-card" style={{ marginBottom: '16px', padding: '12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                      BROADCAST TARGET SCOPE (ADMIN ONLY)
                    </div>
                    <div className="form-grid" style={{ marginBottom: '0px' }}>
                      <div className="input-group">
                        <label>Branch</label>
                        <select className="input-field" value={targetScope.branch} onChange={e => setTargetScope({...targetScope, branch: e.target.value})}>
                          <option>AI&DS</option>
                          <option>CSE</option>
                          <option>ECE</option>
                          <option>IT</option>
                          <option>ME</option>
                        </select>
                      </div>
                      <div className="input-group">
                        <label>Year</label>
                        <select className="input-field" value={targetScope.year} onChange={e => setTargetScope({...targetScope, year: e.target.value})}>
                          <option>1st</option>
                          <option>2nd</option>
                          <option>3rd</option>
                          <option>4th</option>
                        </select>
                      </div>
                    </div>
                    <div className="input-group" style={{ marginBottom: '0px' }}>
                      <label>Section</label>
                      <select className="input-field" value={targetScope.section} onChange={e => setTargetScope({...targetScope, section: e.target.value})}>
                        <option>A</option>
                        <option>B</option>
                        <option>C</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '16px', background: 'rgba(99, 102, 241, 0.05)', padding: '8px 12px', borderRadius: '6px' }}>
                    Notice targets: <strong>{user.branch} - Year {user.year} - Section {user.section}</strong>
                  </div>
                )}

                <div className="input-group">
                  <label>Title Header</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="e.g. Record Submission Tomorrow"
                    value={noticeForm.title}
                    onChange={e => setNoticeForm({...noticeForm, title: e.target.value})}
                    required
                  />
                </div>

                <div className="input-group">
                  <label>Details Message</label>
                  <textarea 
                    className="input-field" 
                    rows={5}
                    style={{ resize: 'none' }}
                    placeholder="Write announcement description here..."
                    value={noticeForm.message}
                    onChange={e => setNoticeForm({...noticeForm, message: e.target.value})}
                    required
                  />
                </div>

                <div className="input-group">
                  <label>Auto-delete after due date (or 24 hrs if left blank)</label>
                  <input 
                    type="date" 
                    className="input-field" 
                    value={noticeForm.due_date}
                    onChange={e => setNoticeForm({...noticeForm, due_date: e.target.value})}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Send size={14} style={{ marginRight: '4px' }} /> {editingNotice ? 'Update Announcement' : 'Broadcast Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
