process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Doctor = require('../src/models/Doctor');
const Appointment = require('../src/models/Appointment');
const { cache, resetCacheMetrics } = require('../src/utils/cache');
const { appEvents } = require('../src/utils/events');

describe('MediSlot API & Schema Integration Tests', () => {
  let patientToken;
  let otherPatientToken;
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

    // Register forces role: 'patient' even if client passes role: 'admin'
    const patientRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Test Patient',
      email: 'patient@test.in',
      password: 'password123',
      phone: '9876543210',
      role: 'admin',
    });
    assert.equal(patientRes.body.user.role, 'patient');
    patientToken = patientRes.body.token;

    const otherPatientRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Other Patient',
      email: 'other@test.in',
      password: 'password123',
      phone: '9876543219',
    });
    otherPatientToken = otherPatientRes.body.token;

    const doctorUser = await User.create({
      name: 'Dr. Test',
      email: 'doctor@test.in',
      password: 'password123',
      phone: '9876543211',
      role: 'doctor',
    });
    const doctorLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'doctor@test.in',
      password: 'password123',
    });
    doctorToken = doctorLogin.body.token;

    await User.create({
      name: 'Admin Test',
      email: 'admin@test.in',
      password: 'password123',
      phone: '9876543212',
      role: 'admin',
    });
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@test.in',
      password: 'password123',
    });
    adminToken = adminLogin.body.token;

    doctorRecord = await Doctor.create({
      name: 'Dr. Aarav Mehta',
      specialization: 'General Medicine',
      consultationFee: 500,
      isAvailable: true,
      userId: doctorUser._id,
    });
  });

  it('uses exact MongoDB collection names User, Doctor, Appointment', () => {
    assert.equal(User.collection.name, 'User');
    assert.equal(Doctor.collection.name, 'Doctor');
    assert.equal(Appointment.collection.name, 'Appointment');
  });

  it('hashes passwords with bcrypt, never returns password, and issues 1h JWT { id, role }', async () => {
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
    assert.equal(goodLogin.body.user.password, undefined);

    const decoded = jwt.decode(goodLogin.body.token);
    assert.equal(decoded.role, 'patient');
    assert.ok(decoded.id);
    assert.equal(decoded.exp - decoded.iat, 3600);
  });

  it('enforces schema validation and validateAppointment middleware (400)', async () => {
    const badPhone = await request(app).post('/api/v1/auth/register').send({
      name: 'Bad Phone',
      email: 'badphone@test.in',
      password: 'password123',
      phone: '12345',
    });
    assert.equal(badPhone.status, 400);

    const badDoctorId = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: 'not-an-object-id',
        date: '2026-12-25',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(badDoctorId.status, 400);

    const pastDate = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2020-01-01',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(pastDate.status, 400);

    const badSlot = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-25',
        timeSlot: '15:00',
        visitType: 'in-person',
      });
    assert.equal(badSlot.status, 400);
  });

  it('enforces authGuard, authorize(role), and PATCH /doctors/:id toggle', async () => {
    const noToken = await request(app).get('/api/v1/appointments/my');
    assert.equal(noToken.status, 401);

    const patientToDoctorRoute = await request(app)
      .patch(`/api/v1/doctors/${doctorRecord._id.toString()}`)
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(patientToDoctorRoute.status, 403);

    const toggleOff = await request(app)
      .patch(`/api/v1/doctors/${doctorRecord._id.toString()}`)
      .set('Authorization', `Bearer ${doctorToken}`);
    assert.equal(toggleOff.status, 200);
    assert.equal(toggleOff.body.data.isAvailable, false);

    const toggleOn = await request(app)
      .patch(`/api/v1/doctors/${doctorRecord._id.toString()}`)
      .set('Authorization', `Bearer ${doctorToken}`);
    assert.equal(toggleOn.status, 200);
    assert.equal(toggleOn.body.data.isAvailable, true);
  });

  it('calculates fee, prevents double-booking, and enforces owner-only cancel (403)', async () => {
    const inPersonRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-25',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(inPersonRes.status, 201);
    assert.equal(inPersonRes.body.data.fee, 500);

    // Non-owner cannot cancel (403)
    const aptNo = inPersonRes.body.data.appointmentNo;
    const otherCancel = await request(app)
      .patch(`/api/v1/appointments/${aptNo}/cancel`)
      .set('Authorization', `Bearer ${otherPatientToken}`);
    assert.equal(otherCancel.status, 403);

    const doctorCancel = await request(app)
      .patch(`/api/v1/appointments/${aptNo}/cancel`)
      .set('Authorization', `Bearer ${doctorToken}`);
    assert.equal(doctorCancel.status, 403);

    // Double booking same doctor + date + timeSlot must fail with 409
    const duplicateRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-25',
        timeSlot: '09:00',
        visitType: 'video',
      });
    assert.equal(duplicateRes.status, 409);

    // Owner cancels, then slot becomes bookable again
    const cancelRes = await request(app)
      .patch(`/api/v1/appointments/${aptNo}/cancel`)
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.status, 'cancelled');

    const rebookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-25',
        timeSlot: '09:00',
        visitType: 'video',
      });
    assert.equal(rebookRes.status, 201);
    assert.equal(rebookRes.body.data.fee, 400);
  });

  it('advances appointment status via PATCH /appointments/:id/status (Doctor)', async () => {
    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-26',
        timeSlot: '10:00',
        visitType: 'in-person',
      });
    const aptNo = bookRes.body.data.appointmentNo;

    for (const expected of ['checked-in', 'in-consultation', 'completed']) {
      const res = await request(app)
        .patch(`/api/v1/appointments/${aptNo}/status`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({});
      assert.equal(res.status, 200);
      assert.equal(res.body.data.status, expected);
    }

    const pastCompleted = await request(app)
      .patch(`/api/v1/appointments/${aptNo}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({});
    assert.equal(pastCompleted.status, 400);
  });

  it('caches GET /doctors with node-cache and invalidates on doctor toggle', async () => {
    const first = await request(app).get('/api/v1/doctors');
    assert.equal(first.status, 200);
    assert.equal(first.headers['x-cache'], 'MISS');

    const second = await request(app).get('/api/v1/doctors');
    assert.equal(second.status, 200);
    assert.equal(second.headers['x-cache'], 'HIT');

    await request(app)
      .patch(`/api/v1/doctors/${doctorRecord._id.toString()}`)
      .set('Authorization', `Bearer ${doctorToken}`);

    const third = await request(app).get('/api/v1/doctors');
    assert.equal(third.status, 200);
    assert.equal(third.headers['x-cache'], 'MISS');
    assert.equal(third.body.data[0].isAvailable, false);
  });

  it('executes EventEmitter background work asynchronously without blocking response', async () => {
    const res = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-27',
        timeSlot: '11:00',
        visitType: 'video',
      });
    assert.equal(res.status, 201);
    const aptNo = res.body.data.appointmentNo;

    await new Promise((r) => setTimeout(r, 80));

    const logs = appEvents.getEventLog();
    const entry = logs.find(
      (item) => item.appointmentNo === aptNo && item.event === 'appointment:booked'
    );
    assert.ok(entry);
    assert.equal(entry.status, 'processed');
  });
});
