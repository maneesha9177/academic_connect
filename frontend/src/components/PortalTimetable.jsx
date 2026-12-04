import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash, Edit, BookOpen, Clock, User, Filter, X, Check, Search } from 'lucide-react';

import { API_BASE, apiRequest } from '../api/client';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function PortalTimetable({ user, token, clock, onRefreshData, refreshTrigger }) {
  const isAdmin = user && user.role === 'admin';
  const [filterBranch, setFilterBranch] = useState(user ? user.branch : 'AI&DS');
  const [filterYear, setFilterYear] = useState(isAdmin ? 'ALL' : (user ? user.year : '1st'));
  const [filterSection, setFilterSection] = useState(isAdmin ? 'ALL' : (user ? user.section : 'A'));
  const [timetable, setTimetable] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Real-time local clock sync for ongoing highlight evaluation
  const [localTime, setLocalTime] = useState({ day: clock.day, time: clock.time });

  useEffect(() => {
    if (!clock.enabled) {
      const updateLocalClock = () => {
        const now = new Date();
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const day = days[now.getDay()];
        const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        setLocalTime({ day, time });
      };
      updateLocalClock();
      const interval = setInterval(updateLocalClock, 1000);
      return () => clearInterval(interval);
    } else {
      setLocalTime({ day: clock.day, time: clock.time });
    }
  }, [clock]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState(null); 
  
  const [classForm, setClassForm] = useState({
    branch: 'AI&DS', year: '3rd', section: 'A',
    day: 'Monday', subject: '', start_time: '09:00', end_time: '10:00', faculty: ''
  });
  
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [timetableImage, setTimetableImage] = useState(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isImageViewerOpen, setIsImageViewerOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (user && user.role !== 'admin') {
      setFilterBranch(user.branch);
      setFilterYear(user.year);
      setFilterSection(user.section);
    }
  }, [user]);

  useEffect(() => {
    console.log('Number of cards rendered in UI:', timetable.length);
  }, [timetable]);

  const fetchTimetable = useCallback(async () => {
    console.log(`[Timetable] Fetching: branch=${filterBranch}, year=${filterYear}, section=${filterSection}`);
    try {
      const scopeQuery = new URLSearchParams({
        branch: filterBranch,
        year: filterYear,
        section: filterSection,
        t: String(Date.now())
      });
      const res = await fetch(`${API_BASE}/timetable?${scopeQuery}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        console.log(`[Timetable] Fetched ${data.length} rows from backend`);
        setTimetable(data);
      }
      
      const imgRes = await fetch(`${API_BASE}/timetable/image?${scopeQuery}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (imgRes.ok) {
        const imgData = await imgRes.json();
        setTimetableImage(imgData);
      } else {
        setTimetableImage(null);
      }
    } catch (e) {
      console.error('[Timetable] Fetch error:', e);
    }
  }, [filterBranch, filterYear, filterSection, token]);

  useEffect(() => {
    fetchTimetable();
  }, [fetchTimetable, refreshTrigger]);

  const handleImageUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setErrorMsg('Please select an image file to upload.');
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    setUploading(true);

    const formData = new FormData();
    formData.append('file', uploadFile);
    formData.append('branch', filterBranch);
    formData.append('year', filterYear);
    formData.append('section', filterSection);

    console.log(`[Upload] Sending timetable upload: branch=${filterBranch}, year=${filterYear}, section=${filterSection}`);

    try {
      const headers = {
        'Authorization': `Bearer ${token}`
      };

      const res = await fetch(`${API_BASE}/timetable/upload`, {
        method: 'POST',
        headers,
        body: formData
      });

      const data = await res.json();
      console.log('API response:', data);
      console.log(`[Upload] Response status=${res.status}`, data);
      if (res.ok) {
        console.log(`[Upload] SUCCESS — ${data.count} slots saved to DB for ${filterBranch} / ${filterYear} / Section ${filterSection}`);
        setSuccessMsg(`Timetable successfully parsed! Created ${data.count} slots.`);
        setUploadFile(null);
        await fetchTimetable();
        onRefreshData();
        setTimeout(() => {
          setIsUploadModalOpen(false);
          setSuccessMsg('');
        }, 2000);
      } else {
        console.error('[Upload] FAILED:', data.error);
        setErrorMsg(data.error || 'Failed to analyze timetable image');
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Server connection failed');
    } finally {
      setUploading(false);
    }
  };

  const openAddModal = () => {
    setEditingClass(null);
    setClassForm({
      branch: filterBranch, year: filterYear, section: filterSection,
      day: 'Monday', subject: '', start_time: '09:00', end_time: '10:00', faculty: ''
    });
    setErrorMsg('');
    setSuccessMsg('');
    setIsModalOpen(true);
  };

  const openEditModal = (c) => {
    setEditingClass(c);
    setClassForm({
      branch: c.branch, year: c.year, section: c.section,
      day: c.day, subject: c.subject, start_time: c.start_time, end_time: c.end_time, faculty: c.faculty
    });
    setErrorMsg('');
    setSuccessMsg('');
    setIsModalOpen(true);
  };

  const handleDeleteClass = async (id) => {
    if (!window.confirm("Are you sure you want to remove this class from the schedule?")) return;
    try {
      const res = await fetch(`${API_BASE}/timetable/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchTimetable();
        onRefreshData();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete lecture');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const url = editingClass 
      ? `${API_BASE}/timetable/${editingClass.id}`
      : `${API_BASE}/timetable`;
    const method = editingClass ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...classForm,
          branch: filterBranch,
          year: filterYear,
          section: filterSection
        })
      });
      
      const data = await res.json();

      if (res.ok) {
        setSuccessMsg(editingClass ? 'Lecture updated successfully!' : 'Lecture added successfully!');
        fetchTimetable();
        onRefreshData();
        setTimeout(() => {
          setIsModalOpen(false);
          setSuccessMsg('');
        }, 1200);
      } else {
        setErrorMsg(data.error || 'Failed to submit lecture details');
      }
    } catch (err) {
      setErrorMsg('Server connection failed');
    }
  };

  const getClassesForDay = (dayName) => {
    return timetable
      .filter(c => c.day === dayName)
      .filter(c => {
        if (!searchTerm.trim()) return true;
        const term = searchTerm.toLowerCase();
        return (c.subject || '').toLowerCase().includes(term) || (c.faculty || '').toLowerCase().includes(term);
      })
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  };

  const isClassOngoing = (c) => {
    if (localTime.day !== c.day) return false;
    const [startH, startM] = c.start_time.split(':').map(Number);
    const [endH, endM] = c.end_time.split(':').map(Number);
    const [sh, sm] = localTime.time.split(':').map(Number);
    
    const classStart = startH * 60 + startM;
    const classEnd = endH * 60 + endM;
    const currMin = sh * 60 + sm;

    return currMin >= classStart && currMin < classEnd;
  };

  const getClassProgress = (c) => {
    const [startH, startM] = c.start_time.split(':').map(Number);
    const [endH, endM] = c.end_time.split(':').map(Number);
    const [sh, sm] = localTime.time.split(':').map(Number);
    
    const start = startH * 60 + startM;
    const end = endH * 60 + endM;
    const current = sh * 60 + sm;

    if (current <= start) return 0;
    if (current >= end) return 100;
    return Math.round(((current - start) / (end - start)) * 100);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Timetable Filter Bar */}
      <div className="timetable-filters">
        <div className="filter-group">
          <Filter size={16} style={{ color: 'var(--primary-light)' }} />
          <h4 style={{ fontSize: '14px', fontWeight: '700' }}>Schedule Selector</h4>
        </div>
        
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <div className="filter-group">
            <label>Branch</label>
            <select 
              className="input-field" 
              style={{ width: '90px', padding: '6px 12px' }}
              value={filterBranch}
              onChange={e => setFilterBranch(e.target.value)}
              disabled={user && user.role !== 'admin'}
            >
              <option>AI&DS</option>
              <option>CSE</option>
              <option>ECE</option>
              <option>IT</option>
              <option>ME</option>
            </select>
          </div>

          <div className="filter-group">
            <label>Year</label>
            <select 
              className="input-field" 
              style={{ width: '80px', padding: '6px 12px' }}
              value={filterYear}
              onChange={e => setFilterYear(e.target.value)}
              disabled={user && user.role !== 'admin'}
            >
              {user && user.role === 'admin' && <option value="ALL">ALL</option>}
              <option value="1st">1st</option>
              <option value="2nd">2nd</option>
              <option value="3rd">3rd</option>
              <option value="4th">4th</option>
            </select>
          </div>

          <div className="filter-group">
            <label>Section</label>
            <select 
              className="input-field" 
              style={{ width: '70px', padding: '6px 12px' }}
              value={filterSection}
              onChange={e => setFilterSection(e.target.value)}
              disabled={user && user.role !== 'admin'}
            >
              {user && user.role === 'admin' && <option value="ALL">ALL</option>}
              <option>A</option>
              <option>B</option>
              <option>C</option>
            </select>
          </div>
          
          <div className="filter-group" style={{ position: 'relative', width: '220px' }}>
            <label>Search Schedule</label>
            <div style={{ position: 'relative' }}>
              <input 
                type="text" 
                className="input-field" 
                placeholder="Search subject or faculty..." 
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                style={{ paddingLeft: '32px', width: '100%', paddingHeight: '32px' }}
              />
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          {timetableImage && (
            <button className="btn btn-secondary" onClick={() => setIsImageViewerOpen(true)} style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <BookOpen size={14} /> View Timetable Image
            </button>
          )}

          {user && (user.role === 'admin' || user.role === 'class_leader') && (
            <button className="btn btn-secondary" onClick={() => {
              setErrorMsg('');
              setSuccessMsg('');
              setIsUploadModalOpen(true);
            }} style={{ padding: '8px 16px', background: 'linear-gradient(135deg, #4f46e5, #06b6d4)', color: 'white', border: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Plus size={14} /> Upload Timetable Image
            </button>
          )}

          {user && user.role === 'admin' && (
            <button className="btn btn-primary" onClick={openAddModal} style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Plus size={14} /> Add Lecture
            </button>
          )}
        </div>
      </div>

      {/* Grid Board of Days or Empty State */}
      {timetable.length === 0 ? (
        <div className="portal-card" style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 40px',
          textAlign: 'center',
          background: 'rgba(255, 255, 255, 0.4)',
          backdropFilter: 'blur(10px)',
          border: '1px dashed var(--border-color)',
          borderRadius: '16px',
          minHeight: '350px'
        }}>
          <div style={{
            width: '64px', height: '64px',
            background: 'rgba(88, 80, 236, 0.1)',
            borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyValue: 'center',
            justifyContent: 'center',
            color: 'var(--primary)',
            marginBottom: '20px'
          }}>
            <BookOpen size={32} />
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '8px' }}>
            Timetable Not Updated Yet
          </h3>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '440px', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
            No schedule has been uploaded or configured for <strong>{filterBranch} - Year {filterYear} - Section {filterSection}</strong> yet.
          </p>
          {user && (user.role === 'admin' || user.role === 'class_leader') ? (
            <div style={{ display: 'flex', gap: '12px' }}>
              <button className="btn btn-primary" onClick={() => {
                setErrorMsg('');
                setSuccessMsg('');
                setIsUploadModalOpen(true);
              }} style={{ background: 'linear-gradient(135deg, #4f46e5, #06b6d4)', border: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Plus size={14} /> Upload Timetable Image
              </button>
              {user.role === 'admin' && (
                <button className="btn btn-secondary" onClick={openAddModal}>
                  Add Lecture Manually
                </button>
              )}
            </div>
          ) : (
            <span className="badge badge-muted" style={{ padding: '6px 12px', fontSize: '12px' }}>
              Please check back later or contact your Class Representative.
            </span>
          )}
        </div>
      ) : (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '20px',
          alignItems: 'stretch'
        }}>
          {DAYS.map(day => {
            const classes = getClassesForDay(day);
            const isToday = localTime.day === day;

            return (
              <div 
                key={day} 
                className="portal-card" 
                style={{
                  padding: '18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  background: isToday ? 'rgba(88, 80, 236, 0.03)' : 'var(--bg-surface)',
                  borderColor: isToday ? 'rgba(88, 80, 236, 0.3)' : 'var(--border-color)',
                  minHeight: '480px'
                }}
              >
                {/* Day Header */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderBottom: '1px solid var(--border-color)',
                  paddingBottom: '8px'
                }}>
                  <h3 style={{ fontSize: '16px', fontWeight: '800', color: isToday ? 'var(--primary)' : 'var(--text-primary)' }}>
                    {day}
                  </h3>
                  {isToday && (
                    <span style={{ fontSize: '9px', fontWeight: '800', background: 'var(--primary)', color: 'white', padding: '2px 6px', borderRadius: '10px' }}>
                      TODAY
                    </span>
                  )}
                </div>

                {/* Day's lectures list */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                  {classes.length === 0 ? (
                    <div style={{ 
                      display: 'flex', 
                      flexDirection: 'column', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      flex: 1, 
                      color: 'var(--text-muted)', 
                      fontSize: '12px',
                      textAlign: 'center',
                      padding: '20px 0'
                    }}>
                      <BookOpen size={24} style={{ marginBottom: '8px', opacity: 0.3 }} />
                      No classes
                    </div>
                  ) : (
                    classes.map(c => {
                      const active = isClassOngoing(c);
                      const progress = active ? getClassProgress(c) : 0;
                      return (
                        <div 
                          key={c.id} 
                          className={`grid-class-card ${active ? 'ongoing' : ''}`}
                          style={{
                            borderLeftColor: active ? 'var(--accent-emerald)' : 'var(--primary)'
                          }}
                        >
                          <div style={{ paddingRight: '36px' }}>
                            <div className="grid-class-subject">{c.subject}</div>
                            <div className="grid-class-faculty">
                              <User size={11} /> {c.faculty}
                            </div>
                          </div>

                          <div className="grid-class-details" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: active ? 'var(--accent-emerald)' : 'var(--text-muted)' }}>
                              <Clock size={11} /> {c.start_time} - {c.end_time}
                            </span>
                            
                            {active && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '2px' }}>
                                <div style={{ width: '100%', height: '3px', backgroundColor: 'rgba(34, 197, 94, 0.15)', borderRadius: '1.5px', overflow: 'hidden' }}>
                                  <div style={{ width: `${progress}%`, height: '100%', backgroundColor: 'var(--accent-emerald)', transition: 'width 0.5s' }} />
                                </div>
                                <span style={{ fontSize: '8px', color: 'var(--accent-emerald)', fontWeight: 'bold', alignSelf: 'flex-end' }}>
                                  {progress}% COMPLETED
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Admin Modify Actions */}
                          {user && user.role === 'admin' && (
                            <div style={{ position: 'absolute', top: '8px', right: '8px', display: 'flex', gap: '4px' }}>
                              <button 
                                className="class-delete-btn" 
                                style={{ position: 'relative', top: 'auto', right: 'auto', opacity: 1, backgroundColor: 'rgba(255, 255, 255, 0.04)', color: 'var(--primary-light)', border: '1px solid var(--border-color)' }}
                                onClick={() => openEditModal(c)}
                                title="Edit lecture"
                              >
                                <Edit size={11} />
                              </button>
                              <button 
                                className="class-delete-btn" 
                                style={{ position: 'relative', top: 'auto', right: 'auto', opacity: 1 }}
                                onClick={() => handleDeleteClass(c.id)}
                                title="Delete lecture"
                              >
                                <Trash size={11} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Lecture Modal */}
      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {editingClass ? <Edit size={18} /> : <Plus size={18} />} 
                {editingClass ? 'Modify Lecture Slot' : 'Create Lecture Slot'}
              </h3>
              <button className="icon-btn" onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleFormSubmit}>
              <div className="modal-body">
                {errorMsg && (
                  <div style={{ padding: '8px 12px', backgroundColor: 'rgba(244, 63, 94, 0.15)', border: '1px solid rgba(244, 63, 94, 0.3)', borderRadius: '6px', color: '#F87171', fontSize: '12px', marginBottom: '14px' }}>
                    {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div style={{ padding: '8px 12px', backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '6px', color: '#34D399', fontSize: '12px', marginBottom: '14px' }}>
                    {successMsg}
                  </div>
                )}

                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '16px', background: 'rgba(88, 80, 236, 0.05)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(88, 80, 236, 0.15)' }}>
                  Target section: <strong>{filterBranch} - Year {filterYear} - Section {filterSection}</strong>
                </div>

                <div className="input-group">
                  <label>Day of Week</label>
                  <select 
                    className="input-field" 
                    value={classForm.day} 
                    onChange={e => setClassForm({...classForm, day: e.target.value})}
                  >
                    {DAYS.map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>

                <div className="input-group">
                  <label>Subject Name</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="e.g. Data Structures"
                    value={classForm.subject}
                    onChange={e => setClassForm({...classForm, subject: e.target.value})}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="input-group">
                    <label>Start Time</label>
                    <input 
                      type="time" 
                      className="input-field" 
                      value={classForm.start_time}
                      onChange={e => setClassForm({...classForm, start_time: e.target.value})}
                      required
                    />
                  </div>
                  <div className="input-group">
                    <label>End Time</label>
                    <input 
                      type="time" 
                      className="input-field" 
                      value={classForm.end_time}
                      onChange={e => setClassForm({...classForm, end_time: e.target.value})}
                      required
                    />
                  </div>
                </div>

                <div className="input-group">
                  <label>Faculty In-Charge</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="e.g. Mrs. Sharma"
                    value={classForm.faculty}
                    onChange={e => setClassForm({...classForm, faculty: e.target.value})}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={14} /> Save Lecture
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Timetable Image Modal */}
      {isUploadModalOpen && (
        <div className="modal-backdrop" onClick={() => !uploading && setIsUploadModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Plus size={18} /> Upload Timetable Image
              </h3>
              <button className="icon-btn" onClick={() => !uploading && setIsUploadModalOpen(false)} disabled={uploading}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleImageUpload}>
              <div className="modal-body">
                {errorMsg && (
                  <div style={{ padding: '8px 12px', backgroundColor: 'rgba(244, 63, 94, 0.15)', border: '1px solid rgba(244, 63, 94, 0.3)', borderRadius: '6px', color: '#F87171', fontSize: '12px', marginBottom: '14px' }}>
                    {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div style={{ padding: '8px 12px', backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '6px', color: '#34D399', fontSize: '12px', marginBottom: '14px' }}>
                    {successMsg}
                  </div>
                )}

                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '16px', background: 'rgba(88, 80, 236, 0.05)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(88, 80, 236, 0.15)' }}>
                  Target section: <strong>{filterBranch} - Year {filterYear} - Section {filterSection}</strong>
                  <br />
                  <span style={{ color: 'var(--accent-rose)', fontWeight: 'bold' }}>⚠️ Note: Uploading will replace all current schedule slots for this section!</span>
                </div>

                <div className="input-group">
                  <label>Timetable Image (PNG, JPG, WebP)</label>
                  <input 
                    type="file" 
                    className="input-field" 
                    accept="image/*"
                    onChange={e => setUploadFile(e.target.files[0])}
                    required
                    disabled={uploading}
                  />
                </div>


                {uploading && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '20px 0', marginTop: '10px' }}>
                    <div style={{
                      width: '28px', height: '28px',
                      border: '3px solid #bae6fd',
                      borderTopColor: '#0284c7',
                      borderRadius: '50%',
                      animation: 'spin 0.8s linear infinite'
                    }} />
                    <span style={{ fontSize: '13px', color: 'var(--primary)', fontWeight: 'bold' }}>
                      AI is parsing the timetable image...
                    </span>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsUploadModalOpen(false)} disabled={uploading}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={uploading || !uploadFile} style={{ background: 'linear-gradient(135deg, #4f46e5, #06b6d4)', border: 'none' }}>
                  {uploading ? 'Analyzing...' : 'Parse & Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Timetable Image Modal */}
      {isImageViewerOpen && timetableImage && (
        <div className="modal-backdrop" onClick={() => setIsImageViewerOpen(false)}>
          <div className="modal-card" style={{ maxWidth: '80vw', width: 'auto' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: '16px' }}>Original Timetable Reference</h3>
                <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Uploaded by {timetableImage.uploaded_by} on {new Date(timetableImage.uploaded_at).toLocaleString()}
                </p>
              </div>
              <button className="icon-btn" onClick={() => setIsImageViewerOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', justifyContent: 'center', background: '#f8fafc', padding: '16px', overflow: 'auto', maxHeight: '70vh' }}>
              <img 
                src={`${API_BASE.replace('/api', '')}${timetableImage.image_path}`} 
                alt="Uploaded Timetable" 
                style={{ maxWidth: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: '4px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} 
              />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setIsImageViewerOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
