const express = require('express');
const dbReady = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const CONSULT_SELECT = `
  SELECT c.*,
         up.name  AS patient_name,
         ud.name  AS doctor_name,
         d.specialty, d.avatar, d.color
  FROM consultations c
  JOIN users   up ON up.id = c.patient_id
  JOIN doctors d  ON d.id  = c.doctor_id
  JOIN users   ud ON ud.id = d.user_id
`;

// GET /api/consultations
router.get('/', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const { status } = req.query;
    let sql = CONSULT_SELECT + ' WHERE ';
    const params = [];

    if (req.user.role === 'patient') {
      sql += 'c.patient_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'doctor') {
      const doc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id);
      if (!doc) return res.json([]);
      sql += 'c.doctor_id = ?';
      params.push(doc.id);
    } else {
      sql += '1=1';
    }

    if (status) { sql += ' AND c.status = ?'; params.push(status); }
    sql += ' ORDER BY c.started_at DESC';

    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/consultations/:id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const c = db.prepare(CONSULT_SELECT + ' WHERE c.id = ?').get(req.params.id);
    if (!c) return res.status(404).json({ message: 'Consultation not found.' });

    const doc = req.user.role === 'doctor'
      ? db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id)
      : null;

    if (req.user.role === 'patient' && c.patient_id !== req.user.id)
      return res.status(403).json({ message: 'Access denied.' });
    if (req.user.role === 'doctor' && (!doc || c.doctor_id !== doc.id))
      return res.status(403).json({ message: 'Access denied.' });

    res.json(c);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/consultations  – start a consultation
router.post('/', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const { doctor_id, appointment_id } = req.body;

    let patientId, doctorId;

    if (req.user.role === 'patient') {
      if (!doctor_id) return res.status(400).json({ message: 'doctor_id is required.' });
      const doc = db.prepare('SELECT id FROM doctors WHERE id = ?').get(doctor_id);
      if (!doc) return res.status(404).json({ message: 'Doctor not found.' });
      patientId = req.user.id;
      doctorId = doctor_id;
    } else if (req.user.role === 'doctor') {
      if (!req.body.patient_id) return res.status(400).json({ message: 'patient_id is required.' });
      const myDoc = db.prepare('SELECT id FROM doctors WHERE user_id = ?').get(req.user.id);
      if (!myDoc) return res.status(400).json({ message: 'Doctor profile not found.' });
      patientId = req.body.patient_id;
      doctorId = myDoc.id;
    } else {
      return res.status(403).json({ message: 'Admin cannot start consultations.' });
    }

    const result = db.prepare(
      'INSERT INTO consultations (appointment_id, patient_id, doctor_id) VALUES (?, ?, ?)'
    ).run(appointment_id || null, patientId, doctorId);

    // Mark appointment in-progress if provided
    if (appointment_id) {
      db.prepare("UPDATE appointments SET status = 'in_progress' WHERE id = ?").run(appointment_id);
    }

    const consult = db.prepare(CONSULT_SELECT + ' WHERE c.id = ?').get(result.lastInsertRowid);
    res.status(201).json(consult);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/consultations/:id/end  – end consultation
router.patch('/:id/end', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const c = db.prepare('SELECT * FROM consultations WHERE id = ?').get(req.params.id);
    if (!c) return res.status(404).json({ message: 'Consultation not found.' });
    if (c.status === 'completed')
      return res.status(400).json({ message: 'Consultation already ended.' });

    const { doctor_notes } = req.body;
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const started = new Date(c.started_at);
    const duration = Math.floor((new Date(now) - started) / 1000);

    db.prepare(`
      UPDATE consultations
      SET status = 'completed', ended_at = ?, duration_seconds = ?, doctor_notes = COALESCE(?, doctor_notes)
      WHERE id = ?
    `).run(now, duration, doctor_notes || null, c.id);

    // Mark linked appointment as completed
    if (c.appointment_id) {
      db.prepare("UPDATE appointments SET status = 'completed' WHERE id = ?").run(c.appointment_id);
    }

    const updated = db.prepare(CONSULT_SELECT + ' WHERE c.id = ?').get(c.id);
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET /api/consultations/:id/messages
router.get('/:id/messages', authenticate, async (req, res) => {
  try {
    const db = await dbReady;
    const c = db.prepare('SELECT * FROM consultations WHERE id = ?').get(req.params.id);
    if (!c) return res.status(404).json({ message: 'Consultation not found.' });

    const msgs = db.prepare(`
      SELECT m.*, u.name AS sender_name, u.role AS sender_role
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.consultation_id = ?
      ORDER BY m.sent_at ASC
    `).all(req.params.id);

    res.json(msgs);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/consultations/:id/messages  – send a message
router.post('/:id/messages', authenticate, async (req, res) => {
  try {
    const { content } = req.body;
    if (!content || !content.trim())
      return res.status(400).json({ message: 'content is required.' });

    const db = await dbReady;
    const c = db.prepare('SELECT * FROM consultations WHERE id = ?').get(req.params.id);
    if (!c) return res.status(404).json({ message: 'Consultation not found.' });
    if (c.status === 'completed')
      return res.status(400).json({ message: 'Cannot send messages to a completed consultation.' });

    const result = db.prepare(
      'INSERT INTO messages (consultation_id, sender_id, content) VALUES (?, ?, ?)'
    ).run(req.params.id, req.user.id, content.trim());

    const msg = db.prepare(`
      SELECT m.*, u.name AS sender_name, u.role AS sender_role
      FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.id = ?
    `).get(result.lastInsertRowid);

    res.status(201).json(msg);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
