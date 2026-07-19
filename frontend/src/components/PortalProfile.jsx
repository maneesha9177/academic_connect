import React, { useState } from 'react';
import { User, Mail, GraduationCap, Shield, Hash, Edit2, Check, X } from 'lucide-react';
import { updateProfile } from '../api/client';

export default function PortalProfile({ user, token, requestStatus, onRequestLeader, onUpdateProfile }) {
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({
    name: user.name,
    branch: user.branch || 'AI&DS',
    year: user.year || '3rd',
    section: user.section || 'A'
  });
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const roleLabel =
    user.role === 'admin'
      ? 'Administrator'
      : user.role === 'class_leader'
        ? 'Class Representative'
        : 'Student';

  const fields = [
    { icon: User, label: 'Full Name', value: user.name, key: 'name' },
    { icon: Mail, label: 'College Email', value: user.email, key: 'email', disabled: true },
    { icon: Hash, label: 'Roll Number', value: user.roll_number || 'N/A', key: 'roll_number', disabled: true },
    { icon: GraduationCap, label: 'Branch', value: user.branch, key: 'branch' },
    { icon: Hash, label: 'Year & Section', value: `Year ${user.year} • Section ${user.section}`, key: 'year_sec' },
    { icon: Shield, label: 'Account Role', value: roleLabel, disabled: true },
  ];

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSaving(true);
    try {
      const res = await updateProfile(token, form);
      setSuccessMsg('Profile updated successfully!');
      onUpdateProfile(res.user);
      setTimeout(() => {
        setIsEditing(false);
        setSuccessMsg('');
      }, 1000);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update profile info');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm({
      name: user.name,
      branch: user.branch || 'AI&DS',
      year: user.year || '3rd',
      section: user.section || 'A'
    });
    setErrorMsg('');
    setSuccessMsg('');
    setIsEditing(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '720px' }}>
      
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

      <div className="portal-card" style={{ padding: '28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '28px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <div
              style={{
                width: '72px',
                height: '72px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px',
                fontWeight: '800',
                color: 'white',
                flexShrink: 0,
              }}
            >
              {user.name?.charAt(0)?.toUpperCase() || 'S'}
            </div>
            <div>
              <h3 style={{ fontSize: '22px', fontWeight: '800', marginBottom: '4px' }}>{user.name}</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>{user.email}</p>
              <span className={`badge badge-${user.role}`} style={{ marginTop: '8px', display: 'inline-block' }}>
                {roleLabel}
              </span>
            </div>
          </div>

          {!isEditing && (
            <button 
              className="btn btn-secondary" 
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px' }}
              onClick={() => setIsEditing(true)}
            >
              <Edit2 size={14} /> Edit Profile
            </button>
          )}
        </div>

        {!isEditing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {fields.map(({ icon: Icon, label, value }) => (
              <div
                key={label}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '14px 16px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div className="stat-icon primary" style={{ width: '40px', height: '40px', flexShrink: 0 }}>
                  <Icon size={18} />
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: '700' }}>
                    {label}
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-primary)', marginTop: '2px' }}>{value}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="input-group">
              <label>Full Name</label>
              <input 
                type="text" 
                className="input-field" 
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                required
                disabled={saving}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="input-group">
                <label>Branch</label>
                <select 
                  className="input-field" 
                  value={form.branch}
                  onChange={e => setForm({ ...form, branch: e.target.value })}
                  disabled={saving || user.role !== 'admin'}
                >
                  <option value="AI&DS">AI&DS</option>
                  <option value="CSE">CSE</option>
                  <option value="ECE">ECE</option>
                  <option value="IT">IT</option>
                  <option value="ME">ME</option>
                </select>
                {user.role !== 'admin' && (
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Contact administrator to change registered branch
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="input-group">
                  <label>Year</label>
                  <select 
                    className="input-field" 
                    value={form.year}
                    onChange={e => setForm({ ...form, year: e.target.value })}
                    disabled={saving}
                  >
                    <option value="1st">1st Year</option>
                    <option value="2nd">2nd Year</option>
                    <option value="3rd">3rd Year</option>
                    <option value="4th">4th Year</option>
                  </select>
                </div>
                <div className="input-group">
                  <label>Section</label>
                  <select 
                    className="input-field" 
                    value={form.section}
                    onChange={e => setForm({ ...form, section: e.target.value })}
                    disabled={saving}
                  >
                    <option value="A">Section A</option>
                    <option value="B">Section B</option>
                    <option value="C">Section C</option>
                  </select>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', marginTop: '10px' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Check size={14} /> {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleCancel} disabled={saving}>
                <X size={14} /> Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {user.role === 'student' && (
        <div className="portal-card" style={{ padding: '20px', borderLeft: '4px solid var(--primary-light)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h4 style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-primary)' }}>Class Representative access request</h4>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
            As a Class Representative (CR), you will be able to upload official timetable images, trigger live system notifications for your classmates, and publish notices and study resources.
          </p>
          
          {requestStatus ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Request Status:</span>
              <span className={`badge badge-${requestStatus === 'Approved' ? 'success' : requestStatus === 'Pending' ? 'warning' : 'danger'}`} style={{
                backgroundColor: requestStatus === 'Approved' ? 'rgba(16, 185, 129, 0.1)' : requestStatus === 'Pending' ? 'rgba(245, 158, 11, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                color: requestStatus === 'Approved' ? 'var(--accent-emerald)' : requestStatus === 'Pending' ? 'var(--accent-amber)' : 'var(--accent-rose)',
                border: '1px solid currentColor',
                padding: '4px 8px',
                borderRadius: '4px',
                fontSize: '12px',
                fontWeight: 'bold'
              }}>
                {requestStatus}
              </span>
            </div>
          ) : (
            <button className="btn btn-primary" onClick={onRequestLeader} style={{ alignSelf: 'flex-start', marginTop: '6px' }}>
              Submit Representative Request
            </button>
          )}
        </div>
      )}

      <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Your profile is saved securely. Sign out and sign back in anytime — your branch, year, and section
        details will load from your account automatically.
      </p>
    </div>
  );
}
