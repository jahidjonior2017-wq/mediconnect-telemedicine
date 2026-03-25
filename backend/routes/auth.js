const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const dbReady = require('../db');
const { authenticate, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

const sign = (user) =>
  jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role = 'patient', phone, dob } = req.body;

    if (!name || !email || !password)
      return res.status(400).json({ message: 'name, email, and password are required.' });

    if (password.length < 6)
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });

    if (!['patient', 'doctor'].includes(role))
      return res.status(400).json({ message: 'Role must be patient or doctor.' });

    const db = await dbReady;
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) return res.status(409).json({ message: 'Email already registered.' });

    const password_hash = bcrypt.hashSync(password, 10);
    const result = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, phone, dob) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(name, email, password_hash, role, phone || null, dob || null);

    const user = db.prepare('SELECT id, name, email, role, phone, dob, created_at FROM users WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ token: sign(user), user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ message: 'email and password are required.' });

    const db = await dbReady;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !bcrypt.compareSync(password, user.password_hash))
      return res.status(401).json({ message: 'Invalid email or password.' });

    const { password_hash, ...safe } = user;
    res.json({ token: sign(safe), user: safe });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const user = db.prepare('SELECT id, name, email, role, phone, dob, created_at FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    // If doctor, include profile
    if (user.role === 'doctor') {
      const profile = db.prepare('SELECT * FROM doctors WHERE user_id = ?').get(user.id);
      return res.json({ ...user, doctorProfile: profile || null });
    }
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/auth/me  – update profile
router.patch('/me', authenticate, async (req, res) => {
  try {
    const { name, phone, dob } = req.body;
    const db = await dbReady;
    db.prepare('UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), dob = COALESCE(?, dob), updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(name || null, phone || null, dob || null, req.user.id);
    const updated = db.prepare('SELECT id, name, email, role, phone, dob FROM users WHERE id = ?').get(req.user.id);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
