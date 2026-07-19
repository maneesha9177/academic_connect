require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const fs = require('fs');

const dbPath = path.join(__dirname, 'timetable.db');
const useMysql = process.env.DATABASE_TYPE === 'mysql';

let mysqlPool = null;

function getMysqlPool() {
  if (!mysqlPool) {
    mysqlPool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'smart_timetable',
      port: parseInt(process.env.DB_PORT || '3306', 10),
      multipleStatements: true
    });
  }
  return mysqlPool;
}

class MysqlConnectionWrapper {
  constructor(connection) {
    this.connection = connection;
  }

  translateQuery(sql) {
    let translated = sql;
    // 1. Translate INSERT OR IGNORE -> INSERT IGNORE
    translated = translated.replace(/INSERT\s+OR\s+IGNORE/ig, 'INSERT IGNORE');
    // 2. Translate INSERT OR REPLACE -> REPLACE
    translated = translated.replace(/INSERT\s+OR\s+REPLACE/ig, 'REPLACE');
    // 3. Translate datetime('now', '-2 days') -> DATE_SUB(NOW(), INTERVAL 2 DAY)
    translated = translated.replace(/datetime\('now',\s*'-2 days'\)/ig, 'DATE_SUB(NOW(), INTERVAL 2 DAY)');
    // 4. Translate datetime('now') -> NOW()
    translated = translated.replace(/datetime\('now'\)/ig, 'NOW()');
    return translated;
  }

  async get(query, params = []) {
    const translated = this.translateQuery(query);
    const [rows] = await this.connection.query(translated, params);
    return rows[0] || null;
  }

  async all(query, params = []) {
    const translated = this.translateQuery(query);
    const [rows] = await this.connection.query(translated, params);
    return rows;
  }

  async run(query, params = []) {
    const translated = this.translateQuery(query);
    const [result] = await this.connection.query(translated, params);
    return {
      lastID: result.insertId,
      changes: result.affectedRows
    };
  }

  async exec(query) {
    const translated = this.translateQuery(query);
    await this.connection.query(translated);
  }

  async query(query, params = []) {
    const translated = this.translateQuery(query);
    const [rows, fields] = await this.connection.query(translated, params);
    return [rows, fields];
  }

  async close() {
    this.connection.release();
  }
}

class SqliteConnectionWrapper {
  constructor(db) {
    this.db = db;
  }

  async get(query, params = []) {
    return await this.db.get(query, params);
  }

  async all(query, params = []) {
    return await this.db.all(query, params);
  }

  async run(query, params = []) {
    return await this.db.run(query, params);
  }

  async exec(query) {
    return await this.db.exec(query);
  }

  async query(query, params = []) {
    const sql = query.trim().toUpperCase();
    if (sql.startsWith('SELECT') || sql.startsWith('SHOW') || sql.startsWith('DESCRIBE')) {
      const rows = await this.db.all(query, params);
      return [rows, []];
    } else {
      const result = await this.db.run(query, params);
      return [{
        insertId: result.lastID,
        affectedRows: result.changes
      }, []];
    }
  }

  async close() {
    await this.db.close();
  }
}

async function getDbConnection() {
  if (useMysql) {
    const pool = getMysqlPool();
    const conn = await pool.getConnection();
    return new MysqlConnectionWrapper(conn);
  } else {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database
    });
    return new SqliteConnectionWrapper(db);
  }
}

