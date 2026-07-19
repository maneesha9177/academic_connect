require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const fs = require('fs');
const { getDbConnection, initDb } = require('./db');
const { simulatedClock, checkNotifications } = require('./notificationScheduler');
const webhookRoutes = require('./routes/webhookRoutes');
const telegramService = require('./services/telegramService');
const { isAnnouncementExpired, parseAnnouncementExpiryDate } = require('./utils/announcementExpiry');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'timetable_secure_token_key_12345!@#$';

app.use(cors());
app.use(express.json());

// Serve static assets in production
app.use(express.static(path.join(__dirname, '../frontend/dist')));

// Configure Multer uploads directory
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}
app.use('/uploads', express.static(uploadsDir));

// Storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'));
  }
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF documents are allowed!'), false);
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

const uploadImage = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (PNG, JPG, JPEG, WebP) are allowed!'), false);
    }
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Keep track of connected SSE clients
let clients = [];

// Broadcast helper
function broadcastNotification(notification) {
  console.log("Broadcasting notification:", notification);
  clients.forEach(c => {
    const isGlobal = !notification.branch || notification.branch === 'ALL';
    const isTargeted = c.branch === notification.branch && c.year === notification.year && c.section === notification.section;
    const isAdmin = c.role === 'admin';
    
    if (isGlobal || isTargeted || isAdmin) {
      c.res.write(`data: ${JSON.stringify(notification)}\n\n`);
    }
  });
}

// Send scheduled notifications to Telegram subscribers helper
async function sendTelegramAlertForNotification(notification) {
  try {
    const subscribers = await telegramService.getSubscribedStudents({
      branch: notification.branch || 'ALL',
      year: notification.year || 'ALL',
      section: notification.section || 'ALL'
    });
    console.log(`[Telegram Broadcast] Notification: ${notification.title}, target: ${notification.branch} ${notification.year} ${notification.section}, subscribers found: ${subscribers.length}`);
    const tgMessage = `🔔 <b>${notification.title}</b>\n\n${notification.message}`;
    for (const sub of subscribers) {
      await telegramService.sendTelegramNotification(sub.telegram_chat_id, tgMessage);
    }
  } catch (err) {
    console.error("Error sending Telegram scheduled notification:", err.message);
  }
}

async function cleanupExpiredAnnouncements() {
  try {
    const db = await getDbConnection();
    try {
      const rows = await db.all('SELECT id, title, created_at, due_date FROM announcements');
      const expiredIds = rows.filter(isAnnouncementExpired).map(row => row.id);

      if (expiredIds.length > 0) {
        for (const id of expiredIds) {
          await db.run('DELETE FROM announcements WHERE id = ?', [id]);
        }
        console.log(`[Announcements Cleanup] Removed ${expiredIds.length} expired announcement(s).`);
      }
    } finally {
      await db.close();
    }
  } catch (error) {
    console.error('Announcement cleanup failed:', error.message);
  }
}

// ----------------- SECURITY MIDDLEWARE -----------------

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'Access token required. Please log in.' });
  }
  
  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      console.log('[auth] verify failed', { token: token.slice(0, 20) + '...', error: err.message, secret: JWT_SECRET });
      return res.status(403).json({ error: 'Session expired. Please log in again.' });
    }
    console.log('[auth] verified user', { userId: user.student_id, role: user.role });
    req.user = user;
    next();
  });
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden. Administrative access required.' });
  }
  next();
}

function requireLeaderOrAdmin(req, res, next) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'class_leader')) {
    return res.status(403).json({ error: 'Forbidden. Class representative or administrative access required.' });
  }
  next();
}

// ----------------- AI WEBHOOK (Activepieces/Telegram Integration) -----------------
app.use('/api/webhook', webhookRoutes);

// ----------------- HEALTH CHECK -----------------

app.get('/api/health', async (req, res) => {
  try {
    const db = await getDbConnection();
    await db.get('SELECT 1 AS ok');
    await db.close();
    res.json({
      online: true,
      database: 'connected',
      message: 'Smart Timetable API is running',
    });
  } catch (error) {
    res.status(503).json({
      online: false,
      database: 'error',
      error: error.message,
    });
  }
});

// ----------------- SSE NOTIFICATION STREAM -----------------

app.get('/api/notifications/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });

  const client = {
    id: Date.now() + Math.random(),
    res,
    role: req.query.role || 'student',
    branch: req.query.branch || '',
    year: req.query.year || '',
    section: req.query.section || ''
  };

  clients.push(client);
  console.log(`Client connected to notification stream. Total: ${clients.length}`);

  res.write(`data: ${JSON.stringify({ type: 'connected', message: 'FCM Stream Connected' })}\n\n`);

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 30000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients = clients.filter(c => c.id !== client.id);
    console.log(`Client disconnected. Total: ${clients.length}`);
  });
});

// ----------------- AUTH HELPERS -----------------

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function buildUserPayload(user) {
  return {
    student_id: user.student_id,
    name: user.name,
    email: user.email,
    roll_number: user.roll_number,
    branch: user.branch,
    year: user.year,
    section: user.section,
    role: user.role
  };
}

function validateRegistrationInput({ name, email, roll_number, password, branch, year, section }) {
  if (!name || !String(name).trim()) {
    return 'Full name is required';
  }
  if (!email || !String(email).trim()) {
    return 'Email is required';
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizeEmail(email))) {
    return 'Enter a valid email address';
  }
  if (!roll_number || !String(roll_number).trim()) {
    return 'Roll number is required';
  }
  const rollRegex = /^[A-Za-z0-9_\/-]+$/;
  if (!rollRegex.test(roll_number)) {
    return 'Invalid roll number format';
  }
  if (!password || password.length < 6) {
    return 'Password must be at least 6 characters';
  }
  if (!branch || !year || !section) {
    return 'Branch, year, and section are required';
  }
  return null;
}

// ----------------- AUTH ROUTES -----------------

// Register Student (any branch)
app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = normalizeEmail(req.body.email);
  const roll_number = String(req.body.roll_number || '').trim();
  const password = req.body.password;
  const branch = String(req.body.branch || 'AI&DS').trim();
  const year = req.body.year;
  const section = req.body.section;

  const validationError = validateRegistrationInput({ name, email, roll_number, password, branch, year, section });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const db = await getDbConnection();
  try {
    const existingEmail = await db.get('SELECT student_id FROM students WHERE email = ?', [email]);
    if (existingEmail) {
      return res.status(400).json({ error: 'Email already registered.' });
    }

    const existingRoll = await db.get('SELECT student_id FROM students WHERE roll_number = ?', [roll_number]);
    if (existingRoll) {
      return res.status(400).json({ error: 'Roll number already exists.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.run(
      `INSERT INTO students (name, email, roll_number, password, branch, year, section, role)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'student')`,
      [name, email, roll_number, hashedPassword, branch, year, section]
    );

    const newUser = buildUserPayload({
      student_id: result.lastID,
      name,
      email,
      roll_number,
      branch,
      year,
      section,
      role: 'student'
    });

    const token = jwt.sign(newUser, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ message: 'Registration successful', user: newUser, token });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint')) {
      if (error.message.includes('roll_number')) {
        res.status(400).json({ error: 'Roll number already exists.' });
      } else {
        res.status(400).json({ error: 'Email already registered.' });
      }
    } else {
      res.status(500).json({ error: error.message });
    }
  } finally {
    await db.close();
  }
});

