const { getDbConnection } = require('../config/db');

class TelegramUserModel {
  static async findByChatId(chatId) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT tu.*, s.name, s.email, s.branch, s.year, s.section, s.role 
       FROM telegram_users tu
       JOIN students s ON tu.student_id = s.student_id
       WHERE tu.telegram_chat_id = ?`,
      [chatId]
    );
    return rows[0] || null;
  }

  static async register({ studentId, chatId, username }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO telegram_users (student_id, telegram_chat_id, telegram_username)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE student_id = VALUES(student_id), telegram_username = VALUES(telegram_username)`,
      [studentId, chatId, username || null]
    );
    return result.insertId;
  }

  static async getAllUsers() {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT tu.*, s.name, s.email, s.branch, s.year, s.section, s.role
       FROM telegram_users tu
       JOIN students s ON tu.student_id = s.student_id`
    );
    return rows;
  }

  static async getUsersByClass({ branch, year, section }) {
    const db = await getDbConnection();
    let query = `
      SELECT tu.*, s.name, s.email, s.branch, s.year, s.section, s.role
      FROM telegram_users tu
      JOIN students s ON tu.student_id = s.student_id
      WHERE 1=1`;
    let params = [];

    if (branch && branch !== 'ALL') {
      query += " AND s.branch = ?";
      params.push(branch);
    }
    if (year && year !== 'ALL') {
      query += " AND s.year = ?";
      params.push(year);
    }
    if (section && section !== 'ALL') {
      query += " AND s.section = ?";
      params.push(section);
    }

    const [rows] = await db.query(query, params);
    return rows;
  }

  static async deleteUserByChatId(chatId) {
    const db = await getDbConnection();
    const [result] = await db.query("DELETE FROM telegram_users WHERE telegram_chat_id = ?", [chatId]);
    return result.affectedRows > 0;
  }
}

module.exports = TelegramUserModel;