async function initDb() {
  if (useMysql) {
    // Connect to MySQL server first (without database target) to bootstrap database
    const tempConnection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      port: parseInt(process.env.DB_PORT || '3306', 10)
    });

    const dbName = process.env.DB_NAME || 'smart_timetable';
    await tempConnection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
    await tempConnection.end();

    const db = await getDbConnection();
    try {
      console.log(`Connecting to MySQL database: ${dbName}...`);
      const schemaPath = path.join(__dirname, 'schema.sql');
      if (fs.existsSync(schemaPath)) {
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        await db.exec(schemaSql);
        console.log('MySQL Schema initialized successfully.');
      } else {
        console.warn('WARNING: schema.sql not found. Skipping schema execution.');
      }

      // Bootstrap admin
      const adminEmail = process.env.ADMIN_EMAIL || 'admin.edusys@gmail.com';
      const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';

      const adminExists = await db.get('SELECT * FROM students WHERE email = ?', [adminEmail]);
      if (!adminExists) {
        const hashedAdminPassword = bcrypt.hashSync(adminPassword, 10);
        await db.run(
          `INSERT INTO students (name, email, password, branch, year, section, role)
           VALUES (?, ?, ?, 'AI&DS', 'ALL', 'ALL', 'admin')`,
          ['AI&DS Administrator', adminEmail, hashedAdminPassword]
        );
        console.log(`Admin account created: ${adminEmail}`);
      }
      // Dynamic alters and cleanup for MySQL
      try {
        await db.run('ALTER TABLE materials ADD COLUMN due_date DATE DEFAULT NULL');
      } catch (e) {
        // ignore duplicate column errors
      }
      try {
        await db.run('ALTER TABLE announcements ADD COLUMN due_date DATE DEFAULT NULL');
      } catch (e) {
        // ignore duplicate column errors
      }
      try {
        await db.run("DELETE FROM timetable WHERE year = 'ALL' OR section = 'ALL' OR branch = 'ALL'");
        await db.run("DELETE FROM timetable_images WHERE year = 'ALL' OR section = 'ALL' OR branch = 'ALL'");
      } catch (e) {
        // ignore cleanup errors
      }
      await bootstrapFolders(db);
    } catch (err) {
      console.error('Error executing schema.sql:', err.message);
      throw err;
    } finally {
      await db.close();
    }
  } else {
    // SQLite Initialization
    const db = await getDbConnection();

    // Enable foreign keys
    await db.exec('PRAGMA foreign_keys = ON');

    // Create Tables
    await db.exec(`
      CREATE TABLE IF NOT EXISTS students (
        student_id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        roll_number TEXT UNIQUE,
        password TEXT NOT NULL,
        branch TEXT,
        year TEXT,
        section TEXT,
        role TEXT NOT NULL DEFAULT 'student'
      )
    `);

    // Dynamic schema update: ensure roll_number column exists in students
    try {
      await db.exec('ALTER TABLE students ADD COLUMN roll_number TEXT');
      // Create a unique index for roll_number if not already unique
      await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_students_roll_number ON students (roll_number)');
      console.log('Successfully altered students table to add roll_number column.');
    } catch (e) {
      if (!e.message.includes('duplicate column name') && !e.message.includes('already exists')) {
        console.warn('Altering students table warning:', e.message);
      }
    }

    // Dynamic schema update: ensure due_date column exists in materials
    try {
      await db.exec('ALTER TABLE materials ADD COLUMN due_date TEXT');
      console.log('Successfully altered materials table to add due_date column.');
    } catch (e) {
      if (!e.message.includes('duplicate column name')) {
        console.warn('Altering materials table warning:', e.message);
      }
    }

    // Dynamic schema update: ensure due_date column exists in announcements
    try {
      await db.exec('ALTER TABLE announcements ADD COLUMN due_date TEXT');
      console.log('Successfully altered announcements table to add due_date column.');
    } catch (e) {
      if (!e.message.includes('duplicate column name')) {
        console.warn('Altering announcements table warning:', e.message);
      }
    }

    // Clean up old ALL timetable rows and timetable images
    try {
      const del1 = await db.run("DELETE FROM timetable WHERE year = 'ALL' OR section = 'ALL' OR branch = 'ALL'");
      const del2 = await db.run("DELETE FROM timetable_images WHERE year = 'ALL' OR section = 'ALL' OR branch = 'ALL'");
      if (del1.changes > 0 || del2.changes > 0) {
        console.log(`Cleaned up demo/ALL records: ${del1.changes} timetable slots, ${del2.changes} images.`);
      }
    } catch (e) {
      console.warn('Database cleanup warning:', e.message);
    }

    await db.exec(`
      CREATE TABLE IF NOT EXISTS timetable (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        branch TEXT NOT NULL,
        year TEXT NOT NULL,
        section TEXT NOT NULL,
        day TEXT NOT NULL,
        subject TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        faculty TEXT NOT NULL,
        UNIQUE(branch, year, section, day, start_time, subject)
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        branch TEXT,
        year TEXT,
        section TEXT,
        created_by TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS leader_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        branch TEXT,
        year TEXT,
        section TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS trigger_history (
        trigger_key TEXT PRIMARY KEY,
        triggered_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS materials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT NOT NULL,
        title TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        branch TEXT NOT NULL,
        year TEXT NOT NULL,
        section TEXT NOT NULL,
        uploaded_by TEXT NOT NULL,
        uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS timetable_images (
        branch TEXT NOT NULL,
        year TEXT NOT NULL,
        section TEXT NOT NULL,
        image_path TEXT NOT NULL,
        uploaded_by TEXT NOT NULL,
        uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (branch, year, section)
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS telegram_users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        telegram_chat_id TEXT UNIQUE NOT NULL,
        telegram_username TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS telegram_subscribers (
        telegram_chat_id TEXT PRIMARY KEY,
        roll_number TEXT NOT NULL,
        student_name TEXT NOT NULL,
        branch TEXT,
        year TEXT,
        section TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT NOT NULL,
        title TEXT NOT NULL,
        due_date DATE NOT NULL,
        branch TEXT NOT NULL,
        year TEXT NOT NULL,
        section TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL,
        subject TEXT NOT NULL,
        percentage DECIMAL(5,2) NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(student_id, subject),
        FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
      )
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS exams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject TEXT NOT NULL,
        exam_date DATE NOT NULL,
        time TEXT NOT NULL,
        room TEXT NOT NULL,
        branch TEXT NOT NULL,
        year TEXT NOT NULL,
        section TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Bootstrap: one admin account
    const adminEmail = process.env.ADMIN_EMAIL || 'admin.edusys@gmail.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';

    await db.run("UPDATE students SET email = ? WHERE email = 'admin@cse.edu'", [adminEmail]);
    await db.run("UPDATE students SET branch = 'AI&DS', name = 'AI&DS Administrator' WHERE role = 'admin'");

    const adminExists = await db.get('SELECT * FROM students WHERE email = ?', [adminEmail]);
    if (!adminExists) {
      const hashedAdminPassword = bcrypt.hashSync(adminPassword, 10);
      await db.run(
        `INSERT INTO students (name, email, password, branch, year, section, role)
         VALUES (?, ?, ?, 'AI&DS', 'ALL', 'ALL', 'admin')`,
        ['AI&DS Administrator', adminEmail, hashedAdminPassword]
      );
      console.log(`Admin account created: ${adminEmail}`);
    }

    await bootstrapFolders(db);
    console.log(`Database ready at ${dbPath}`);
    await db.close();
  }
}

async function bootstrapFolders(db) {
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL
      )
    `);
  } catch (e) {
    // Ignore MySQL syntax mismatch, since MySQL is managed by schema.sql
  }

  try {
    const fCount = await db.get("SELECT COUNT(*) AS count FROM folders");
    if (fCount && fCount.count === 0) {
      const defaultSubjects = [
        'Mathematics', 'Data Structures', 'Digital Logic', 'Physics Lab',
        'English', 'Computer Networks', 'Computer Networks Lab', 'Environmental Studies', 'Seminar / Free Slot'
      ];
      for (const sub of defaultSubjects) {
        try {
          await db.run("INSERT OR IGNORE INTO folders (name) VALUES (?)", [sub]);
        } catch (err) {
          await db.run("INSERT IGNORE INTO folders (name) VALUES (?)", [sub]);
        }
      }
      console.log('[db] Bootstrapped default folders in database.');
    }
  } catch (err) {
    console.error('Failed to bootstrap folders:', err.message);
  }
}

module.exports = {
  getDbConnection,
  initDb
};
