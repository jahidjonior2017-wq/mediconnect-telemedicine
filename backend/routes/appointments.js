const express = require('express');
const dbReady = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

const APPT_SELECT = `
  SELECT a.*,
         up.name  AS patient_name,
         up.email AS patient_email,
         ud.name  AS doctor_name,
         d.specialty, d.avatar, d.color
  FROM appointments a
  JOIN users   up ON up.id = a.patient_id
  JOIN doctors d  ON d.id  = a.doctor_id
  JOIN users   ud ON ud.id = d.user_id
`;

// GET /api/appointments  – patients see their own; doctors see theirs
router.get('/', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const { status } = req.query;
    let sql = APPT_SELECT + ' WHERE ';
    const params = [];

    if (req.user.role === 'patient') {
      sql += 'a.patient_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'doctor') {
      const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id);
      if (!doc) return res.json([]);
      sql += 'a.doctor_id = ?';
      params.push(doc.id);
    } else {
      sql += '1=1'; // admin sees all
    }

    if (status) { sql += ' AND a.status = ?'; params.push(status); }
    sql += ' ORDER BY a.scheduled_at DESC';

    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/appointments/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const appt = db.prepare(APPT_SELECT + ' WHERE a.id = ?').get(req.params.id);
    if (!appt) return res.status(404).json({ message: 'Appointment not found.' });

    // Ownership check
    const doc = req.user.role === 'doctor'
      ? db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id)
      : null;

    if (req.user.role === 'patient' && appt.patient_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });
    if (req.user.role === 'doctor' && (!doc || appt.doctor_id !== doc.id))
      return res.status(403).json({ message: 'Access denied.' });

    res.json(appt);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/appointments  – patients book appointments
router.post('/', authenticate, requireRole('patient'), async (req, res) => {
  try {
    const { doctor_id, scheduled_at, reason } = req.body;
    if (!doctor_id || !scheduled_at)
      return res.status(400).json({ message: 'doctor_id and scheduled_at are required.' });

    const db = await dbReady;
    const doc = db.prepare('SELECT id FROM doctors WHERE id = ?').get(doctor_id);
    if (!doc) return res.status(404).json({ message: 'Doctor not found.' });

    const result = db.prepare(
      'INSERT INTO appointments (patient_id, doctor_id, scheduled_at, reason) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, doctor_id, scheduled_at, reason || null);

    const appt = db.prepare(APPT_SELECT + ' WHERE a.id = ?').get(result.lastInsertRowid);
    res.status(201).json(appt);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/appointments/:id  – update status or notes
router.patch('/:id', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id);
    if (!appt) return res.status(404).json({ message: 'Appointment not found.' });

    const doc = req.user.role === 'doctor'
      ? db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id)
      : null;

    if (req.user.role === 'patient' && appt.patient_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });
    if (req.user.role === 'doctor' && (!doc || appt.doctor_id !== doc.id))
      return res.status(403).json({ message: 'Access denied.' });

    const { status, notes, scheduled_at, reason } = req.body;
    db.prepare(`
      UPDATE appointments
      SET status       = COALESCE(?, status),
          notes        = COALESCE(?, notes),
          scheduled_at = COALESCE(?, scheduled_at),
          reason       = COALESCE(?, reason)
      WHERE id = ?
    `).run(status || null, notes || null, scheduled_at || null, reason || null, appt.id);

    res.json(db.prepare(APPT_SELECT + ' WHERE a.id = ?').get(appt.id));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE /api/appointments/:id  – cancel (patient or doctor)
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const appt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(req.params.id);
    if (!appt) return res.status(404).json({ message: 'Appointment not found.' });

    const doc = req.user.role === 'doctor'
      ? db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id)
      : null;

    if (req.user.role === 'patient' && appt.patient_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });
    if (req.user.role === 'doctor' && (!doc || appt.doctor_id !== doc.id))
      return res.status(403).json({ message: 'Access denied.' });

    db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(appt.id);
    res.json({ message: 'Appointment cancelled.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
