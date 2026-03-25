const express = require('express');
const dbReady = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

const RX_SELECT = `
  SELECT p.*,
         up.name  AS patient_name,
         ud.name  AS doctor_name,
         d.specialty
  FROM prescriptions p
  JOIN users   up ON up.id = p.patient_id
  JOIN doctors d  ON d.id  = p.doctor_id
  JOIN users   ud ON ud.id = d.user_id
`;

// GET /api/prescriptions  – patients see their own; doctors see ones they issued
router.get('/', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    let sql = RX_SELECT + ' WHERE ';
    const params = [];

    if (req.user.role === 'patient') {
      sql += 'p.patient_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'doctor') {
      const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id);
      if (!doc) return res.json([]);
      sql += 'p.doctor_id = ?';
      params.push(doc.id);
    } else {
      sql += '1=1';
    }

    sql += ' ORDER BY p.issued_at DESC';
    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/prescriptions/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const rx = db.prepare(RX_SELECT + ' WHERE p.id = ?').get(req.params.id);
    if (!rx) return res.status(404).json({ message: 'Prescription not found.' });

    const doc = req.user.role === 'doctor'
      ? db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id)
      : null;

    if (req.user.role === 'patient' && rx.patient_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });
    if (req.user.role === 'doctor' && (!doc || rx.doctor_id !== doc.id))
      return res.status(403).json({ message: 'Access denied.' });

    res.json(rx);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/prescriptions  – doctors create prescriptions
router.post('/', authenticate, requireRole('doctor'), async (req, res) => {
  try {
    const { consultation_id, patient_id, medication, dosage, frequency, duration, instructions } = req.body;

    if (!patient_id || !medication || !dosage || !frequency || !duration)
      return res.status(400).json({ message: 'patient_id, medication, dosage, frequency, and duration are required.' });

    const db = await dbReady;
    const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id);
    if (!doc) return res.status(400).json({ message: 'Doctor profile not found.' });

    const patient = db.prepare('SELECT id FROM users WHERE id = ? AND role = ?').get(patient_id, 'patient');
    if (!patient) return res.status(404).json({ message: 'Patient not found.' });

    const result = db.prepare(`
      INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, medication, dosage, frequency, duration, instructions)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(consultation_id || null, patient_id, doc.id, medication, dosage, frequency, duration, instructions || null);

    res.status(201).json(db.prepare(RX_SELECT + ' WHERE p.id = ?').get(result.lastInsertRowid));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
