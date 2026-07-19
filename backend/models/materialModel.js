const { getDbConnection } = require('../config/db');

class MaterialModel {
  static async getMaterials({ branch, year, section }) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT * FROM materials 
       WHERE branch = ? AND year = ? AND section = ? 
       ORDER BY id DESC`,
      [branch, year, section]
    );
    return rows;
  }

  static async getMaterialById(id) {
    const db = await getDbConnection();
    const [rows] = await db.query("SELECT * FROM materials WHERE id = ?", [id]);
    return rows[0] || null;
  }

  static async addMaterial({ subject, title, filePath, fileName, branch, year, section, uploadedBy }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO materials (subject, title, file_path, file_name, branch, year, section, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [subject, title, filePath, fileName, branch, year, section, uploadedBy]
    );
    return result.insertId;
  }

  static async deleteMaterial(id) {
    const db = await getDbConnection();
    const [result] = await db.query("DELETE FROM materials WHERE id = ?", [id]);
    return result.affectedRows > 0;
  }
}

module.exports = MaterialModel;
