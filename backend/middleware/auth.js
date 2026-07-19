const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'timetable_secure_token_key_12345!@#$';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required. Please log in.' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Session expired. Please log in again.' });
    }
    req.user = user;
    next();
  });
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden. Administrative access required.' });
  }
  next();
}

function requireLeaderOrAdmin(req, res, next) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'class_leader')) {
    return res.status(403).json({ error: 'Forbidden. Class representative or administrative access required.' });
  }
  next();
}

module.exports = {
  authenticateToken,
  requireAdmin,
  requireLeaderOrAdmin
};
