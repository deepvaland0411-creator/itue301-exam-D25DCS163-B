process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Doctor = require('../src/models/Doctor');
const Appointment = require('../src/models/Appointment');
const { cache, resetCacheMetrics } = require('../src/utils/cache');
const { appEvents } = require('../src/utils/events');

describe('MediSlot API & Schema Integration Tests', () => {
  let patientToken;
  let doctorToken;
  let adminToken;
  let doctorRecord;

  before(async () => {
    await connectDB();
    await Appointment.syncIndexes();
    await User.syncIndexes();
  });

  after(async () => {
    await disconnectDB();
  });

  beforeEach(async () => {
    await Appointment.deleteMany({});
    await Doctor.deleteMany({});
    await User.deleteMany({});
    cache.flushAll();
    resetCacheMetrics();
    appEvents.clearEventLog();

    const patientRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Test Patient',
      email: 'patient@test.in',
      password: 'password123',
      phone: '9876543210',
      role: 'patient',
    });
    patientToken = patientRes.body.token;

    const doctorUserRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Dr. Test',
      email: 'doctor@test.in',
      password: 'password123',
      phone: '9876543211',
      role: 'doctor',
    });
    doctorToken = doctorUserRes.body.token;

    const adminRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Admin Test',
      email: 'admin@test.in',
      password: 'password123',
      phone: '9876543212',
      role: 'admin',
    });
    adminToken = adminRes.body.token;

    doctorRecord = await Doctor.create({
      name: 'Dr. Aarav Mehta',
      specialization: 'General Medicine',
      consultationFee: 500,
      isAvailable: true,
      userId: doctorUserRes.body.user.id,
    });
  });

  it('uses exact MongoDB collection names User, Doctor, Appointment', () => {
    assert.equal(User.collection.name, 'User');
    assert.equal(Doctor.collection.name, 'Doctor');
    assert.equal(Appointment.collection.name, 'Appointment');
  });

  it('hashes passwords with bcrypt and authenticates via JWT', async () => {
    const dbUser = await User.findOne({ email: 'patient@test.in' }).select('+password');
    assert.ok(dbUser.password.startsWith('$2'));
    assert.notEqual(dbUser.password, 'password123');

    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'patient@test.in',
      password: 'wrongpassword',
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'patient@test.in',
      password: 'password123',
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.body.token);
  });

  it('enforces schema-level validation (required, unique, enum, min/max, match)', async () => {
    const badPhone = await request(app).post('/api/v1/auth/register').send({
      name: 'Bad Phone',
      email: 'badphone@test.in',
      password: 'password123',
      phone: '12345',
      role: 'patient',
    });
    assert.equal(badPhone.status, 400);

    const badRole = await request(app).post('/api/v1/auth/register').send({
      name: 'Bad Role',
      email: 'badrole@test.in',
      password: 'password123',
      phone: '9876543219',
      role: 'superadmin',
    });
    assert.equal(badRole.status, 400);

    const lowFeeDoc = await request(app)
      .post('/api/v1/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Low Fee',
        specialization: 'ENT',
        consultationFee: 50,
      });
    assert.equal(lowFeeDoc.status, 400);

    const badSlot = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-10',
        timeSlot: '15:00',
        visitType: 'in-person',
      });
    assert.equal(badSlot.status, 400);
  });

  it('enforces authGuard and authorize(role) middleware', async () => {
    const noToken = await request(app).get('/api/v1/appointments/my');
    assert.equal(noToken.status, 401);

    const patientToDoctorRoute = await request(app)
      .get('/api/v1/appointments/doctor')
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(patientToDoctorRoute.status, 403);

    const patientCreateDoctor = await request(app)
      .post('/api/v1/doctors')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        name: 'Dr. X',
        specialization: 'ENT',
        consultationFee: 400,
      });
    assert.equal(patientCreateDoctor.status, 403);

    const doctorQueue = await request(app)
      .get('/api/v1/appointments/doctor')
      .set('Authorization', `Bearer ${doctorToken}`);
    assert.equal(doctorQueue.status, 200);
  });

  it('calculates fee (100% in-person, 80% video) and prevents double-booking', async () => {
    const inPersonRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-10',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(inPersonRes.status, 201);
    assert.equal(inPersonRes.body.data.fee, 500);

    const videoRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-10',
        timeSlot: '09:30',
        visitType: 'video',
      });
    assert.equal(videoRes.status, 201);
    assert.equal(videoRes.body.data.fee, 400);

    // Double booking same doctor + date + timeSlot must fail with 409
    const duplicateRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-10',
        timeSlot: '09:00',
        visitType: 'video',
      });
    assert.equal(duplicateRes.status, 409);

    // Cancel first booking, then slot becomes bookable again
    const aptNo = inPersonRes.body.data.appointmentNo;
    const cancelRes = await request(app)
      .patch(`/api/v1/appointments/${aptNo}/cancel`)
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.status, 'cancelled');

    const rebookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-10',
        timeSlot: '09:00',
        visitType: 'video',
      });
    assert.equal(rebookRes.status, 201);
    assert.equal(rebookRes.body.data.fee, 400);
  });

  it('moves appointments through doctor workflow statuses', async () => {
    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-11',
        timeSlot: '10:00',
        visitType: 'in-person',
      });
    const aptNo = bookRes.body.data.appointmentNo;

    for (const nextStatus of ['checked-in', 'in-consultation', 'completed']) {
      const res = await request(app)
        .patch(`/api/v1/appointments/${aptNo}/status`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ status: nextStatus });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.status, nextStatus);
    }

    const invalidJump = await request(app)
      .patch(`/api/v1/appointments/${aptNo}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'booked' });
    assert.equal(invalidJump.status, 400);
  });

  it('caches GET /doctors with node-cache and invalidates on write', async () => {
    const first = await request(app).get('/api/v1/doctors');
    assert.equal(first.status, 200);
    assert.equal(first.headers['x-cache'], 'MISS');
    assert.equal(first.body.data.length, 1);

    const second = await request(app).get('/api/v1/doctors');
    assert.equal(second.status, 200);
    assert.equal(second.headers['x-cache'], 'HIT');
    assert.equal(second.body.data.length, 1);

    // Adding a doctor invalidates cache
    await request(app)
      .post('/api/v1/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Sneha Joshi',
        specialization: 'Cardiology',
        consultationFee: 800,
      });

    const third = await request(app).get('/api/v1/doctors');
    assert.equal(third.status, 200);
    assert.equal(third.headers['x-cache'], 'MISS');
    assert.equal(third.body.data.length, 2);
  });

  it('executes EventEmitter background work asynchronously without blocking response', async () => {
    const res = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-12',
        timeSlot: '11:00',
        visitType: 'video',
      });
    assert.equal(res.status, 201);
    const aptNo = res.body.data.appointmentNo;

    // Wait briefly for setImmediate + 25ms simulated background notification to finish
    await new Promise((r) => setTimeout(r, 80));

    const logs = appEvents.getEventLog();
    const entry = logs.find(
      (item) => item.appointmentNo === aptNo && item.event === 'appointment:booked'
    );
    assert.ok(entry, 'Expected EventEmitter background log entry');
    assert.equal(entry.status, 'processed');
    assert.ok(entry.backgroundDurationMs >= 20);
  });
});

