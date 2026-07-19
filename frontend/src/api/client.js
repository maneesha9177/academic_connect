const API_BASE = import.meta.env.VITE_API_URL || '/api';
const DEV_URL = import.meta.env.VITE_DEV_URL || 'http://localhost:5173';

export { API_BASE };

export async function apiRequest(path, options = {}) {
  const { token, body, headers = {}, ...rest } = options;

  const config = {
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
  };

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (body !== undefined) {
    config.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, config);
  } catch {
    throw new Error(
      'Server not reachable. Open two terminals and run:\n' +
      '  Terminal 1: cd backend && npm start\n' +
      '  Terminal 2: cd frontend && npm run dev\n' +
      `Then open ${DEV_URL}`
    );
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed (${response.status})`);
  }

  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }

  return data;
}

export async function checkServerHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, { method: 'GET' });
    if (!res.ok) return { online: false };
    return await res.json();
  } catch {
    return { online: false };
  }
}

export function saveSession(user, token) {
  localStorage.setItem('timetable_student', JSON.stringify(user));
  localStorage.setItem('timetable_token', token);
}

export function clearSession() {
  localStorage.removeItem('timetable_student');
  localStorage.removeItem('timetable_token');
}

export function loadStoredSession() {
  const savedUser = localStorage.getItem('timetable_student');
  const savedToken = localStorage.getItem('timetable_token');
  if (!savedUser || !savedToken) return null;
  try {
    return { user: JSON.parse(savedUser), token: savedToken };
  } catch {
    clearSession();
    return null;
  }
}

export async function registerStudent(payload) {
  return apiRequest('/auth/register', { method: 'POST', body: payload });
}

export async function loginUser(payload) {
  return apiRequest('/auth/login', { method: 'POST', body: payload });
}

export async function fetchProfile(token) {
  return apiRequest('/users/profile', { token });
}

export async function updateProfile(token, payload) {
  return apiRequest('/users/profile', { method: 'PUT', token, body: payload });
}

export async function fetchLeaderRequestStatus(token) {
  return apiRequest('/leader/request/me', { token });
}

export function getTodayInfo() {
  const now = new Date();
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return {
    day: days[now.getDay()],
    time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  };
}

export function resolveDay(clock) {
  if (clock && clock.enabled) return clock.day;
  return getTodayInfo().day;
}
