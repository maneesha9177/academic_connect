const { getDbConnection } = require('../config/db');

class AttendanceModel {
  static async getAttendanceByStudentId(studentId) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      "SELECT * FROM attendance WHERE student_id = ? ORDER BY subject ASC",
      [studentId]
    );
    return rows;
  }

  static async upsertAttendance({ studentId, subject, percentage }) {
    const db = await getDbConnection();
    await db.query(
      `INSERT INTO attendance (student_id, subject, percentage)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE percentage = VALUES(percentage)`,
      [studentId, subject, percentage]
    );
  }
}

module.exports = AttendanceModel;
