const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-timetable-db-'));
const dbPath = path.join(tempDir, 'timetable.db');
process.env.SQLITE_DB_PATH = dbPath;

const { getDbConnection, initDb } = require('../db');

test('SQLite initialization adds due_date to fresh and pre-existing tables', async () => {
  try {
    const legacyDb = await open({ filename: dbPath, driver: sqlite3.Database });
    await legacyDb.exec(`
      CREATE TABLE announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        branch TEXT,
        year TEXT,
        section TEXT,
        created_by TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE materials (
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
      );
    `);
    await legacyDb.close();

    await initDb();

    const db = await getDbConnection();
    try {
      const announcementColumns = await db.all('PRAGMA table_info(announcements)');
      const materialColumns = await db.all('PRAGMA table_info(materials)');
      assert.ok(announcementColumns.some(column => column.name === 'due_date'));
      assert.ok(materialColumns.some(column => column.name === 'due_date'));

      await db.run(
        `INSERT INTO announcements (title, message, created_by, due_date)
         VALUES (?, ?, ?, ?)`,
        ['Test notice', 'Saved notice', 'Test admin', '2026-12-10']
      );
      await db.run(
        `INSERT INTO materials
         (subject, title, file_path, file_name, branch, year, section, uploaded_by, due_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['Math', 'Test notes', '/uploads/test.pdf', 'test.pdf', 'AI&DS', '3rd', 'A', 'Test admin', '2026-12-10']
      );
      assert.equal((await db.get('SELECT due_date FROM announcements WHERE title = ?', ['Test notice'])).due_date, '2026-12-10');
      assert.equal((await db.get('SELECT due_date FROM materials WHERE title = ?', ['Test notes'])).due_date, '2026-12-10');
    } finally {
      await db.close();
    }

    await initDb();
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
