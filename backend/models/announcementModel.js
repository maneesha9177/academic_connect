const { getDbConnection } = require('../config/db');

class AnnouncementModel {
  static async getAnnouncements({ branch, year, section }) {
    const db = await getDbConnection();
    let query;
    let params = [];

    if (branch && year && section) {
      query = `SELECT * FROM announcements 
               WHERE (branch = ? AND year = ? AND section = ?) 
                  OR (branch = 'ALL' OR branch IS NULL) 
               ORDER BY id DESC`;
      params = [branch, year, section];
    } else {
      query = "SELECT * FROM announcements ORDER BY id DESC";
    }

    const [rows] = await db.query(query, params);
    return rows;
  }

  static async getAnnouncementById(id) {
    const db = await getDbConnection();
    const [rows] = await db.query("SELECT * FROM announcements WHERE id = ?", [id]);
    return rows[0] || null;
  }

  static async createAnnouncement({ title, message, branch, year, section, created_by }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO announcements (title, message, branch, year, section, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [title, message, branch, year, section, created_by]
    );
    return result.insertId;
  }

  static async deleteAnnouncement(id) {
    const db = await getDbConnection();
    const [result] = await db.query("DELETE FROM announcements WHERE id = ?", [id]);
    return result.affectedRows > 0;
  }

  static async logNotification({ type, title, message, branch, year, section }) {
    const db = await getDbConnection();
    const [result] = await db.query(
      `INSERT INTO notifications (type, title, message, branch, year, section)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [type, title, message, branch, year, section]
    );
    return result.insertId;
  }

  static async getNotificationsHistory({ branch, year, section }) {
    const db = await getDbConnection();
    const [rows] = await db.query(
      `SELECT * FROM notifications 
       WHERE (branch = ? AND year = ? AND section = ?) 
          OR (branch = 'ALL' OR branch IS NULL)
       ORDER BY id DESC LIMIT 50`,
      [branch, year, section]
    );
    return rows;
  }

  static async checkTriggerHistory(key) {
    const db = await getDbConnection();
    const [rows] = await db.query("SELECT * FROM trigger_history WHERE trigger_key = ?", [key]);
    return rows.length > 0;
  }

  static async insertTriggerHistory(key) {
    const db = await getDbConnection();
    await db.query("INSERT INTO trigger_history (trigger_key) VALUES (?) ON DUPLICATE KEY UPDATE trigger_key = trigger_key", [key]);
  }

  static async clearSimulatedTriggers() {
    const db = await getDbConnection();
    await db.query("DELETE FROM trigger_history WHERE trigger_key LIKE 'sim_%'");
  }
}

module.exports = AnnouncementModel;
