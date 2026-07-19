const { getDbConnection } = require('../config/db');

class StudentModel {
  static async findByEmail(email) {
    const db = await getDbConnection();
    const [rows] = await db.query('SELECT * FROM students WHERE email = ?', [email]);
    return rows[0] || null;
  }

  static async findById(studentId) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      'SELECT student_id, name, email, branch, year, section, role FROM students WHERE student_id = ?',
      [studentId]
    );
    return rows[0] || null;
  }

  static async create({ name, email, hashedPassword, branch, year, section }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO students (name, email, password, branch, year, section, role)
       VALUES (?, ?, ?, ?, ?, ?, 'student')`,
      [name, email, hashedPassword, branch, year, section]
    );
    return result.insertId;
  }

  static async updateProfile(studentId, { name, branch, year, section }) {
    const db = await getDbConnection();
    await db.query(
      `UPDATE students 
       SET name = ?, branch = ?, year = ?, section = ? 
       WHERE student_id = ?`,
      [name, branch, year, section, studentId]
    );
  }

  static async updateRole(studentId, role) {
    const db = await getDbConnection();
    await db.query('UPDATE students SET role = ? WHERE student_id = ?', [role, studentId]);
  }

  static async getLeaderRequestStatus(studentId) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT id, student_id, status
       FROM leader_requests
       WHERE student_id = ?
       ORDER BY id DESC
       LIMIT 1`,
      [studentId]
    );
    return rows[0] || null;
  }

  static async createLeaderRequest(studentId) {
    const db = await getDbConnection();
    const [result] = await db.query(
      "INSERT INTO leader_requests (student_id, status) VALUES (?, 'Pending')",
      [studentId]
    );
    return result.insertId;
  }

  static async hasPendingLeaderRequest(studentId) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      "SELECT id FROM leader_requests WHERE student_id = ? AND status = 'Pending'",
      [studentId]
    );
    return rows.length > 0;
  }

  static async getAllLeaderRequests() {
    const db = await getDbConnection();
    const [rows] = await db.query(`
      SELECT lr.*, s.name, s.email, s.branch, s.year, s.section 
      FROM leader_requests lr
      JOIN students s ON lr.student_id = s.student_id
      ORDER BY lr.id DESC
    `);
    return rows;
  }

  static async getLeaderRequestById(id) {
    const db = await getDbConnection();
    const [rows] = await db.query("SELECT * FROM leader_requests WHERE id = ?", [id]);
    return rows[0] || null;
  }

  static async updateLeaderRequestStatus(id, status) {
    const db = await getDbConnection();
    await db.query("UPDATE leader_requests SET status = ? WHERE id = ?", [status, id]);
  }
}

module.exports = StudentModel;
