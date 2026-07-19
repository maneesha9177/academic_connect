import React, { useState } from 'react';
import { LogIn, X, UserPlus } from 'lucide-react';

export default function AuthModal({
  registerMode,
  setRegisterMode,
  loginForm,
  setLoginForm,
  registerForm,
  setRegisterForm,
  authError,
  authLoading,
  onLogin,
  onRegister,
  onClose,
}) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card auth-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>{registerMode ? 'Create Student Account' : 'Sign In'}</h3>
            <p className="auth-modal-subtitle">
              {registerMode
                ? 'Register with your email to access your lectures portal'
                : 'Use your email and password to sign in'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body auth-modal-body">
          {authError && <div className="auth-error-banner">{authError}</div>}

          {!registerMode ? (
            <form onSubmit={onLogin} className="auth-form">
              <div className="input-group">
                <label htmlFor="login-email">Gmail / Email address</label>
                <input
                  id="login-email"
                  type="email"
                  className="input-field"
                  placeholder="your.email@gmail.com"
                  value={loginForm.email}
                  onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  autoComplete="email"
                  required
                />
              </div>
              <div className="input-group">
                <label htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input-field"
                  placeholder="Enter your password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  autoComplete="current-password"
                  required
                />
              </div>
              <label className="auth-checkbox-row">
                <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
                Show password
              </label>
              <button type="submit" className="btn btn-primary auth-submit-btn" disabled={authLoading}>
                <LogIn size={16} />
                {authLoading ? 'Signing in...' : 'Sign In'}
              </button>
              <p className="auth-switch-text">
                New student?{' '}
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => setRegisterMode(true)}
                >
                  Register here
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={onRegister} className="auth-form">
              <div className="input-group">
                <label htmlFor="reg-name">Full name</label>
                <input
                  id="reg-name"
                  type="text"
                  className="input-field"
                  placeholder="Your full name"
                  value={registerForm.name}
                  onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                  autoComplete="name"
                  required
                />
              </div>
              <div className="input-group">
                <label htmlFor="reg-email">Gmail / Email address</label>
                <input
                  id="reg-email"
                  type="email"
                  className="input-field"
                  placeholder="your.email@gmail.com"
                  value={registerForm.email}
                  onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                  autoComplete="email"
                  required
                />
              </div>
              <div className="input-group">
                <label htmlFor="reg-roll">Roll Number</label>
                <input
                  id="reg-roll"
                  type="text"
                  className="input-field"
                  placeholder="e.g. 22A91A05D0"
                  value={registerForm.rollNumber || ''}
                  onChange={(e) => setRegisterForm({ ...registerForm, rollNumber: e.target.value })}
                  pattern="^[A-Za-z0-9_\/-]+$"
                  title="Invalid roll number format. Acceptable characters: A-Z, a-z, 0-9, -, /, _"
                  required
                />
              </div>
              <div className="input-group">
                <label htmlFor="reg-password">Password</label>
                <input
                  id="reg-password"
                  type="password"
                  className="input-field"
                  placeholder="Minimum 6 characters"
                  value={registerForm.password}
                  onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <div className="input-group">
                <label htmlFor="reg-confirm">Confirm password</label>
                <input
                  id="reg-confirm"
                  type="password"
                  className="input-field"
                  placeholder="Re-enter password"
                  value={registerForm.confirmPassword}
                  onChange={(e) => setRegisterForm({ ...registerForm, confirmPassword: e.target.value })}
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <div className="auth-form-grid">
                <div className="input-group">
                  <label htmlFor="reg-branch">Branch</label>
                  <select
                    id="reg-branch"
                    className="input-field"
                    value={registerForm.branch || 'AI&DS'}
                    onChange={(e) => setRegisterForm({ ...registerForm, branch: e.target.value })}
                  >
                    <option value="AI&DS">AI&DS</option>
                    <option value="CSE">CSE</option>
                    <option value="ECE">ECE</option>
                    <option value="IT">IT</option>
                    <option value="ME">ME</option>
                  </select>
                </div>
                <div className="input-group">
                  <label htmlFor="reg-year">Year</label>
                  <select
                    id="reg-year"
                    className="input-field"
                    value={registerForm.year}
                    onChange={(e) => setRegisterForm({ ...registerForm, year: e.target.value })}
                  >
                    <option value="1st">1st Year</option>
                    <option value="2nd">2nd Year</option>
                    <option value="3rd">3rd Year</option>
                    <option value="4th">4th Year</option>
                  </select>
                </div>
              </div>
              <div className="input-group">
                <label htmlFor="reg-section">Section</label>
                <select
                  id="reg-section"
                  className="input-field"
                  value={registerForm.section}
                  onChange={(e) => setRegisterForm({ ...registerForm, section: e.target.value })}
                >
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                  <option value="C">Section C</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary auth-submit-btn" disabled={authLoading}>
                <UserPlus size={16} />
                {authLoading ? 'Creating account...' : 'Create Account'}
              </button>
              <p className="auth-switch-text">
                Already have an account?{' '}
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => setRegisterMode(false)}
                >
                  Sign in instead
                </button>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
