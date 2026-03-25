/**
 * Seed script – populates the database with realistic mock data.
 *
 * Can be used two ways:
 *   1. Standalone:  node seed.js
 *   2. Programmatic: const { seedDb } = require('./seed'); await seedDb(db);
 */
const bcrypt = require('bcryptjs');

const HASH = (pw) => bcrypt.hashSync(pw, 10);

async function seedDb(db) {
  // Wipe existing data
  db.exec(`
    DELETE FROM medical_records;
    DELETE FROM prescriptions;
    DELETE FROM messages;
    DELETE FROM consultations;
    DELETE FROM appointments;
    DELETE FROM doctors;
    DELETE FROM users;
  `);

  // Users
  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, phone, dob)
    VALUES ($name, $email, $password_hash, $role, $phone, $dob)
  `);

  const users = [
    // Patients
    { name: 'John Smith',    email: 'john@example.com',  password_hash: HASH('password123'), role: 'patient', phone: '+61 412 345 678', dob: '1988-04-15' },
    { name: 'Emma Wilson',   email: 'emma@example.com',  password_hash: HASH('password123'), role: 'patient', phone: '+61 423 456 789', dob: '1995-09-22' },
    { name: 'Liam Turner',   email: 'liam@example.com',  password_hash: HASH('password123'), role: 'patient', phone: '+61 434 567 890', dob: '1992-01-30' },
    // Doctors
    { name: 'Dr. Sarah Chen',   email: 'sarah.chen@mediconnect.com',   password_hash: HASH('doctor123'), role: 'doctor', phone: '+61 445 111 001', dob: '1980-03-10' },
    { name: 'Dr. James Patel',  email: 'james.patel@mediconnect.com',  password_hash: HASH('doctor123'), role: 'doctor', phone: '+61 445 111 002', dob: '1975-07-25' },
    { name: 'Dr. Maria Lopez',  email: 'maria.lopez@mediconnect.com',  password_hash: HASH('doctor123'), role: 'doctor', phone: '+61 445 111 003', dob: '1983-11-18' },
    { name: 'Dr. Ahmed Hassan', email: 'ahmed.hassan@mediconnect.com', password_hash: HASH('doctor123'), role: 'doctor', phone: '+61 445 111 004', dob: '1978-06-05' },
    { name: 'Dr. Emily Brooks', email: 'emily.brooks@mediconnect.com', password_hash: HASH('doctor123'), role: 'doctor', phone: '+61 445 111 005', dob: '1987-02-14' },
    { name: 'Dr. Kevin Wu',     email: 'kevin.wu@mediconnect.com',     password_hash: HASH('doctor123'), role: 'doctor', phone: '+61 445 111 006', dob: '1976-09-09' },
  ];

  const insertMany = db.transaction((rows) => rows.map((r) => insertUser.run(r)));
  const userIds = insertMany(users).map((r) => r.lastInsertRowid);
  // userIds[0]=John, [1]=Emma, [2]=Liam, [3]=Sarah, [4]=James, [5]=Maria, [6]=Ahmed, [7]=Emily, [8]=Kevin

  // Doctor profiles
  const insertDoctor = db.prepare(`
    INSERT INTO doctors (user_id, specialty, rating, reviews_count, is_available, wait_time, fee, avatar, color, bio)
    VALUES ($user_id, $specialty, $rating, $reviews_count, $is_available, $wait_time, $fee, $avatar, $color, $bio)
  `);

  const doctorProfiles = [
    {
      user_id: userIds[3], specialty: 'General Practitioner', rating: 4.9, reviews_count: 312,
      is_available: 1, wait_time: '< 5 min', fee: 45, avatar: 'SC', color: 'bg-violet-500',
      bio: 'Dr. Chen has over 15 years of experience in general practice. She specialises in preventive care and chronic disease management.'
    },
    {
      user_id: userIds[4], specialty: 'Cardiologist', rating: 4.8, reviews_count: 198,
      is_available: 1, wait_time: '< 15 min', fee: 90, avatar: 'JP', color: 'bg-blue-500',
      bio: 'Board-certified cardiologist with expertise in heart failure, arrhythmia, and preventive cardiology.'
    },
    {
      user_id: userIds[5], specialty: 'Dermatologist', rating: 4.7, reviews_count: 254,
      is_available: 0, wait_time: '30 min', fee: 65, avatar: 'ML', color: 'bg-pink-500',
      bio: 'Specialises in medical and cosmetic dermatology. Experienced in treating acne, eczema, psoriasis, and skin cancer screening.'
    },
    {
      user_id: userIds[6], specialty: 'Psychiatrist', rating: 4.9, reviews_count: 176,
      is_available: 1, wait_time: '< 10 min', fee: 80, avatar: 'AH', color: 'bg-teal-500',
      bio: 'Dr. Hassan provides compassionate mental health care, specialising in anxiety, depression, PTSD, and ADHD management.'
    },
    {
      user_id: userIds[7], specialty: 'Pediatrician', rating: 4.8, reviews_count: 289,
      is_available: 1, wait_time: '< 5 min', fee: 55, avatar: 'EB', color: 'bg-amber-500',
      bio: 'Dedicated pediatrician with over 12 years caring for children from newborns to adolescents.'
    },
    {
      user_id: userIds[8], specialty: 'Neurologist', rating: 4.6, reviews_count: 143,
      is_available: 0, wait_time: '45 min', fee: 100, avatar: 'KW', color: 'bg-red-500',
      bio: 'Neurologist specialising in headache disorders, epilepsy, stroke prevention, and neurodegenerative diseases.'
    },
  ];

  const insertDoctors = db.transaction((rows) => rows.map((r) => insertDoctor.run(r)));
  const doctorIds = insertDoctors(doctorProfiles).map((r) => r.lastInsertRowid);
  // doctorIds[0]=Sarah, [1]=James, [2]=Maria, [3]=Ahmed, [4]=Emily, [5]=Kevin

  // Appointments
  const insertAppt = db.prepare(`
    INSERT INTO appointments (patient_id, doctor_id, scheduled_at, reason, status, notes)
    VALUES ($patient_id, $doctor_id, $scheduled_at, $reason, $status, $notes)
  `);

  const appointments = [
    { patient_id: userIds[0], doctor_id: doctorIds[0], scheduled_at: '2026-03-20 09:00:00', reason: 'Annual checkup',             status: 'completed',  notes: 'All vitals normal. Blood pressure slightly elevated. Recommended dietary changes.' },
    { patient_id: userIds[0], doctor_id: doctorIds[1], scheduled_at: '2026-03-12 14:30:00', reason: 'Chest pain follow-up',        status: 'completed',  notes: 'ECG shows normal sinus rhythm. Advised to monitor and return in 6 weeks.' },
    { patient_id: userIds[0], doctor_id: doctorIds[4], scheduled_at: '2026-02-28 10:00:00', reason: 'Child vaccination schedule',  status: 'completed',  notes: 'MMR and flu vaccines administered.' },
    { patient_id: userIds[0], doctor_id: doctorIds[0], scheduled_at: '2026-04-05 11:00:00', reason: 'Blood pressure review',       status: 'scheduled',  notes: null },
    { patient_id: userIds[1], doctor_id: doctorIds[2], scheduled_at: '2026-03-18 15:00:00', reason: 'Skin rash assessment',        status: 'completed',  notes: 'Eczema flare. Prescribed topical corticosteroid cream.' },
    { patient_id: userIds[1], doctor_id: doctorIds[3], scheduled_at: '2026-03-22 13:00:00', reason: 'Anxiety management',         status: 'completed',  notes: 'Discussed CBT strategies. Adjusted medication dosage.' },
    { patient_id: userIds[1], doctor_id: doctorIds[0], scheduled_at: '2026-04-10 09:30:00', reason: 'General health check',       status: 'scheduled',  notes: null },
    { patient_id: userIds[2], doctor_id: doctorIds[5], scheduled_at: '2026-03-15 16:00:00', reason: 'Persistent headaches',       status: 'completed',  notes: 'Tension headache. Prescribed ibuprofen and recommended stress management.' },
    { patient_id: userIds[2], doctor_id: doctorIds[1], scheduled_at: '2026-04-12 10:00:00', reason: 'Palpitations',               status: 'scheduled',  notes: null },
  ];

  const insertAppts = db.transaction((rows) => rows.map((r) => insertAppt.run(r)));
  const apptIds = insertAppts(appointments).map((r) => r.lastInsertRowid);

  // Consultations
  const insertConsult = db.prepare(`
    INSERT INTO consultations (appointment_id, patient_id, doctor_id, started_at, ended_at, duration_seconds, status, doctor_notes)
    VALUES ($appointment_id, $patient_id, $doctor_id, $started_at, $ended_at, $duration_seconds, $status, $doctor_notes)
  `);

  const consultations = [
    {
      appointment_id: apptIds[0], patient_id: userIds[0], doctor_id: doctorIds[0],
      started_at: '2026-03-20 09:02:00', ended_at: '2026-03-20 09:22:00', duration_seconds: 1200,
      status: 'completed', doctor_notes: 'Patient reports fatigue. BP 138/88. Discussed DASH diet. Follow up in 6 weeks.'
    },
    {
      appointment_id: apptIds[1], patient_id: userIds[0], doctor_id: doctorIds[1],
      started_at: '2026-03-12 14:35:00', ended_at: '2026-03-12 15:00:00', duration_seconds: 1500,
      status: 'completed', doctor_notes: 'ECG normal. Chest discomfort likely musculoskeletal. No cardiac cause identified.'
    },
    {
      appointment_id: apptIds[2], patient_id: userIds[0], doctor_id: doctorIds[4],
      started_at: '2026-02-28 10:05:00', ended_at: '2026-02-28 10:25:00', duration_seconds: 1200,
      status: 'completed', doctor_notes: 'Vaccinations up to date. Child development on track.'
    },
    {
      appointment_id: apptIds[4], patient_id: userIds[1], doctor_id: doctorIds[2],
      started_at: '2026-03-18 15:05:00', ended_at: '2026-03-18 15:35:00', duration_seconds: 1800,
      status: 'completed', doctor_notes: 'Eczema on forearms and neck. Patch test recommended. Prescribed hydrocortisone 1%.'
    },
    {
      appointment_id: apptIds[5], patient_id: userIds[1], doctor_id: doctorIds[3],
      started_at: '2026-03-22 13:10:00', ended_at: '2026-03-22 13:55:00', duration_seconds: 2700,
      status: 'completed', doctor_notes: 'GAD-7 score 14 (moderate). Increased sertraline to 100mg. Weekly CBT exercises prescribed.'
    },
    {
      appointment_id: apptIds[7], patient_id: userIds[2], doctor_id: doctorIds[5],
      started_at: '2026-03-15 16:05:00', ended_at: '2026-03-15 16:40:00', duration_seconds: 2100,
      status: 'completed', doctor_notes: 'Tension-type headache. No red flags. Prescribed NSAIDs. Advised sleep hygiene.'
    },
  ];

  const insertConsults = db.transaction((rows) => rows.map((r) => insertConsult.run(r)));
  const consultIds = insertConsults(consultations).map((r) => r.lastInsertRowid);

  // Messages
  const insertMsg = db.prepare(`
    INSERT INTO messages (consultation_id, sender_id, content, sent_at)
    VALUES ($consultation_id, $sender_id, $content, $sent_at)
  `);

  const msgs = [
    { consultation_id: consultIds[0], sender_id: userIds[3], content: "Hi John! How are you feeling today? What brings you in?",       sent_at: '2026-03-20 09:02:30' },
    { consultation_id: consultIds[0], sender_id: userIds[0], content: "Hi Dr. Chen, I've been feeling a bit tired lately and my head hurts sometimes.", sent_at: '2026-03-20 09:03:10' },
    { consultation_id: consultIds[0], sender_id: userIds[3], content: "I see. How long has this been going on? Any changes in diet or sleep?", sent_at: '2026-03-20 09:03:50' },
    { consultation_id: consultIds[0], sender_id: userIds[0], content: "About 3 weeks. My sleep hasn't been great -- stress at work.", sent_at: '2026-03-20 09:04:30' },
    { consultation_id: consultIds[0], sender_id: userIds[3], content: "That makes sense. Your BP is slightly elevated at 138/88. I'd recommend the DASH diet and we'll recheck in 6 weeks.", sent_at: '2026-03-20 09:18:00' },
    { consultation_id: consultIds[3], sender_id: userIds[5], content: "Hello Emma! I can see you're here about a skin rash. Can you describe it?", sent_at: '2026-03-18 15:05:30' },
    { consultation_id: consultIds[3], sender_id: userIds[1], content: "Yes, it's on my forearms and neck, quite itchy. Started about a week ago.", sent_at: '2026-03-18 15:06:00' },
    { consultation_id: consultIds[3], sender_id: userIds[5], content: "Have you changed any soaps, detergents, or started any new medications recently?", sent_at: '2026-03-18 15:06:45' },
    { consultation_id: consultIds[3], sender_id: userIds[1], content: "Actually yes, I switched to a new laundry detergent two weeks ago!", sent_at: '2026-03-18 15:07:20' },
    { consultation_id: consultIds[3], sender_id: userIds[5], content: "That's very likely the trigger. This looks like contact eczema. Switch back and I'll prescribe hydrocortisone cream.", sent_at: '2026-03-18 15:28:00' },
  ];

  db.transaction((rows) => rows.forEach((r) => insertMsg.run(r)))(msgs);

  // Prescriptions
  const insertRx = db.prepare(`
    INSERT INTO prescriptions (consultation_id, patient_id, doctor_id, medication, dosage, frequency, duration, instructions, issued_at)
    VALUES ($consultation_id, $patient_id, $doctor_id, $medication, $dosage, $frequency, $duration, $instructions, $issued_at)
  `);

  const prescriptions = [
    {
      consultation_id: consultIds[0], patient_id: userIds[0], doctor_id: doctorIds[0],
      medication: 'Amlodipine', dosage: '5mg', frequency: 'Once daily', duration: '3 months',
      instructions: 'Take in the morning with or without food. Monitor blood pressure daily.',
      issued_at: '2026-03-20 09:20:00'
    },
    {
      consultation_id: consultIds[1], patient_id: userIds[0], doctor_id: doctorIds[1],
      medication: 'Ibuprofen', dosage: '400mg', frequency: 'Twice daily as needed', duration: '2 weeks',
      instructions: 'Take with food. Do not exceed 1200mg per day. Stop if symptoms worsen.',
      issued_at: '2026-03-12 14:58:00'
    },
    {
      consultation_id: consultIds[3], patient_id: userIds[1], doctor_id: doctorIds[2],
      medication: 'Hydrocortisone Cream 1%', dosage: 'Thin layer', frequency: 'Twice daily', duration: '2 weeks',
      instructions: 'Apply to affected areas on forearms and neck. Avoid eyes. Wash hands after use.',
      issued_at: '2026-03-18 15:33:00'
    },
    {
      consultation_id: consultIds[4], patient_id: userIds[1], doctor_id: doctorIds[3],
      medication: 'Sertraline', dosage: '100mg', frequency: 'Once daily', duration: '3 months',
      instructions: 'Take in the morning with food. Do not stop suddenly. Report any unusual mood changes.',
      issued_at: '2026-03-22 13:50:00'
    },
    {
      consultation_id: consultIds[5], patient_id: userIds[2], doctor_id: doctorIds[5],
      medication: 'Paracetamol', dosage: '500mg', frequency: 'Every 6 hours as needed', duration: '1 week',
      instructions: 'Do not exceed 4g per day. Take with water.',
      issued_at: '2026-03-15 16:38:00'
    },
  ];

  db.transaction((rows) => rows.forEach((r) => insertRx.run(r)))(prescriptions);

  // Medical Records
  const insertRecord = db.prepare(`
    INSERT INTO medical_records (patient_id, doctor_id, record_type, title, content, created_at)
    VALUES ($patient_id, $doctor_id, $record_type, $title, $content, $created_at)
  `);

  const records = [
    { patient_id: userIds[0], doctor_id: userIds[3], record_type: 'lab',       title: 'Full Blood Count',             content: JSON.stringify({ WBC: '6.5 K/uL', RBC: '4.8 M/uL', Hemoglobin: '14.2 g/dL', Platelets: '220 K/uL', result: 'Normal' }),                                                   created_at: '2026-03-20 09:25:00' },
    { patient_id: userIds[0], doctor_id: userIds[3], record_type: 'vitals',    title: 'Vitals - March 2026',          content: JSON.stringify({ BP: '138/88 mmHg', HR: '76 bpm', Temp: '36.7C', Weight: '78 kg', BMI: '24.1' }),                                                                         created_at: '2026-03-20 09:05:00' },
    { patient_id: userIds[0], doctor_id: userIds[4], record_type: 'imaging',   title: 'ECG Report',                   content: JSON.stringify({ rhythm: 'Normal sinus rhythm', rate: '72 bpm', intervals: 'Normal', conclusion: 'No acute cardiac abnormality' }),                                        created_at: '2026-03-12 15:00:00' },
    { patient_id: userIds[1], doctor_id: userIds[5], record_type: 'diagnosis', title: 'Contact Eczema - Dermatology', content: JSON.stringify({ condition: 'Contact Eczema', trigger: 'Laundry detergent', severity: 'Mild-Moderate', treatment: 'Topical corticosteroid', followUp: '4 weeks' }),         created_at: '2026-03-18 15:35:00' },
    { patient_id: userIds[1], doctor_id: userIds[6], record_type: 'diagnosis', title: 'GAD-7 Assessment',             content: JSON.stringify({ score: 14, severity: 'Moderate Anxiety', PHQ9: 10, treatment: 'Sertraline 100mg + CBT' }),                                                                 created_at: '2026-03-22 13:52:00' },
    { patient_id: userIds[2], doctor_id: userIds[8], record_type: 'diagnosis', title: 'Tension Headache Evaluation',  content: JSON.stringify({ type: 'Tension-type headache', frequency: '3-4x per week', triggers: ['Stress', 'Poor sleep', 'Screen time'], treatment: 'NSAIDs + sleep hygiene' }),     created_at: '2026-03-15 16:40:00' },
  ];

  db.transaction((rows) => rows.forEach((r) => insertRecord.run(r)))(records);
}

// Standalone usage: node seed.js
if (require.main === module) {
  const dbReady = require('./db');
  dbReady.then(async (db) => {
    await seedDb(db);
    console.log('Database seeded successfully!');
    console.log('\nTest Accounts:');
    console.log('  Patients:');
    console.log('    john@example.com  / password123');
    console.log('    emma@example.com  / password123');
    console.log('    liam@example.com  / password123');
    console.log('\n  Doctors:');
    console.log('    sarah.chen@mediconnect.com  / doctor123');
    console.log('    james.patel@mediconnect.com / doctor123');
    console.log('    ... (all doctor123 password)');
  }).catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

module.exports = { seedDb };
