require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const dbReady = require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors({ origin: '*' }));
app.use(express.json());
app.use(morgan('dev'));

// Routes
app.use('/api/auth',          require('./routes/auth'));
app.use('/api/doctors',       require('./routes/doctors'));
app.use('/api/appointments',  require('./routes/appointments'));
app.use('/api/consultations', require('./routes/consultations'));
app.use('/api/prescriptions', require('./routes/prescriptions'));
app.use('/api/records',       require('./routes/records'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'MediConnect API',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Stats endpoint (dashboard summary)
app.get('/api/stats', async (req, res) => {
  try {
    const db = await dbReady;
    const stats = {
      totalDoctors:        db.prepare('SELECT COUNT(*) AS n FROM doctors').get().n,
      availableDoctors:    db.prepare('SELECT COUNT(*) AS n FROM doctors WHERE is_available = 1').get().n,
      totalPatients:       db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'patient'").get().n,
      totalConsultations:  db.prepare('SELECT COUNT(*) AS n FROM consultations').get().n,
      totalAppointments:   db.prepare('SELECT COUNT(*) AS n FROM appointments').get().n,
      totalPrescriptions:  db.prepare('SELECT COUNT(*) AS n FROM prescriptions').get().n,
    };
    res.json(stats);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: `Route ${req.method} ${req.path} not found.` });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: err.message || 'Internal server error.' });
});

// Start server after db is ready (auto-seed if empty)
dbReady.then(async (db) => {
  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (userCount === 0) {
    console.log('No data found – running seed...');
    try {
      await require('./seed').seedDb(db);
      console.log('Auto-seed complete.');
    } catch (e) {
      console.warn('Auto-seed failed (continuing):', e.message);
    }
  }

  app.listen(PORT, () => {
    console.log(`\nMediConnect API running on http://localhost:${PORT}`);
    console.log(`  Health: http://localhost:${PORT}/api/health`);
    console.log(`  Stats:  http://localhost:${PORT}/api/stats\n`);
  });
}).catch((err) => {
  console.error('Failed to initialise database:', err);
  process.exit(1);
});