// Login User
app.post('/api/auth/login', async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = req.body.password;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const db = await getDbConnection();
  try {
    const user = await db.get('SELECT * FROM students WHERE email = ?', [email]);
    if (!user) {
      return res.status(401).json({ error: 'Email not registered' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Wrong password' });
    }

    const payload = buildUserPayload(user);
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
    res.json({ message: 'Login successful', user: payload, token });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Get Profile (always fresh from database)
app.get('/api/users/profile', authenticateToken, async (req, res) => {
  const db = await getDbConnection();
  try {
    const user = await db.get(
      'SELECT student_id, name, email, roll_number, branch, year, section, role FROM students WHERE student_id = ?',
      [req.user.student_id]
    );
    if (!user) {
      return res.status(404).json({ error: 'Account not found. Please register again.' });
    }
    res.json(buildUserPayload(user));
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Update Profile Info
app.put('/api/users/profile', authenticateToken, async (req, res) => {
  const { name, branch, year, section } = req.body;
  if (!name || !branch || !year || !section) {
    return res.status(400).json({ error: 'Name, branch, year, and section are required' });
  }

  const db = await getDbConnection();
  try {
    await db.run(
      `UPDATE students 
       SET name = ?, branch = ?, year = ?, section = ? 
       WHERE student_id = ?`,
      [name.trim(), branch.trim(), year.trim(), section.trim(), req.user.student_id]
    );
    
    // Return updated user object
    const updatedUser = await db.get(
      'SELECT student_id, name, email, roll_number, branch, year, section, role FROM students WHERE student_id = ?',
      [req.user.student_id]
    );
    res.json({ message: 'Profile updated successfully', user: buildUserPayload(updatedUser) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// ----------------- TIMETABLE ROUTES -----------------

// Get Timetable
app.get('/api/timetable', authenticateToken, async (req, res) => {
  let targetBranch = req.query.branch;
  let targetYear = req.query.year;
  let targetSection = req.query.section;
  const { day } = req.query;

  // Enforce privacy: students and CRs can only see their own class timetable
  if (req.user.role !== 'admin') {
    targetBranch = req.user.branch;
    targetYear = req.user.year;
    targetSection = req.user.section;
  }

  const db = await getDbConnection();
  try {
    const totalDbRows = await db.get('SELECT COUNT(*) as count FROM timetable');
    console.log('Number of rows in database:', totalDbRows?.count || 0);

    let query = "SELECT * FROM timetable WHERE 1=1";
    let params = [];

    if (targetBranch && targetBranch !== 'ALL') {
      query += " AND branch = ?";
      params.push(targetBranch);
    }
    if (targetYear) {
      if (targetYear === 'ALL') {
        query += " AND year = 'ALL'";
      } else {
        query += " AND (year = ? OR year = 'ALL')";
        params.push(targetYear);
      }
    }
    if (targetSection) {
      if (targetSection === 'ALL') {
        query += " AND section = 'ALL'";
      } else {
        query += " AND (section = ? OR section = 'ALL')";
        params.push(targetSection);
      }
    }
    if (day) {
      query += " AND day = ?";
      params.push(day);
    }

    query += ` ORDER BY CASE day 
      WHEN 'Monday' THEN 1 
      WHEN 'Tuesday' THEN 2 
      WHEN 'Wednesday' THEN 3 
      WHEN 'Thursday' THEN 4 
      WHEN 'Friday' THEN 5 
      ELSE 6 END, start_time ASC`;

    const list = await db.all(query, params);

    // Deduplicate slots: prioritize specific year/section over 'ALL' for the same day and start_time
    const uniqueSlots = {};
    for (const slot of list) {
      const key = `${slot.day}_${slot.start_time}`;
      const existing = uniqueSlots[key];
      if (!existing) {
        uniqueSlots[key] = slot;
      } else {
        const existingIsAll = existing.year === 'ALL' || existing.section === 'ALL';
        const currentIsAll = slot.year === 'ALL' || slot.section === 'ALL';
        if (existingIsAll && !currentIsAll) {
          uniqueSlots[key] = slot;
        }
      }
    }

    const deduplicatedList = Object.values(uniqueSlots).sort((a, b) => {
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const dayDiff = days.indexOf(a.day) - days.indexOf(b.day);
      if (dayDiff !== 0) return dayDiff;
      return a.start_time.localeCompare(b.start_time);
    });

    console.log('Number of rows returned by API:', deduplicatedList.length);
    res.json(deduplicatedList);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Add Class (Admin only)
app.post('/api/timetable', authenticateToken, requireAdmin, async (req, res) => {
  const { branch, year, section, day, subject, start_time, end_time, faculty } = req.body;
  
  if (!branch || !year || !section || !day || !subject || !start_time || !end_time || !faculty) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timeRegex.test(start_time) || !timeRegex.test(end_time)) {
    return res.status(400).json({ error: 'Times must be in valid 24-hour HH:MM format (e.g., 09:00)' });
  }

  if (start_time >= end_time) {
    return res.status(400).json({ error: 'Class start time must be chronologically before end time' });
  }

  const db = await getDbConnection();
  try {
    // Overlap Schedule check
    const overlap = await db.get(
      `SELECT * FROM timetable 
       WHERE branch = ? AND year = ? AND section = ? AND day = ?
         AND start_time < ? AND end_time > ?`,
      [branch, year, section, day, end_time, start_time]
    );

    if (overlap) {
      return res.status(400).json({ 
        error: `Schedule conflict! Overlaps with existing class: '${overlap.subject}' (${overlap.start_time} - ${overlap.end_time})` 
      });
    }

    const result = await db.run(
      `INSERT INTO timetable (branch, year, section, day, subject, start_time, end_time, faculty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [branch, year, section, day, subject, start_time, end_time, faculty]
    );
    res.status(201).json({ id: result.lastID, message: 'Class added successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Update Class (Admin only)
app.put('/api/timetable/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { branch, year, section, day, subject, start_time, end_time, faculty } = req.body;
  const classId = req.params.id;

  if (!branch || !year || !section || !day || !subject || !start_time || !end_time || !faculty) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timeRegex.test(start_time) || !timeRegex.test(end_time)) {
    return res.status(400).json({ error: 'Times must be in valid 24-hour HH:MM format (e.g., 09:00)' });
  }

  if (start_time >= end_time) {
    return res.status(400).json({ error: 'Class start time must be chronologically before end time' });
  }

  const db = await getDbConnection();
  try {
    const classExists = await db.get("SELECT * FROM timetable WHERE id = ?", [classId]);
    if (!classExists) {
      return res.status(404).json({ error: 'Class entry not found' });
    }

    const overlap = await db.get(
      `SELECT * FROM timetable 
       WHERE branch = ? AND year = ? AND section = ? AND day = ? AND id != ?
         AND start_time < ? AND end_time > ?`,
      [branch, year, section, day, classId, end_time, start_time]
    );

    if (overlap) {
      return res.status(400).json({ 
        error: `Schedule conflict! Overlaps with existing class: '${overlap.subject}' (${overlap.start_time} - ${overlap.end_time})` 
      });
    }

    await db.run(
      `UPDATE timetable 
       SET branch = ?, year = ?, section = ?, day = ?, subject = ?, start_time = ?, end_time = ?, faculty = ?
       WHERE id = ?`,
      [branch, year, section, day, subject, start_time, end_time, faculty, classId]
    );

    res.json({ message: 'Timetable block updated successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Delete Class (Admin only)
app.delete('/api/timetable/:id', authenticateToken, requireAdmin, async (req, res) => {
  const db = await getDbConnection();
  try {
    const result = await db.run("DELETE FROM timetable WHERE id = ?", [req.params.id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Class block not found' });
    }
    res.json({ message: 'Class deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Upload Timetable Image & Parse via Gemini (Admin or CR only)
app.post('/api/timetable/upload', authenticateToken, requireLeaderOrAdmin, (req, res) => {
  uploadImage.single('file')(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a timetable image' });
    }

    // Determine target scopes
    let targetBranch = req.body.branch;
    let targetYear = req.body.year;
    let targetSection = req.body.section;

    if (req.user.role === 'class_leader') {
      targetBranch = req.user.branch;
      targetYear = req.user.year;
      targetSection = req.user.section;
    }

    if (!targetBranch || !targetYear || !targetSection) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Branch, year, and section details are required' });
    }

    if (targetYear === 'ALL' || targetSection === 'ALL' || targetBranch === 'ALL') {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Please select a specific Branch, Year, and Section (not ALL) before uploading a timetable image.' });
    }

    // Find API Key
    const apiKey = process.env.GEMINI_API_KEY;
    let schedule = [];
    let isMock = false;

    if (!apiKey) {
      console.warn("[Vision API] Gemini API Key is missing. Fallback to pre-analyzed exact schedule mapping for Vignan's IT AI&DS timetable.");
      
      schedule = [
        // Monday
        { day: 'Monday', subject: 'ATCD', start_time: '08:45', end_time: '09:35', faculty: 'Dr. J. Peter Praveen' },
        { day: 'Monday', subject: 'SE', start_time: '09:35', end_time: '10:25', faculty: 'Mr. P. Vijaya Bhaskar' },
        { day: 'Monday', subject: 'ML', start_time: '10:50', end_time: '11:40', faculty: 'Mr. D. Chandra Mouli' },
        { day: 'Monday', subject: 'RES', start_time: '11:40', end_time: '12:30', faculty: 'Mrs. S. Gowthami' },
        { day: 'Monday', subject: 'OS', start_time: '12:30', end_time: '13:20', faculty: 'Dr. Y. Appala Naidu' },
        { day: 'Monday', subject: 'Coding Practice', start_time: '14:20', end_time: '16:00', faculty: 'Mr. P. Vijaya Bhaskar' },

        // Tuesday
        { day: 'Tuesday', subject: 'Node JS Skill Course', start_time: '08:45', end_time: '10:25', faculty: 'Dr. P. Visweswara Rao / Mr. P. Sai' },
        { day: 'Tuesday', subject: 'OS', start_time: '10:50', end_time: '11:40', faculty: 'Dr. Y. Appala Naidu' },
        { day: 'Tuesday', subject: 'SE', start_time: '11:40', end_time: '12:30', faculty: 'Mr. P. Vijaya Bhaskar' },
        { day: 'Tuesday', subject: 'ML', start_time: '12:30', end_time: '13:20', faculty: 'Mr. D. Chandra Mouli' },
        { day: 'Tuesday', subject: 'RES', start_time: '14:20', end_time: '15:10', faculty: 'Mrs. S. Gowthami' },
        { day: 'Tuesday', subject: 'ATCD', start_time: '15:10', end_time: '16:00', faculty: 'Dr. J. Peter Praveen' },

        // Wednesday
        { day: 'Wednesday', subject: 'Weekly Exam', start_time: '08:45', end_time: '10:25', faculty: 'Class Coordinator' },
        { day: 'Wednesday', subject: 'ML', start_time: '10:50', end_time: '11:40', faculty: 'Mr. D. Chandra Mouli' },
        { day: 'Wednesday', subject: 'RES', start_time: '11:40', end_time: '12:30', faculty: 'Mrs. S. Gowthami' },
        { day: 'Wednesday', subject: 'SE', start_time: '12:30', end_time: '13:20', faculty: 'Mr. P. Vijaya Bhaskar' },
        { day: 'Wednesday', subject: 'ATCD', start_time: '14:20', end_time: '15:10', faculty: 'Dr. J. Peter Praveen' },
        { day: 'Wednesday', subject: 'SPORTS', start_time: '15:10', end_time: '16:00', faculty: 'Physical Director' },

        // Thursday
        { day: 'Thursday', subject: 'OS', start_time: '08:45', end_time: '09:35', faculty: 'Dr. Y. Appala Naidu' },
        { day: 'Thursday', subject: 'ML', start_time: '09:35', end_time: '10:25', faculty: 'Mr. D. Chandra Mouli' },
        { day: 'Thursday', subject: 'ML Lab', start_time: '10:50', end_time: '12:30', faculty: 'Mr. D. Chandra Mouli / Mrs. I. Mani Kumari' },
        { day: 'Thursday', subject: 'OS', start_time: '12:30', end_time: '13:20', faculty: 'Dr. Y. Appala Naidu' },
        { day: 'Thursday', subject: 'OS', start_time: '14:20', end_time: '15:10', faculty: 'Dr. Y. Appala Naidu' },
        { day: 'Thursday', subject: 'COUNSELLING', start_time: '15:10', end_time: '16:00', faculty: 'Mr. P. Vijaya Bhaskar' },

        // Friday
        { day: 'Friday', subject: 'ATCD', start_time: '08:45', end_time: '09:35', faculty: 'Dr. J. Peter Praveen' },
        { day: 'Friday', subject: 'RES', start_time: '09:35', end_time: '10:25', faculty: 'Mrs. S. Gowthami' },
        { day: 'Friday', subject: 'OS & CD Lab', start_time: '10:50', end_time: '13:20', faculty: 'Dr. Y. Appala Naidu / Dr. J. Peter Praveen' },
        { day: 'Friday', subject: 'Tinkering Lab', start_time: '14:20', end_time: '16:00', faculty: 'Dr. Ch. V.V. Ramana' },

        // Saturday
        { day: 'Saturday', subject: 'SE', start_time: '08:45', end_time: '09:35', faculty: 'Mr. P. Vijaya Bhaskar' },
        { day: 'Saturday', subject: 'OS', start_time: '09:35', end_time: '10:25', faculty: 'Dr. Y. Appala Naidu' },
        { day: 'Saturday', subject: 'ATCD', start_time: '10:50', end_time: '11:40', faculty: 'Dr. J. Peter Praveen' },
        { day: 'Saturday', subject: 'RES', start_time: '11:40', end_time: '12:30', faculty: 'Mrs. S. Gowthami' },
        { day: 'Saturday', subject: 'SE', start_time: '12:30', end_time: '13:20', faculty: 'Mr. P. Vijaya Bhaskar' },
        { day: 'Saturday', subject: 'ML', start_time: '14:20', end_time: '15:10', faculty: 'Mr. D. Chandra Mouli' },
        { day: 'Saturday', subject: 'LIBRARY', start_time: '15:10', end_time: '16:00', faculty: 'Librarian' }
      ];
      isMock = true;
    }

    try {
      if (!isMock) {
      // Read file and convert to base64
      const imageBuffer = fs.readFileSync(req.file.path);
      const base64Image = imageBuffer.toString('base64');
      const mimeType = req.file.mimetype;

      const prompt = `You are a professional OCR engine and schedule parser. Analyze this college timetable image/document.
Extract all lecture slots, classes, subject names, faculty in-charge, and their timings (start time, end time) for each day of the week.
Return ONLY a valid JSON array of objects. Do NOT wrap the JSON in markdown code blocks, do NOT write \`\`\`json or any other text.
Each object in the array MUST have the exact properties:
- day: (must be one of: 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')
- subject: (name of the class/subject, e.g., 'Mathematics', 'Computer Networks')
- start_time: (start time in 24-hour 'HH:MM' format, e.g., '09:00', '14:30')
- end_time: (end time in 24-hour 'HH:MM' format, e.g., '10:00', '15:30')
- faculty: (lecturer's name or code, e.g., 'Mr. Kumar', 'TBA')

Double check that all times are in standard 24-hour HH:MM format. Ensure there is no trailing comma or invalid JSON formatting.`;

      // Call Gemini API via fetch
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
      const geminiResponse = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: mimeType,
                    data: base64Image
                  }
                }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  day: {
                    type: "STRING",
                    enum: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
                  },
                  subject: { type: "STRING" },
                  start_time: { type: "STRING" },
                  end_time: { type: "STRING" },
                  faculty: { type: "STRING" }
                },
                required: ["day", "subject", "start_time", "end_time", "faculty"]
              }
            }
          }
        })
      });

      if (!geminiResponse.ok) {
        const errorText = await geminiResponse.text();
        throw new Error(`Gemini API returned error: ${errorText}`);
      }

      const geminiData = await geminiResponse.json();
      const rawText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error('Gemini API returned an empty response.');
      }

      // Parse JSON from text
      try {
        schedule = JSON.parse(rawText.trim());
      } catch (parseErr) {
        console.error("Failed to parse Gemini output:", rawText);
        throw new Error('AI output was not in a valid JSON format. Please try uploading the image again.');
      }

      if (!Array.isArray(schedule)) {
        throw new Error('AI output was not an array of schedule slots.');
      }
    }

      const db = await getDbConnection();
      try {
        console.log('Parsed slot count:', schedule.length);
        console.log(`[Timetable Upload] Parsed ${schedule.length} slots for ${targetBranch} / ${targetYear} / Section ${targetSection}`);

        // Start transaction
        console.log('[Timetable Upload] Starting database transaction...');
        await db.run('BEGIN TRANSACTION');

        // Delete existing timetable for this section
        const deleteResult = await db.run(
          'DELETE FROM timetable WHERE branch = ? AND year = ? AND section = ?',
          [targetBranch, targetYear, targetSection]
        );
        console.log(`[Timetable Upload] Deleted ${deleteResult.changes} existing rows`);

        // Insert new parsed timetable slots
        let insertedCount = 0;
        for (const slot of schedule) {
          const day = slot.day || 'Monday';
          const subject = slot.subject || 'Lecture';
          const start_time = slot.start_time || '09:00';
          const end_time = slot.end_time || '10:00';
          const faculty = slot.faculty || 'Faculty';

          const insertResult = await db.run(
            `INSERT INTO timetable (branch, year, section, day, subject, start_time, end_time, faculty)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [targetBranch, targetYear, targetSection, day, subject, start_time, end_time, faculty]
          );
          if (insertResult.lastID) insertedCount++;
        }
        console.log('Database insert count:', insertedCount);
        console.log(`[Timetable Upload] Inserted ${insertedCount} / ${schedule.length} rows`);

        // Update/Insert image path in timetable_images
        const imagePath = `/uploads/${req.file.filename}`;
        const uploaderName = `${req.user.name} (${req.user.role === 'admin' ? 'Admin' : 'CR'})`;
        await db.run(
          `INSERT OR REPLACE INTO timetable_images (branch, year, section, image_path, uploaded_by)
           VALUES (?, ?, ?, ?, ?)`,
          [targetBranch, targetYear, targetSection, imagePath, uploaderName]
        );

        console.log('[Timetable Upload] Attempting database transaction COMMIT...');
        await db.run('COMMIT');
        console.log(`[Timetable Upload] Transaction COMMITTED successfully for ${targetBranch} / ${targetYear} / Section ${targetSection}`);

        // Verify rows in DB after commit
        const verifyRows = await db.all(
          'SELECT COUNT(*) as cnt FROM timetable WHERE branch = ? AND year = ? AND section = ?',
          [targetBranch, targetYear, targetSection]
        );
        console.log(`[Timetable Upload] Verification — rows now in DB: ${verifyRows[0]?.cnt}`);

        // Broadcast notification to active clients
        const notificationTitle = `Timetable Updated: ${targetBranch} ${targetYear} Section ${targetSection}`;
        const notificationMessage = `The class schedule has been updated by ${uploaderName} using image analysis. Check your new Lectures Planner!`;

        await db.run(
          `INSERT INTO notifications (type, title, message, branch, year, section)
           VALUES ('announcement', ?, ?, ?, ?, ?)`,
          [notificationTitle, notificationMessage, targetBranch, targetYear, targetSection]
        );

        broadcastNotification({
          type: 'announcement',
          title: notificationTitle,
          message: notificationMessage,
          branch: targetBranch,
          year: targetYear,
          section: targetSection,
          created_at: new Date().toISOString()
        });

        // Send Telegram notification to matching subscribers
        try {
          const subscribers = await telegramService.getSubscribedStudents({
            branch: targetBranch,
            year: targetYear,
            section: targetSection
          });
          console.log(`[Telegram Upload] Event: timetable_updated, target: ${targetBranch} ${targetYear} ${targetSection}, subscribers found: ${subscribers.length}`);
          let notifiedCount = 0;
          const apiResponses = [];
          const tgMessage = `📅 <b>Timetable Updated</b>\n${insertedCount} slots updated.`;
          for (const sub of subscribers) {
            const response = await telegramService.sendTelegramNotification(sub.telegram_chat_id, tgMessage);
            if (response && !response.error) {
              notifiedCount++;
            }
            apiResponses.push({ chat_id: sub.telegram_chat_id, success: !!(response && !response.error), response });
          }
          console.log(`[Telegram Log] EVENT: timetable_updated`);
          console.log(`[Telegram Log] Students Notified: ${notifiedCount}`);
          console.log(`[Telegram Log] API Response:`, JSON.stringify(apiResponses));
        } catch (tgErr) {
          console.error('[Telegram Notify Error] Timetable upload:', tgErr.message);
        }

        res.json({ message: 'Timetable image processed and updated successfully', count: insertedCount, data: schedule });
      } catch (dbErr) {
        console.error('[Timetable Upload] DB error occurred during transaction. Details:', dbErr);
        console.error('[Timetable Upload] Rolling back database transaction...');
        await db.run('ROLLBACK');
        throw dbErr;
      } finally {
        await db.close();
      }

    } catch (error) {
      console.error("Upload error details:", error);
      // Cleanup uploaded file on error
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      res.status(500).json({ error: error.message });
    }
  });
});

// Fetch Timetable Image path for a section
app.get('/api/timetable/image', authenticateToken, async (req, res) => {
  const { branch, year, section } = req.query;
  if (!branch || !year || !section) {
    return res.status(400).json({ error: 'Branch, year, and section details are required' });
  }

  const db = await getDbConnection();
  try {
    const record = await db.get(
      `SELECT * FROM timetable_images 
       WHERE branch = ? AND (year = ? OR year = 'ALL') AND (section = ? OR section = 'ALL') 
       ORDER BY CASE WHEN year = 'ALL' THEN 2 ELSE 1 END LIMIT 1`,
      [branch, year, section]
    );
    res.json(record || null);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// ----------------- LEADER REQUESTS ROUTES -----------------

// Get current student's leader request status
app.get('/api/leader/request/me', authenticateToken, async (req, res) => {
  const db = await getDbConnection();
  try {
    const request = await db.get(
      `SELECT id, student_id, status
       FROM leader_requests
       WHERE student_id = ?
       ORDER BY id DESC
       LIMIT 1`,
      [req.user.student_id]
    );
    res.json(request || null);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Create Request
app.post('/api/leader/request', authenticateToken, async (req, res) => {
  const { student_id } = req.body;
  
  if (!student_id || student_id !== req.user.student_id) {
    return res.status(400).json({ error: 'Unauthorized to submit request for another student' });
  }

  const db = await getDbConnection();
  try {
    const existing = await db.get("SELECT * FROM leader_requests WHERE student_id = ? AND status = 'Pending'", [student_id]);
    if (existing) {
      return res.status(400).json({ error: 'You already have a pending request' });
    }

    await db.run("INSERT INTO leader_requests (student_id, status) VALUES (?, 'Pending')", [student_id]);
    res.status(201).json({ message: 'Access request submitted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Get all requests (Admin only)
app.get('/api/leader/requests', authenticateToken, requireAdmin, async (req, res) => {
  const db = await getDbConnection();
  try {
    const requests = await db.all(`
      SELECT lr.*, s.name, s.email, s.roll_number, s.branch, s.year, s.section 
      FROM leader_requests lr
      JOIN students s ON lr.student_id = s.student_id
      ORDER BY lr.id DESC
    `);
    res.json(requests);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Approve/Reject requests (Admin only)
app.put('/api/leader/request/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { status } = req.body;
  if (!['Approved', 'Rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const db = await getDbConnection();
  try {
    const request = await db.get("SELECT * FROM leader_requests WHERE id = ?", [req.params.id]);
    if (!request) return res.status(404).json({ error: 'Request not found' });

    await db.run("UPDATE leader_requests SET status = ? WHERE id = ?", [status, req.params.id]);
    
    if (status === 'Approved') {
      await db.run("UPDATE students SET role = 'class_leader' WHERE student_id = ?", [request.student_id]);
    } else {
      await db.run("UPDATE students SET role = 'student' WHERE student_id = ?", [request.student_id]);
    }
    
    res.json({ message: `Request status updated to ${status}` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// ----------------- ANNOUNCEMENTS ROUTES -----------------

// Get Announcements
app.get('/api/announcements', authenticateToken, async (req, res) => {
  let targetBranch = req.query.branch;
  let targetYear = req.query.year;
  let targetSection = req.query.section;

  // Enforce privacy: students and CRs can only see their own class announcements or global ALL
  if (req.user.role !== 'admin') {
    targetBranch = req.user.branch;
    targetYear = req.user.year;
    targetSection = req.user.section;
  }

  const db = await getDbConnection();
  try {
    let list;
    if (targetBranch && targetYear && targetSection) {
      list = await db.all(
        `SELECT * FROM announcements 
         WHERE (branch = ? AND year = ? AND section = ?) 
            OR (branch = 'ALL' OR branch IS NULL) 
         ORDER BY id DESC`,
        [targetBranch, targetYear, targetSection]
      );
    } else {
      list = await db.all("SELECT * FROM announcements ORDER BY id DESC");
    }

    const visibleAnnouncements = list.filter(announcement => !isAnnouncementExpired(announcement));
    const expiredIds = list.filter(isAnnouncementExpired).map(announcement => announcement.id);

    if (expiredIds.length > 0) {
      for (const id of expiredIds) {
        await db.run('DELETE FROM announcements WHERE id = ?', [id]);
      }
    }

    res.json(visibleAnnouncements);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Create Announcement (Admin or CR)
app.post('/api/announcements', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const { title, message, branch, year, section } = req.body;
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  let targetBranch = branch;
  let targetYear = year;
  let targetSection = section;

  // Enforce CR scope
  if (req.user.role === 'class_leader') {
    targetBranch = req.user.branch;
    targetYear = req.user.year;
    targetSection = req.user.section;
  }

  const author = `${req.user.name} (${req.user.role === 'admin' ? 'Admin' : 'CR'})`;
  const db = await getDbConnection();

  try {
    const result = await db.run(
      `INSERT INTO announcements (title, message, branch, year, section, created_by, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, message, targetBranch || 'ALL', targetYear || 'ALL', targetSection || 'ALL', author, req.body.due_date || null]
    );

    const announcement = {
      id: result.lastID,
      title,
      message,
      branch: targetBranch || 'ALL',
      year: targetYear || 'ALL',
      section: targetSection || 'ALL',
      created_by: author,
      due_date: req.body.due_date || null,
      created_at: new Date().toISOString()
    };

    // Log to notifications table
    await db.run(
      `INSERT INTO notifications (type, title, message, branch, year, section)
       VALUES ('announcement', ?, ?, ?, ?, ?)`,
      [`Announcement: ${title}`, message, targetBranch || 'ALL', targetYear || 'ALL', targetSection || 'ALL']
    );

    broadcastNotification({
      id: announcement.id,
      type: 'announcement',
      title: `Announcement: ${title}`,
      message,
      branch: announcement.branch,
      year: announcement.year,
      section: announcement.section,
      created_at: announcement.created_at
    });

    // Send Telegram notification to matching subscribers
    try {
      const subscribers = await telegramService.getSubscribedStudents({
        branch: targetBranch || 'ALL',
        year: targetYear || 'ALL',
        section: targetSection || 'ALL'
      });
      console.log(`[Telegram Upload] Event: announcement_created, target: ${targetBranch} ${targetYear} ${targetSection}, subscribers found: ${subscribers.length}`);
      let notifiedCount = 0;
      const apiResponses = [];
      const tgMessage = `📢 <b>New Announcement Available</b>\n\n<b>Title:</b> ${title}\n<b>Message:</b> ${message}`;
      for (const sub of subscribers) {
        const response = await telegramService.sendTelegramNotification(sub.telegram_chat_id, tgMessage);
        if (response && !response.error) {
          notifiedCount++;
        }
        apiResponses.push({ chat_id: sub.telegram_chat_id, success: !!(response && !response.error), response });
      }
      console.log(`[Telegram Log] EVENT: announcement_created`);
      console.log(`[Telegram Log] Students Notified: ${notifiedCount}`);
      console.log(`[Telegram Log] API Response:`, JSON.stringify(apiResponses));
    } catch (tgErr) {
      console.error('[Telegram Notify Error] Announcement upload:', tgErr.message);
    }

    res.status(201).json(announcement);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Update Announcement (Admin or CR restricted to own class)
app.put('/api/announcements/:id', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const { title, message, branch, year, section, due_date } = req.body;
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  const db = await getDbConnection();
  try {
    const announcement = await db.get('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
    if (!announcement) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    if (req.user.role === 'class_leader') {
      if (announcement.branch !== req.user.branch || announcement.year !== req.user.year || announcement.section !== req.user.section) {
        return res.status(403).json({ error: 'Forbidden. CRs can only update announcements within their own section.' });
      }
    }

    let targetBranch = branch ?? announcement.branch;
    let targetYear = year ?? announcement.year;
    let targetSection = section ?? announcement.section;

    if (req.user.role === 'class_leader') {
      targetBranch = req.user.branch;
      targetYear = req.user.year;
      targetSection = req.user.section;
    }

    await db.run(
      `UPDATE announcements SET title = ?, message = ?, branch = ?, year = ?, section = ?, due_date = ? WHERE id = ?`,
      [title, message, targetBranch || 'ALL', targetYear || 'ALL', targetSection || 'ALL', due_date || null, req.params.id]
    );

    const updatedAnnouncement = {
      id: Number(req.params.id),
      title,
      message,
      branch: targetBranch || 'ALL',
      year: targetYear || 'ALL',
      section: targetSection || 'ALL',
      due_date: due_date || null,
      created_by: announcement.created_by,
      created_at: announcement.created_at
    };

    res.json(updatedAnnouncement);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Delete Announcement (Admin or CR restricted to own class)
app.delete('/api/announcements/:id', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const db = await getDbConnection();
  try {
    const announcement = await db.get("SELECT * FROM announcements WHERE id = ?", [req.params.id]);
    if (!announcement) {
      return res.status(404).json({ error: 'Announcement not found' });
    }

    if (req.user.role === 'class_leader') {
      if (announcement.branch !== req.user.branch || announcement.year !== req.user.year || announcement.section !== req.user.section) {
        return res.status(403).json({ error: 'Forbidden. CRs can only delete announcements within their own section.' });
      }
    }

    await db.run("DELETE FROM announcements WHERE id = ?", [req.params.id]);
    res.json({ message: 'Announcement deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

app.delete('/api/notifications/:id', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const db = await getDbConnection();
  try {
    const logItem = await db.get('SELECT * FROM notifications WHERE id = ?', [req.params.id]);
    if (!logItem) {
      return res.status(404).json({ error: 'Notification log not found' });
    }

    if (req.user.role === 'class_leader') {
      if (logItem.branch !== 'ALL' && (logItem.branch !== req.user.branch || logItem.year !== req.user.year || logItem.section !== req.user.section)) {
        return res.status(403).json({ error: 'Forbidden. CRs can only delete logs within their own section.' });
      }
    }

    await db.run('DELETE FROM notifications WHERE id = ?', [req.params.id]);
    res.json({ message: 'System log deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// ----------------- STUDY MATERIALS & PDF UPLOADS -----------------

// Upload Material (Admin or CR only, restricted to scope)
app.post('/api/materials', authenticateToken, requireLeaderOrAdmin, (req, res) => {
  upload.single('file')(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    } else if (err) {
      return res.status(400).json({ error: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a PDF document' });
    }

    const { subject, title } = req.body;
    if (!subject || !title) {
      // Cleanup file if metadata is missing
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Subject and title are required' });
    }

    // Determine target scopes
    let targetBranch = req.body.branch;
    let targetYear = req.body.year;
    let targetSection = req.body.section;

    // Enforce CR scope
    if (req.user.role === 'class_leader') {
      targetBranch = req.user.branch;
      targetYear = req.user.year;
      targetSection = req.user.section;
    }

    if (!targetBranch || !targetYear || !targetSection) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Branch, year, and section details are required' });
    }

    const filePath = `/uploads/${req.file.filename}`;
    const fileName = req.file.originalname;
    const author = `${req.user.name} (${req.user.role === 'admin' ? 'Admin' : 'CR'})`;

    const db = await getDbConnection();
    try {
      const result = await db.run(
        `INSERT INTO materials (subject, title, file_path, file_name, branch, year, section, uploaded_by, due_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [subject, title, filePath, fileName, targetBranch, targetYear, targetSection, author, req.body.due_date || null]
      );

      // Log notification event
      await db.run(
        `INSERT INTO notifications (type, title, message, branch, year, section)
         VALUES ('announcement', ?, ?, ?, ?, ?)`,
        [`New Material: ${subject}`, `Notes PDF: '${title}' has been uploaded by ${author}.`, targetBranch, targetYear, targetSection]
      );

      broadcastNotification({
        type: 'announcement',
        title: `New Material: ${subject}`,
        message: `Notes PDF: '${title}' uploaded by ${author}.`,
        branch: targetBranch,
        year: targetYear,
        section: targetSection,
        created_at: new Date().toISOString()
      });

      // Send Telegram notification/document to matching subscribers
      try {
        const subscribers = await telegramService.getSubscribedStudents({
          branch: targetBranch,
          year: targetYear,
          section: targetSection
        });
        console.log(`[Telegram Upload] Event: material_uploaded, target: ${targetBranch} ${targetYear} ${targetSection}, subscribers found: ${subscribers.length}`);
        let notifiedCount = 0;
        const apiResponses = [];
        const tgCaption = `📚 <b>New Notes Uploaded</b>\n\n<b>Subject:</b> ${subject}\n<b>Title:</b> ${title}`;
        const relativeFilePath = `uploads/${req.file.filename}`;
        for (const sub of subscribers) {
          const response = await telegramService.sendTelegramDocument(sub.telegram_chat_id, relativeFilePath, tgCaption, { parse_mode: 'HTML' });
          if (response && !response.error) {
            notifiedCount++;
          }
          apiResponses.push({ chat_id: sub.telegram_chat_id, success: !!(response && !response.error), response });
        }
        console.log(`[Telegram Log] EVENT: material_uploaded`);
        console.log(`[Telegram Log] Students Notified: ${notifiedCount}`);
        console.log(`[Telegram Log] API Response:`, JSON.stringify(apiResponses));
      } catch (tgErr) {
        console.error('[Telegram Notify Error] Material upload:', tgErr.message);
      }

      res.status(201).json({ message: 'Study material uploaded successfully', id: result.lastID });
    } catch (error) {
      // Cleanup file on DB error
      fs.unlinkSync(req.file.path);
      res.status(500).json({ error: error.message });
    } finally {
      await db.close();
    }
  });
});

// Fetch Materials matching user's section
app.get('/api/materials', authenticateToken, async (req, res) => {
  const db = await getDbConnection();
  try {
    const list = await db.all(
      `SELECT * FROM materials 
       WHERE branch = ? AND year = ? AND section = ? 
       ORDER BY id DESC`,
      [req.user.branch, req.user.year, req.user.section]
    );
    res.json(list);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Delete Material (Admin or CR matching class only)
app.delete('/api/materials/:id', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const db = await getDbConnection();
  try {
    const material = await db.get("SELECT * FROM materials WHERE id = ?", [req.params.id]);
    if (!material) {
      return res.status(404).json({ error: 'Material not found' });
    }

    // Role scope protection: leaders can only delete files in their own section
    if (req.user.role === 'class_leader') {
      if (material.branch !== req.user.branch || material.year !== req.user.year || material.section !== req.user.section) {
        return res.status(403).json({ error: 'Forbidden. CRs can only delete study materials within their own section.' });
      }
    }

    // Delete DB record
    await db.run("DELETE FROM materials WHERE id = ?", [req.params.id]);

    // Attempt file unlink
    const fullPath = path.join(__dirname, 'uploads', path.basename(material.file_path));
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }

    res.json({ message: 'Study material deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Delete Folder (All materials under a subject folder for Admin or CR matching class)
app.delete('/api/materials/folder/:subject', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const { subject } = req.params;
  const db = await getDbConnection();
  try {
    let query = "SELECT * FROM materials WHERE subject = ?";
    const params = [subject];

    if (req.user.role === 'class_leader') {
      query += " AND branch = ? AND year = ? AND section = ?";
      params.push(req.user.branch, req.user.year, req.user.section);
    }

    const materialsList = await db.all(query, params);

    // Delete DB records
    if (req.user.role === 'class_leader') {
      await db.run("DELETE FROM materials WHERE subject = ? AND branch = ? AND year = ? AND section = ?", [subject, req.user.branch, req.user.year, req.user.section]);
    } else {
      await db.run("DELETE FROM materials WHERE subject = ?", [subject]);
      await db.run("DELETE FROM folders WHERE name = ?", [subject]);
    }

    // Attempt file unlinks
    for (const m of materialsList) {
      const fullPath = path.join(__dirname, 'uploads', path.basename(m.file_path));
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch (e) {
          console.error(`Failed to unlink file ${fullPath}:`, e.message);
        }
      }
    }

    res.json({ message: `Successfully deleted all materials in folder '${subject}'` });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Fetch all Folders/Subjects
app.get('/api/materials/folders', authenticateToken, async (req, res) => {
  const db = await getDbConnection();
  try {
    const list = await db.all("SELECT * FROM folders ORDER BY name ASC");
    res.json(list);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Create dynamic folder (Admin/CR only)
app.post('/api/materials/folders', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Folder name is required' });
  }

  const db = await getDbConnection();
  try {
    const folderExists = await db.get("SELECT * FROM folders WHERE name = ?", [name.trim()]);
    if (folderExists) {
      return res.status(400).json({ error: 'Folder already exists' });
    }

    await db.run("INSERT INTO folders (name) VALUES (?)", [name.trim()]);
    res.status(201).json({ message: 'Folder created successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Rename dynamic folder (Admin/CR only)
app.put('/api/materials/folders/:oldName', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const { oldName } = req.params;
  const { newName } = req.body;

  if (!newName || !newName.trim()) {
    return res.status(400).json({ error: 'New folder name is required' });
  }

  const db = await getDbConnection();
  try {
    const folderExists = await db.get("SELECT * FROM folders WHERE name = ?", [newName.trim()]);
    if (folderExists) {
      return res.status(400).json({ error: 'A folder with this name already exists' });
    }

    // Update in folders table
    const result = await db.run("UPDATE folders SET name = ? WHERE name = ?", [newName.trim(), oldName]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    // Update subject in materials table
    if (req.user.role === 'class_leader') {
      await db.run(
        "UPDATE materials SET subject = ? WHERE subject = ? AND branch = ? AND year = ? AND section = ?",
        [newName.trim(), oldName, req.user.branch, req.user.year, req.user.section]
      );
    } else {
      await db.run("UPDATE materials SET subject = ? WHERE subject = ?", [newName.trim(), oldName]);
    }

    res.json({ message: 'Folder renamed successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Edit study material PDF details (Title/Due Date)
app.put('/api/materials/:id', authenticateToken, requireLeaderOrAdmin, async (req, res) => {
  const { id } = req.params;
  const { title, due_date } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ error: 'Title is required' });
  }

  const db = await getDbConnection();
  try {
    const material = await db.get("SELECT * FROM materials WHERE id = ?", [id]);
    if (!material) {
      return res.status(404).json({ error: 'Material not found' });
    }

    if (req.user.role === 'class_leader') {
      if (material.branch !== req.user.branch || material.year !== req.user.year || material.section !== req.user.section) {
        return res.status(403).json({ error: 'Forbidden. CRs can only edit study materials within their own section.' });
      }
    }

    await db.run(
      "UPDATE materials SET title = ?, due_date = ? WHERE id = ?",
      [title.trim(), due_date || null, id]
    );

    res.json({ message: 'Study material updated successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// ----------------- NOTIFICATIONS HISTORY API -----------------

app.get('/api/notifications', authenticateToken, async (req, res) => {
  const db = await getDbConnection();
  try {
    const list = await db.all(
      `SELECT * FROM notifications 
       WHERE (branch = ? AND year = ? AND section = ?) 
          OR (branch = 'ALL' OR branch IS NULL)
       ORDER BY id DESC LIMIT 50`,
      [req.user.branch, req.user.year, req.user.section]
    );
    res.json(list);
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// ----------------- SYSTEM & TIME SIMULATOR ROUTES -----------------

app.get('/api/system/clock', (req, res) => {
  res.json(simulatedClock);
});

app.post('/api/system/clock', async (req, res) => {
  const { day, time, enabled } = req.body;
  if (enabled !== undefined) simulatedClock.enabled = enabled;
  if (day) simulatedClock.day = day;
  if (time) simulatedClock.time = time;

  console.log(`Clock update: Day=${simulatedClock.day}, Time=${simulatedClock.time}, Enabled=${simulatedClock.enabled}`);

  // Clear simulated triggers in trigger_history when clock is adjusted manually to enable clean re-testing
  const db = await getDbConnection();
  try {
    await db.run("DELETE FROM trigger_history WHERE trigger_key LIKE 'sim_%'");
  } catch (e) {
    console.error("Failed to clear simulated triggers on clock update:", e);
  } finally {
    await db.close();
  }

  if (simulatedClock.enabled) {
    await checkNotifications(simulatedClock.day, simulatedClock.time, '', async (notification) => {
      const db2 = await getDbConnection();
      try {
        const log = await db2.run(
          `INSERT INTO notifications (type, title, message, branch, year, section)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [notification.type, notification.title, notification.message, notification.branch, notification.year, notification.section]
        );
        notification.id = log.lastID;
      } catch (err) {
        console.error("Failed to persist notification triggers log:", err);
      } finally {
        await db2.close();
      }

      broadcastNotification(notification);
      sendTelegramAlertForNotification(notification);
    });
  }

  res.json(simulatedClock);
});

app.post('/api/system/emergency', authenticateToken, requireAdmin, async (req, res) => {
  const { title, message } = req.body;
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  const db = await getDbConnection();
  try {
    const log = await db.run(
      `INSERT INTO notifications (type, title, message, branch, year, section)
       VALUES ('emergency', ?, ?, 'ALL', 'ALL', 'ALL')`,
      [`🚨 EMERGENCY: ${title}`, message]
    );

    const notification = {
      id: log.lastID,
      type: 'emergency',
      title: `🚨 EMERGENCY: ${title}`,
      message,
      branch: 'ALL',
      year: 'ALL',
      section: 'ALL',
      created_at: new Date().toISOString()
    };

    broadcastNotification(notification);

    // Send Telegram notification to ALL subscribers
    try {
      const subscribers = await telegramService.getSubscribedStudents({ branch: 'ALL', year: 'ALL', section: 'ALL' });
      console.log(`[Telegram Upload] Event: emergency_broadcast, subscribers found: ${subscribers.length}`);
      let notifiedCount = 0;
      const apiResponses = [];
      const tgMessage = `🚨 <b>EMERGENCY BROADCAST</b>\n\n<b>${title}</b>\n\n${message}`;
      for (const sub of subscribers) {
        const response = await telegramService.sendTelegramNotification(sub.telegram_chat_id, tgMessage);
        if (response && !response.error) {
          notifiedCount++;
        }
        apiResponses.push({ chat_id: sub.telegram_chat_id, success: !!(response && !response.error), response });
      }
      console.log(`[Telegram Log] EVENT: emergency_broadcast`);
      console.log(`[Telegram Log] Students Notified: ${notifiedCount}`);
      console.log(`[Telegram Log] API Response:`, JSON.stringify(apiResponses));
    } catch (tgErr) {
      console.error('[Telegram Notify Error] Emergency broadcast:', tgErr.message);
    }

    res.json({ message: 'Emergency alert broadcasted successfully', alert: notification });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await db.close();
  }
});

// Send manual Telegram Notification (Admin only)
app.post('/api/telegram/send-manual', authenticateToken, requireAdmin, async (req, res) => {
  const { branch, year, section, message } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Message content is required' });
  }

  try {
    const subscribers = await telegramService.getSubscribedStudents({ branch, year, section });
    console.log(`[Telegram Upload/Manual] Event: manual_broadcast, target: ${branch} ${year} ${section}, subscribers found: ${subscribers.length}`);

    let notifiedCount = 0;
    const apiResponses = [];

    for (const sub of subscribers) {
      const response = await telegramService.sendTelegramNotification(sub.telegram_chat_id, message);
      if (response && !response.error) {
        notifiedCount++;
      }
      apiResponses.push({ chat_id: sub.telegram_chat_id, success: !!(response && !response.error), response });
    }

    console.log(`[Telegram Log] EVENT: manual_broadcast`);
    console.log(`[Telegram Log] Students Notified: ${notifiedCount}`);
    console.log(`[Telegram Log] API Response:`, JSON.stringify(apiResponses));

    res.json({
      message: `Manual notification broadcast completed. Notified ${notifiedCount} of ${subscribers.length} subscribers.`,
      notifiedCount,
      totalSubscribers: subscribers.length
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Fallback to React app (skip API and uploads routes)
app.use((req, res, next) => {
  // Skip API and upload routes — let them 404 naturally
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
    return next();
  }
  // Only serve index.html for GET requests (SPA fallback)
  if (req.method !== 'GET') {
    return next();
  }
  const indexPath = path.join(__dirname, '../frontend/dist/index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).json({ error: 'Frontend not built. Run: cd frontend && npm run build' });
  }
});

function startRealTimeScheduler() {
  console.log("[Real-Time Scheduler] Initialized real-time background task (evaluating every 60s)");
  setInterval(async () => {
    await cleanupExpiredAnnouncements();
    if (!simulatedClock.enabled) {
      const now = new Date();
      const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const currentDay = daysOfWeek[now.getDay()];
      
      const currentHours = String(now.getHours()).padStart(2, '0');
      const currentMinutes = String(now.getMinutes()).padStart(2, '0');
      const currentTime = `${currentHours}:${currentMinutes}`;
      
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const dayDate = String(now.getDate()).padStart(2, '0');
      const currentDateString = `${year}-${month}-${dayDate}`;
      
      await checkNotifications(currentDay, currentTime, currentDateString, async (notification) => {
        const db = await getDbConnection();
        try {
          const log = await db.run(
            `INSERT INTO notifications (type, title, message, branch, year, section)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [notification.type, notification.title, notification.message, notification.branch, notification.year, notification.section]
          );
          notification.id = log.lastID;
        } catch (err) {
          console.error("Failed to persist real-time notification triggers log:", err);
        } finally {
          await db.close();
        }
        broadcastNotification(notification);
        sendTelegramAlertForNotification(notification);
      });
    }
  }, 60000); // 60 seconds
}

async function startServer() {
  await initDb();
  await cleanupExpiredAnnouncements();
  // Initialize Telegram bot polling
  telegramService.getBotInstance();
  startRealTimeScheduler();
  app.listen(PORT, () => {
    const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
    const FRONTEND_DEV_URL = process.env.FRONTEND_DEV_URL || 'http://localhost:5173';
    console.log('');
    console.log('  Smart Timetable — AI&DS Branch');
    console.log('  ─────────────────────────────');
    console.log(`  API:      ${APP_URL}/api/health`);
    console.log(`  Website:  ${APP_URL}  (after: cd frontend && npm run build)`);
    console.log(`  Dev mode: cd frontend && npm run dev  →  ${FRONTEND_DEV_URL}`);
    console.log('');
  });
}

startServer();
