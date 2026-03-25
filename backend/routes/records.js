const express = require('express');
const dbReady = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

const RECORD_SELECT = `
  SELECT r.*, u.name AS doctor_name
  FROM medical_records r
  LEFT JOIN users u ON u.id = r.doctor_id
`;

// GET /api/records
router.get('/', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    let sql = RECORD_SELECT + ' WHERE ';
    const params = [];

    if (req.user.role === 'patient') {
      sql += 'r.patient_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'doctor') {
      sql += 'r.doctor_id = ?';
      params.push(req.user.id);
    } else {
      sql += '1=1';
    }

    sql += ' ORDER BY r.created_at DESC';
    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/records/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const record = db.prepare(RECORD_SELECT + ' WHERE r.id = ?').get(req.params.id);
    if (!record) return res.status(404).json({ message: 'Record not found.' });
    if (req.user.role === 'patient' && record.patient_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });
    res.json(record);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/records  – doctors create records
router.post('/', authenticate, requireRole('doctor'), async (req, res) => {
  try {
    const { patient_id, record_type, title, content } = req.body;
    if (!patient_id || !record_type || !title)
      return res.status(400).json({ message: 'patient_id, record_type, and title are required.' });

    const db = await dbReady;
    const patient = db.prepare('SELECT id FROM users WHERE id = ? AND role = ?').get(patient_id, 'patient');
    if (!patient) return res.status(404).json({ message: 'Patient not found.' });

    const result = db.prepare(
      'INSERT INTO medical_records (patient_id, doctor_id, record_type, title, content) VALUES (?, ?, ?, ?, ?)'
    ).run(patient_id, req.user.id, record_type, title, content ? JSON.stringify(content) : null);

    res.status(201).json(db.prepare(RECORD_SELECT + ' WHERE r.id = ?').get(result.lastInsertRowid));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
