const { getDbConnection } = require('../config/db');

class ExamModel {
  static async getExams({ branch, year, section }) {
    const db = await getDbConnection();
    let query = "SELECT * FROM exams WHERE 1=1";
    let params = [];

    if (branch && branch !== 'ALL') {
      query += " AND branch = ?";
      params.push(branch);
    }
    if (year && year !== 'ALL') {
      query += " AND year = ?";
      params.push(year);
    }
    if (section && section !== 'ALL') {
      query += " AND section = ?";
      params.push(section);
    }

    query += " ORDER BY exam_date ASC, time ASC";

    const [rows] = await db.query(query, params);
    return rows;
  }

  static async addExam({ subject, exam_date, time, room, branch, year, section }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO exams (subject, exam_date, time, room, branch, year, section)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [subject, exam_date, time, room, branch, year, section]
    );
    return result.insertId;
  }

  static async getExamsScheduledForTomorrow() {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT * FROM exams 
       WHERE exam_date = CURDATE() + INTERVAL 1 DAY`
    );
    return rows;
  }
}

module.exports = ExamModel;
