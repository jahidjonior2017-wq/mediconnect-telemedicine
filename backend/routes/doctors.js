const express = require('express');
const dbReady = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Helper: join doctor profile with user info
const DOCTOR_SELECT = `
  SELECT d.id, d.user_id, u.name, u.email, u.phone,
         d.specialty, d.rating, d.reviews_count, d.is_available,
         d.wait_time, d.fee, d.avatar, d.color, d.bio
  FROM doctors d
  JOIN users u ON u.id = d.user_id
`;

// GET /api/doctors?specialty=&available=
router.get('/', async (req, res) => {
  try {
    const { specialty, available } = req.query;
    let sql = DOCTOR_SELECT + ' WHERE 1=1';
    const params = [];

    if (specialty && specialty !== 'All') {
      sql += ' AND d.specialty = ?';
      params.push(specialty);
    }
    if (available === 'true') {
      sql += ' AND d.is_available = 1';
    }
    sql += ' ORDER BY d.rating DESC';

    const db = await dbReady;
    const doctors = db.prepare(sql).all(...params);
    res.json(doctors);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/doctors/specialties
router.get('/specialties', async (req, res) => {
  try {
    const db = await dbReady;
    const rows = db.prepare('SELECT DISTINCT specialty FROM doctors ORDER BY specialty').all();
    res.json(['All', ...rows.map((r) => r.specialty)]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/doctors/:id
router.get('/:id', async (req, res) => {
  try {
    const db = await dbReady;
    const doc = db.prepare(DOCTOR_SELECT + ' WHERE d.id = ?').get(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Doctor not found.' });
    res.json(doc);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/doctors/:id/availability  – doctor can toggle own availability
router.patch('/:id/availability', authenticate, requireRole('doctor'), async (req, res) => {
  try {
    const db = await dbReady;
    const doc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Doctor not found.' });
    if (doc.user_id !== req.user.id)
      return res.status(403).json({ message: 'You can only update your own availability.' });

    const { is_available } = req.body;
    if (typeof is_available === 'undefined')
      return res.status(400).json({ message: 'is_available is required.' });

    db.prepare('UPDATE doctors SET is_available = ? WHERE id = ?').run(is_available ? 1 : 0, doc.id);
    res.json({ message: 'Availability updated.', is_available: !!is_available });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/doctors/:id/appointments  – get a doctor's appointments (auth required)
router.get('/:id/appointments', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const doc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Doctor not found.' });

    // Doctors can only see their own; patients can't access this route
    if (req.user.role === 'doctor' && doc.user_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });

    const { status } = req.query;
    let sql = `
      SELECT a.*, u.name AS patient_name, u.email AS patient_email
      FROM appointments a
      JOIN users u ON u.id = a.patient_id
      WHERE a.doctor_id = ?
    `;
    const params = [doc.id];
    if (status) { sql += ' AND a.status = ?'; params.push(status); }
    sql += ' ORDER BY a.scheduled_at DESC';

    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
