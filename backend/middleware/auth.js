const jwt = require('jsonwebtoken');
const dbReady = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'mediconnect_secret_key_2026';

/**
 * Verify JWT and attach user to req.user.
 */
const authenticate = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token provided.' });
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = await dbReady;
    const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(payload.id);
    if (!user) return res.status(401).json({ message: 'User not found.' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token.' });
  }
};

/**
 * Role guard factory.  Usage: requireRole('doctor')
 */
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ message: 'Not authenticated.' });
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: `Access restricted to: ${roles.join(', ')}.` });
  }
  next();
};

module.exports = { authenticate, requireRole, JWT_SECRET };
