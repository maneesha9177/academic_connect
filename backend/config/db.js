const db = require('../db');

module.exports = {
  getDbConnection: db.getDbConnection,
  initDb: db.initDb
};
