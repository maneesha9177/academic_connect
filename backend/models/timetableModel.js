const { getDbConnection } = require('../config/db');

class TimetableModel {
  static async getTimetable({ branch, year, section, day }) {
    const db = await getDbConnection();
    let query = "SELECT * FROM timetable WHERE 1=1";
    let params = [];

    if (branch && branch !== 'ALL') {
      query += " AND branch = ?";
      params.push(branch);
    }
    if (year) {
      if (year === 'ALL') {
        query += " AND year = 'ALL'";
      } else {
        query += " AND (year = ? OR year = 'ALL')";
        params.push(year);
      }
    }
    if (section) {
      if (section === 'ALL') {
        query += " AND section = 'ALL'";
      } else {
        query += " AND (section = ? OR section = 'ALL')";
        params.push(section);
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
      WHEN 'Saturday' THEN 6
      ELSE 7 END, start_time ASC`;

    const [rows] = await db.query(query, params);

    // Deduplicate slots: prioritize specific year/section over 'ALL' for the same day and start_time
    const uniqueSlots = {};
    for (const slot of rows) {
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

    return deduplicatedList;
  }

  static async getClassById(classId) {
    const db = await getDbConnection();
    const [rows] = await db.query("SELECT * FROM timetable WHERE id = ?", [classId]);
    return rows[0] || null;
  }

  static async checkOverlap({ branch, year, section, day, start_time, end_time, excludeId }) {
    const db = await getDbConnection();
    let query = `
      SELECT * FROM timetable 
      WHERE branch = ? AND year = ? AND section = ? AND day = ?
        AND start_time < ? AND end_time > ?`;
    let params = [branch, year, section, day, end_time, start_time];

    if (excludeId) {
      query += " AND id != ?";
      params.push(excludeId);
    }

    const [rows] = await db.query(query, params);
    return rows[0] || null;
  }

  static async addClass({ branch, year, section, day, subject, start_time, end_time, faculty }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO timetable (branch, year, section, day, subject, start_time, end_time, faculty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [branch, year, section, day, subject, start_time, end_time, faculty]
    );
    return result.insertId;
  }

  static async updateClass(classId, { branch, year, section, day, subject, start_time, end_time, faculty }) {
    const db = await getDbConnection();
    await db.query(
      `UPDATE timetable 
       SET branch = ?, year = ?, section = ?, day = ?, subject = ?, start_time = ?, end_time = ?, faculty = ?
       WHERE id = ?`,
      [branch, year, section, day, subject, start_time, end_time, faculty, classId]
    );
  }

  static async deleteClass(classId) {
    const db = await getDbConnection();
    const [result] = await db.query("DELETE FROM timetable WHERE id = ?", [classId]);
    return result.affectedRows > 0;
  }

  static async deleteTimetableForSection({ branch, year, section }) {
    const db = await getDbConnection();
    await db.query(
      'DELETE FROM timetable WHERE branch = ? AND year = ? AND section = ?',
      [branch, year, section]
    );
  }

  static async addTimetableImage({ branch, year, section, imagePath, uploadedBy }) {
    const db = await getDbConnection();
    await db.query(
      `INSERT INTO timetable_images (branch, year, section, image_path, uploaded_by)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE image_path = VALUES(image_path), uploaded_by = VALUES(uploaded_by)`,
      [branch, year, section, imagePath, uploadedBy]
    );
  }

  static async getTimetableImage({ branch, year, section }) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT * FROM timetable_images 
       WHERE branch = ? AND (year = ? OR year = 'ALL') AND (section = ? OR section = 'ALL') 
       ORDER BY CASE WHEN year = 'ALL' THEN 2 ELSE 1 END LIMIT 1`,
      [branch, year, section]
    );
    return rows[0] || null;
  }

  static async getClassesStartingAt(timeString, day) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      'SELECT * FROM timetable WHERE day = ? AND start_time = ?',
      [day, timeString]
    );
    return rows;
  }
}

module.exports = TimetableModel;
