import React, { useState, useEffect } from 'react';
import { Book, Folder, FileText, Download, Plus, Trash, X, Upload, Check, RefreshCw, Pencil } from 'lucide-react';

import { API_BASE, apiRequest } from '../api/client';

export default function PortalMaterials({ user, token, timetable, onRefreshData }) {
  const [materials, setMaterials] = useState([]);
  const [folders, setFolders] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState(null); // String subject folder name or null (view all folders)
  
  // Folder actions
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [folderToRename, setFolderToRename] = useState(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');

  // Material actions
  const [isEditMaterialModalOpen, setIsEditMaterialModalOpen] = useState(false);
  const [materialToEdit, setMaterialToEdit] = useState(null);
  const [editMaterialForm, setEditMaterialForm] = useState({ title: '', due_date: '' });

  // Form State
  const [uploadForm, setUploadForm] = useState({
    subject: '',
    title: '',
    file: null,
    due_date: ''
  });
  
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (token) {
      fetchMaterials();
      fetchFolders();
    }
  }, [token]);

  const fetchFolders = async () => {
    try {
      const res = await fetch(`${API_BASE}/materials/folders`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const names = data.map(f => f.name);
        setFolders(names);
        if (names.length > 0) {
          setUploadForm(prev => ({
            ...prev,
            subject: names[0]
          }));
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchMaterials = async () => {
    try {
      const res = await fetch(`${API_BASE}/materials`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMaterials(data);
      }
    } catch (e) {
      console.error("Error fetching study materials:", e);
    }
  };

  const handleFileChange = (e) => {
    setUploadForm({
      ...uploadForm,
      file: e.target.files[0]
    });
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    
    if (!uploadForm.file) {
      setErrorMsg('Please select a PDF document file to upload');
      return;
    }

    if (uploadForm.file.type !== 'application/pdf') {
      setErrorMsg('Only PDF documents are allowed!');
      return;
    }

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', uploadForm.file);
    formData.append('subject', uploadForm.subject);
    formData.append('title', uploadForm.title);
    if (uploadForm.due_date) {
      formData.append('due_date', uploadForm.due_date);
    }
    
    // Admin scope default settings
    if (user.role === 'admin') {
      formData.append('branch', user.branch || 'CSE');
      formData.append('year', user.year || '3rd');
      formData.append('section', user.section || 'A');
    }

    try {
      const res = await fetch(`${API_BASE}/materials`, {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`
          // Note: DO NOT set 'Content-Type' header here, 
          // browser automatically sets multipart/form-data boundary!
        },
        body: formData
      });
      
      const data = await res.json();

      if (res.ok) {
        setSuccessMsg('PDF uploaded successfully!');
        setUploadForm({ subject: folders[0] || '', title: '', file: null, due_date: '' });
        fetchMaterials();
        fetchFolders();
        onRefreshData();
        setTimeout(() => {
          setIsModalOpen(false);
          setSuccessMsg('');
        }, 1200);
      } else {
        setErrorMsg(data.error || 'Failed to upload document');
      }
    } catch (err) {
      setErrorMsg('Server connection failed');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteMaterial = async (id) => {
    if (!window.confirm("Are you sure you want to delete this study material PDF?")) return;
    try {
      const res = await fetch(`${API_BASE}/materials/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchMaterials();
        fetchFolders();
        onRefreshData();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete file');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteFolder = async (subject) => {
    if (!window.confirm(`Are you sure you want to delete ALL study materials in the "${subject}" folder?`)) return;
    try {
      const res = await fetch(`${API_BASE}/materials/folder/${encodeURIComponent(subject)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchMaterials();
        fetchFolders();
        onRefreshData();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete folder');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/materials/folders`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ name: newFolderName.trim() })
      });
      if (res.ok) {
        setNewFolderName('');
        setIsFolderModalOpen(false);
        fetchFolders();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to create folder');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRenameFolder = async (e) => {
    e.preventDefault();
    if (!renameFolderInput.trim() || !folderToRename) return;
    try {
      const res = await fetch(`${API_BASE}/materials/folders/${encodeURIComponent(folderToRename)}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ newName: renameFolderInput.trim() })
      });
      if (res.ok) {
        setIsRenameModalOpen(false);
        setFolderToRename(null);
        setRenameFolderInput('');
        fetchMaterials();
        fetchFolders();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to rename folder');
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleEditMaterialSubmit = async (e) => {
    e.preventDefault();
    if (!editMaterialForm.title.trim() || !materialToEdit) return;
    try {
      const res = await fetch(`${API_BASE}/materials/${materialToEdit.id}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ 
          title: editMaterialForm.title.trim(), 
          due_date: editMaterialForm.due_date || null 
        })
      });
      if (res.ok) {
        setIsEditMaterialModalOpen(false);
        setMaterialToEdit(null);
        setEditMaterialForm({ title: '', due_date: '' });
        fetchMaterials();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to edit material');
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Group materials by subject
  const getSubjectCounts = () => {
    const counts = {};
    folders.forEach(sub => {
      counts[sub] = materials.filter(m => m.subject === sub).length;
    });
    return counts;
  };

  const folderCounts = getSubjectCounts();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Selector & Actions Bar */}
      <div className="timetable-filters">
        <div className="filter-group">
          <Book size={16} style={{ color: 'var(--primary-light)' }} />
          <h4 style={{ fontSize: '14px', fontWeight: '700' }}>
            {selectedFolder ? `Folder: ${selectedFolder}` : 'Study Materials Library'}
          </h4>
          {selectedFolder && (
            <button 
              className="preset-btn" 
              style={{ marginLeft: '12px' }}
              onClick={() => setSelectedFolder(null)}
            >
              ← Back to Folders
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button className="btn btn-secondary" onClick={() => { fetchMaterials(); fetchFolders(); }} style={{ padding: '8px 16px' }}>
            <RefreshCw size={14} /> Refresh Library
          </button>
          {user && (user.role === 'class_leader' || user.role === 'admin') && (
            <>
              <button className="btn btn-secondary" onClick={() => setIsFolderModalOpen(true)} style={{ padding: '8px 16px' }}>
                <Plus size={16} /> Create Folder
              </button>
              <button className="btn btn-primary" onClick={() => setIsModalOpen(true)} style={{ padding: '8px 16px' }}>
                <Upload size={16} /> Upload PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* A. SUBJECT FOLDERS VIEW (No specific folder selected) */}
      {!selectedFolder && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: '20px'
        }}>
          {folders.map(subject => {
            const count = folderCounts[subject] || 0;
            return (
              <div 
                key={subject}
                className="portal-card"
                style={{
                  padding: '20px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  background: 'var(--bg-surface)'
                }}
                onClick={() => setSelectedFolder(subject)}
              >
                <div style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  backgroundColor: count > 0 ? 'rgba(6, 182, 212, 0.1)' : 'rgba(255, 255, 255, 0.02)',
                  color: count > 0 ? 'var(--secondary)' : 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Folder size={24} style={{ fill: count > 0 ? 'currentColor' : 'none' }} />
                </div>
                
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '700', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-primary)' }}>
                    {subject}
                  </h4>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {count} PDF file{count !== 1 ? 's' : ''} available
                  </p>
                </div>

                {user && (user.role === 'admin' || user.role === 'class_leader') && (
                  <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto' }}>
                    <button
                      className="icon-btn edit-folder-btn"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent-cyan)',
                        cursor: 'pointer',
                        padding: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(6, 182, 212, 0.05)',
                        flexShrink: 0
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFolderToRename(subject);
                        setRenameFolderInput(subject);
                        setIsRenameModalOpen(true);
                      }}
                      title="Rename folder"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      className="icon-btn delete-folder-btn"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent-rose)',
                        cursor: 'pointer',
                        padding: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(244, 63, 94, 0.05)',
                        flexShrink: 0
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFolder(subject);
                      }}
                      title="Delete all materials in this folder"
                    >
                      <Trash size={14} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* B. LIST OF FILES INSIDE SELECTED FOLDER */}
      {selectedFolder && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '800px' }}>
          <button 
            className="btn btn-secondary"
            style={{ width: 'fit-content', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', marginBottom: '4px' }}
            onClick={() => setSelectedFolder(null)}
          >
            ← Back to Subject Folders
          </button>
          {materials.filter(m => m.subject === selectedFolder).length === 0 ? (
            <div className="portal-card" style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
              <FileText size={48} style={{ marginBottom: '12px', opacity: 0.3, margin: '0 auto 12px auto' }} />
              <p>No study materials or PDF notes uploaded yet for this subject.</p>
              {user && (user.role === 'class_leader' || user.role === 'admin') && (
                <button className="btn btn-primary" style={{ marginTop: '16px' }} onClick={() => setIsModalOpen(true)}>
                  Upload First PDF
                </button>
              )}
            </div>
          ) : (
            materials.filter(m => m.subject === selectedFolder).map(material => (
              <div 
                key={material.id}
                className="portal-card"
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  background: 'var(--bg-surface)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
                  <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(244, 63, 94, 0.1)',
                    color: 'var(--accent-rose)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <FileText size={20} />
                  </div>
                  
                  <div style={{ minWidth: 0 }}>
                    <h4 style={{ fontSize: '14px', fontWeight: '700', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {material.title}
                    </h4>
                    <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>File: {material.file_name}</span>
                      <span>•</span>
                      <span>By: {material.uploaded_by}</span>
                      <span>•</span>
                      <span>{new Date(material.uploaded_at).toLocaleDateString()}</span>
                      {material.due_date && (
                        <>
                          <span>•</span>
                          <span style={{ color: 'var(--accent-rose)', fontWeight: 'bold' }}>Submission Due: {material.due_date}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <a 
                    href={material.file_path}
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="btn btn-secondary"
                    style={{ padding: '6px 12px', fontSize: '12px' }}
                  >
                    <Download size={12} /> Open/Download PDF
                  </a>

                  {user && (user.role === 'admin' || (user.role === 'class_leader' && user.branch === material.branch && user.year === material.year && user.section === material.section)) && (
                    <>
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '6px 8px', color: 'var(--accent-cyan)', borderColor: 'rgba(6, 182, 212, 0.2)' }}
                        onClick={() => {
                          setMaterialToEdit(material);
                          setEditMaterialForm({ title: material.title, due_date: material.due_date || '' });
                          setIsEditMaterialModalOpen(true);
                        }}
                        title="Edit material details"
                      >
                        <Pencil size={12} />
                      </button>
                      <button 
                        className="btn btn-secondary" 
                        style={{ padding: '6px 8px', color: 'var(--accent-rose)', borderColor: 'rgba(244, 63, 94, 0.2)' }}
                        onClick={() => handleDeleteMaterial(material.id)}
                        title="Delete material"
                      >
                        <Trash size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Upload Material Modal */}
      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Upload size={18} /> Upload study material PDF
              </h3>
              <button className="icon-btn" onClick={() => setIsModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleUploadSubmit}>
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

                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '16px', background: 'rgba(99, 102, 241, 0.05)', padding: '8px 12px', borderRadius: '6px' }}>
                  Target section scope: <strong>{user.branch} - Year {user.year} - Sec {user.section}</strong>
                </div>

                <div className="input-group">
                  <label>Subject Folder</label>
                  <select 
                    className="input-field"
                    value={uploadForm.subject}
                    onChange={e => setUploadForm({ ...uploadForm, subject: e.target.value })}
                  >
                    {folders.map(sub => <option key={sub}>{sub}</option>)}
                  </select>
                </div>

                <div className="input-group">
                  <label>Material Title</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="e.g. Unit 1 Introduction Notes"
                    value={uploadForm.title}
                    onChange={e => setUploadForm({ ...uploadForm, title: e.target.value })}
                    required
                  />
                </div>

                <div className="input-group">
                  <label>Upload Document (PDF only)</label>
                  <input 
                    type="file" 
                    accept=".pdf"
                    className="input-field" 
                    onChange={handleFileChange}
                    style={{ padding: '8px 12px' }}
                    required
                  />
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                    Max file size allowed: 10 MB. Only PDF format supported.
                  </span>
                </div>

                <div className="input-group">
                  <label>Submission Due Date (Optional)</label>
                  <input 
                    type="date" 
                    className="input-field" 
                    value={uploadForm.due_date}
                    onChange={e => setUploadForm({ ...uploadForm, due_date: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)} disabled={isUploading}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={isUploading}>
                  {isUploading ? (
                    <>Uploading...</>
                  ) : (
                    <><Check size={14} /> Upload PDF Document</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Folder Modal */}
      {isFolderModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsFolderModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Folder size={18} /> Create New Folder
              </h3>
              <button className="icon-btn" onClick={() => setIsFolderModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleCreateFolder}>
              <div className="modal-body">
                <div className="input-group">
                  <label>Folder / Subject Name</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="e.g. Advanced Calculus"
                    value={newFolderName}
                    onChange={e => setNewFolderName(e.target.value)}
                    required
                  />
                </div>
              </div>
              
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsFolderModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={14} /> Create Folder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Folder Modal */}
      {isRenameModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsRenameModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Pencil size={18} /> Rename Folder
              </h3>
              <button className="icon-btn" onClick={() => setIsRenameModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleRenameFolder}>
              <div className="modal-body">
                <div className="input-group">
                  <label>New Name for "{folderToRename}"</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    value={renameFolderInput}
                    onChange={e => setRenameFolderInput(e.target.value)}
                    required
                  />
                </div>
              </div>
              
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsRenameModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={14} /> Save Rename
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Material Modal */}
      {isEditMaterialModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsEditMaterialModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Pencil size={18} /> Edit Study Material Details
              </h3>
              <button className="icon-btn" onClick={() => setIsEditMaterialModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleEditMaterialSubmit}>
              <div className="modal-body">
                <div className="input-group">
                  <label>Material Title</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    value={editMaterialForm.title}
                    onChange={e => setEditMaterialForm({ ...editMaterialForm, title: e.target.value })}
                    required
                  />
                </div>
                <div className="input-group">
                  <label>Submission Due Date (Optional)</label>
                  <input 
                    type="date" 
                    className="input-field" 
                    value={editMaterialForm.due_date}
                    onChange={e => setEditMaterialForm({ ...editMaterialForm, due_date: e.target.value })}
                  />
                </div>
              </div>
              
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsEditMaterialModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  <Check size={14} /> Update Details
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
