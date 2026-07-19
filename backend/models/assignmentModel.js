const { getDbConnection } = require('../config/db');

class AssignmentModel {
  static async getAssignments({ branch, year, section }) {
    const db = await getDbConnection();
    let query = "SELECT * FROM assignments WHERE 1=1";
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

    query += " ORDER BY due_date ASC";

    const [rows] = await db.query(query, params);
    return rows;
  }

  static async addAssignment({ subject, title, due_date, branch, year, section }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO assignments (subject, title, due_date, branch, year, section)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [subject, title, due_date, branch, year, section]
    );
    return result.insertId;
  }

  static async getAssignmentsDueTomorrow() {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT * FROM assignments 
       WHERE due_date = CURDATE() + INTERVAL 1 DAY`
    );
    return rows;
  }
}

module.exports = AssignmentModel;
