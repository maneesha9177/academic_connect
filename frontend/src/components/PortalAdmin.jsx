import React, { useState, useEffect } from 'react';
import { Shield, Check, X, AlertTriangle, Send, Award, Users, RefreshCw } from 'lucide-react';

import { API_BASE, apiRequest } from '../api/client';

export default function PortalAdmin({ user, token, onRefreshData, refreshTrigger }) {
  const [requests, setRequests] = useState([]);
  const [emergencyForm, setEmergencyForm] = useState({ title: '', message: '' });
  const [telegramForm, setTelegramForm] = useState({ branch: 'ALL', year: 'ALL', section: 'ALL', message: '' });
  const [tgLoading, setTgLoading] = useState(false);
  
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (user && user.role === 'admin' && token) {
      fetchRequests();
    }
  }, [refreshTrigger, user, token]);

  const fetchRequests = async () => {
    try {
      const res = await fetch(`${API_BASE}/leader/requests`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setRequests(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleLeaderApproval = async (requestId, approve) => {
    const status = approve ? 'Approved' : 'Rejected';
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`${API_BASE}/leader/request/${requestId}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        fetchRequests();
        onRefreshData();
        setSuccessMsg(`Leader request successfully ${status.toLowerCase()}!`);
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to update request');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Server connection failed');
    }
  };

  const handleSendEmergency = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`${API_BASE}/system/emergency`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(emergencyForm)
      });
      if (res.ok) {
        setSuccessMsg('🚨 EMERGENCY BROADCAST SENT SUCCESSFULLY!');
        setEmergencyForm({ title: '', message: '' });
        onRefreshData();
        setTimeout(() => setSuccessMsg(''), 4000);
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to broadcast');
      }
    } catch (err) {
      setErrorMsg('Server connection failed');
    }
  };

  const handleSendTelegram = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setTgLoading(true);
    try {
      const res = await fetch(`${API_BASE}/telegram/send-manual`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(telegramForm)
      });
      if (res.ok) {
        const data = await res.json();
        setSuccessMsg(`📢 Telegram notification broadcast completed! Notified ${data.notifiedCount} students.`);
        setTelegramForm({ branch: 'ALL', year: 'ALL', section: 'ALL', message: '' });
        setTimeout(() => setSuccessMsg(''), 4000);
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to send Telegram broadcast');
      }
    } catch (err) {
      setErrorMsg('Server connection failed');
    } finally {
      setTgLoading(false);
    }
  };

  if (!user || user.role !== 'admin') {
    return (
      <div className="portal-card" style={{ textAlign: 'center', padding: '60px', borderLeft: '4px solid var(--accent-rose)' }}>
        <Shield size={48} style={{ color: 'var(--accent-rose)', margin: '0 auto 16px auto' }} />
        <h3 style={{ fontSize: '18px', color: 'var(--text-primary)', marginBottom: '8px' }}>Access Denied</h3>
        <p style={{ color: 'var(--text-secondary)' }}>You must be logged in as an Administrator to view this page.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      
      {successMsg && (
        <div style={{ padding: '12px 16px', backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '8px', color: '#34D399', fontSize: '13px' }}>
          {successMsg}
        </div>
      )}
      {errorMsg && (
        <div style={{ padding: '12px 16px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', color: '#F87171', fontSize: '13px' }}>
          {errorMsg}
        </div>
      )}

      {/* Row containing leader requests and emergency forms */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '32px', alignItems: 'start' }}>
        
        {/* Class Leader Requests Table */}
        <div className="portal-card">
          <div className="portal-card-header">
            <h3 className="portal-card-title">
              <Award size={18} style={{ color: 'var(--primary-light)' }} /> Class Leader Applications
            </h3>
            <button className="icon-btn" onClick={fetchRequests}>
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Target Class</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                      No applications found.
                    </td>
                  </tr>
                ) : (
                  requests.map(r => (
                    <tr key={r.id}>
                      <td>
                        <div style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{r.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{r.email} {r.roll_number && `• ${r.roll_number}`}</div>
                      </td>
                      <td>
                        <strong>{r.branch}</strong> - Yr {r.year} - Sec {r.section}
                      </td>
                      <td>
                        <span 
                          className={`badge ${
                            r.status === 'Pending' ? 'badge-admin' : r.status === 'Approved' ? 'badge-leader' : 'badge-danger'
                          }`}
                          style={{ fontSize: '10px' }}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {r.status === 'Pending' ? (
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                            <button 
                              className="btn btn-secondary" 
                              style={{ padding: '6px 12px', fontSize: '11px', color: 'var(--accent-emerald)', borderColor: 'rgba(16, 185, 129, 0.3)' }}
                              onClick={() => handleLeaderApproval(r.id, true)}
                            >
                              <Check size={12} /> Approve
                            </button>
                            <button 
                              className="btn btn-secondary" 
                              style={{ padding: '6px 12px', fontSize: '11px', color: 'var(--accent-rose)', borderColor: 'rgba(244, 63, 94, 0.3)' }}
                              onClick={() => handleLeaderApproval(r.id, false)}
                            >
                              <X size={12} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Actioned</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* High-priority Emergency Broadcast Form */}
        <div className="portal-card" style={{ borderLeft: '4px solid var(--accent-rose)' }}>
          <div className="portal-card-header">
            <h3 className="portal-card-title" style={{ color: 'var(--accent-rose)' }}>
              <AlertTriangle size={18} /> High-Priority Broadcaster
            </h3>
          </div>

          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: '1.4' }}>
            Broadcasting sends a **native desktop OS push notification** instantly to **all connected browser clients**, bypassing year and section filters.
          </p>

          <form onSubmit={handleSendEmergency}>
            <div className="input-group">
              <label>Emergency Title</label>
              <input 
                type="text" 
                className="input-field" 
                placeholder="e.g. Severe Rainfall Holiday Notice"
                value={emergencyForm.title}
                onChange={e => setEmergencyForm({...emergencyForm, title: e.target.value})}
                required
              />
            </div>

            <div className="input-group">
              <label>Alert Message Content</label>
              <textarea 
                className="input-field" 
                rows={5}
                style={{ resize: 'none' }}
                placeholder="Type holiday instructions or urgent announcements..."
                value={emergencyForm.message}
                onChange={e => setEmergencyForm({...emergencyForm, message: e.target.value})}
                required
              />
            </div>

            <button type="submit" className="btn btn-danger" style={{ width: '100%', justifyContent: 'center' }}>
              <Send size={14} /> Broadcast Emergency Notification
            </button>
          </form>
        </div>

        {/* Telegram Manual Notification Card */}
        <div className="portal-card" style={{ borderLeft: '4px solid var(--primary-light)', marginTop: '24px' }}>
          <div className="portal-card-header">
            <h3 className="portal-card-title" style={{ color: 'var(--primary-light)' }}>
              <Send size={18} /> Send Telegram Notification
            </h3>
          </div>

          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: '1.4' }}>
            Send a manual Telegram notification to subscribed students matching the selected target branch, year, and section.
          </p>

          <form onSubmit={handleSendTelegram}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label>Branch</label>
                <select 
                  className="input-field" 
                  value={telegramForm.branch}
                  onChange={e => setTelegramForm({...telegramForm, branch: e.target.value})}
                >
                  <option value="ALL">ALL Branches</option>
                  <option value="AI&DS">AI&DS</option>
                  <option value="CSE">CSE</option>
                </select>
              </div>

              <div className="input-group" style={{ marginBottom: 0 }}>
                <label>Year</label>
                <select 
                  className="input-field" 
                  value={telegramForm.year}
                  onChange={e => setTelegramForm({...telegramForm, year: e.target.value})}
                >
                  <option value="ALL">ALL Years</option>
                  <option value="1st">1st Year</option>
                  <option value="2nd">2nd Year</option>
                  <option value="3rd">3rd Year</option>
                  <option value="4th">4th Year</option>
                </select>
              </div>

              <div className="input-group" style={{ marginBottom: 0 }}>
                <label>Section</label>
                <select 
                  className="input-field" 
                  value={telegramForm.section}
                  onChange={e => setTelegramForm({...telegramForm, section: e.target.value})}
                >
                  <option value="ALL">ALL Sections</option>
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                  <option value="C">Section C</option>
                </select>
              </div>
            </div>

            <div className="input-group">
              <label>Message Content</label>
              <textarea 
                className="input-field" 
                rows={4}
                style={{ resize: 'none' }}
                placeholder="Type your notification message here..."
                value={telegramForm.message}
                onChange={e => setTelegramForm({...telegramForm, message: e.target.value})}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={tgLoading}>
              <Send size={14} /> {tgLoading ? 'Sending Broadcast...' : 'Broadcast to Telegram'}
            </button>
          </form>
        </div>

      </div>

    </div>
  );
}
