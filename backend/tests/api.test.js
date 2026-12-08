process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Doctor = require('../src/models/Doctor');
const Appointment = require('../src/models/Appointment');
const { cache, resetCacheMetrics } = require('../src/utils/cache');
const { appEvents } = require('../src/utils/events');
const appointmentEvents = require('../src/events/appointmentEvents');
const { registerReminderListener } = require('../src/listeners/reminderListener');

describe('MediSlot API, Schema & Business Rule Tests', () => {
  let patientToken;
  let otherPatientToken;
  let doctorToken;
  let adminToken;
  let doctorRecord;
  let unavailableDoctor;

  before(async () => {
    registerReminderListener(25);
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
      role: 'admin',
    });
    assert.equal(patientRes.body.user.role, 'patient');
    patientToken = patientRes.body.token;

    const otherPatientRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Other Patient',
      email: 'other@test.in',
      password: 'password123',
      phone: '0123456789',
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

    unavailableDoctor = await Doctor.create({
      name: 'Dr. Kabir Verma',
      specialization: 'Orthopedics',
      consultationFee: 700,
      isAvailable: false,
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

  it('maps Mongoose ValidationError, Duplicate Key 11000, and CastError without stack traces', async () => {
    // ValidationError -> 400 with errors array
    const valErr = await request(app)
      .post('/api/v1/doctors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dr. Overpriced',
        specialization: 'Cardiology',
        consultationFee: 6000,
      });
    assert.equal(valErr.status, 400);
    assert.ok(Array.isArray(valErr.body.errors));
    assert.equal(valErr.body.stack, undefined);

    // CastError -> 400
    const castErr = await request(app).get('/api/v1/doctors/not-a-valid-id');
    assert.equal(castErr.status, 400);
    assert.equal(castErr.body.stack, undefined);

    // Duplicate key 11000 via direct model insert -> 409
    const dupRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Dup User',
      email: 'patient@test.in',
      password: 'password123',
      phone: '9876543210',
    });
    assert.equal(dupRes.status, 409);
  });

  it('rejects missing or unavailable doctor with 400 and enforces midnight UTC + server fee', async () => {
    const missingDocId = new mongoose.Types.ObjectId().toString();
    const missingRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: missingDocId,
        date: '2026-12-25',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(missingRes.status, 400);

    const unavailRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: unavailableDoctor._id.toString(),
        date: '2026-12-25',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(unavailRes.status, 400);

    // Client attempts to spoof fee: 1 -> server ignores and computes 400 for 500 video
    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-25',
        timeSlot: '09:30',
        visitType: 'video',
        fee: 1,
      });
    assert.equal(bookRes.status, 201);
    assert.equal(bookRes.body.data.fee, 400);
    assert.ok(bookRes.body.data.appointmentNo.startsWith('MS'));
    assert.equal(bookRes.body.data.date, '2026-12-25T00:00:00.000Z');
  });

  it('enforces clash detection (409), owner-only cancel (403/400), and rebooking cancelled slots', async () => {
    const firstBook = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-26',
        timeSlot: '09:00',
        visitType: 'in-person',
      });
    assert.equal(firstBook.status, 201);
    const aptId = firstBook.body.data._id;

    // Clash on same doctor + date + timeSlot
    const clashRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-26',
        timeSlot: '09:00',
        visitType: 'video',
      });
    assert.equal(clashRes.status, 409);

    // Non-owner cancel -> 403
    const nonOwnerCancel = await request(app)
      .patch(`/api/v1/appointments/${aptId}/cancel`)
      .set('Authorization', `Bearer ${otherPatientToken}`);
    assert.equal(nonOwnerCancel.status, 403);

    // Owner cancels -> 200
    const ownerCancel = await request(app)
      .patch(`/api/v1/appointments/${aptId}/cancel`)
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(ownerCancel.status, 200);
    assert.equal(ownerCancel.body.data.status, 'cancelled');

    // Cancelling again (not 'booked') -> 400
    const repeatCancel = await request(app)
      .patch(`/api/v1/appointments/${aptId}/cancel`)
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(repeatCancel.status, 400);

    // Slot can now be rebooked
    const rebookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${otherPatientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-26',
        timeSlot: '09:00',
        visitType: 'video',
      });
    assert.equal(rebookRes.status, 201);
  });

  it('enforces strict forward-only transitions and GET /my sorted date: -1', async () => {
    const b1 = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-24',
        timeSlot: '10:00',
        visitType: 'in-person',
      });
    const b2 = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-28',
        timeSlot: '10:30',
        visitType: 'video',
      });

    const myRes = await request(app)
      .get('/api/v1/appointments/my')
      .set('Authorization', `Bearer ${patientToken}`);
    assert.equal(myRes.status, 200);
    assert.equal(myRes.body.data.length, 2);
    assert.equal(myRes.body.data[0].date, '2026-12-28T00:00:00.000Z');
    assert.ok(myRes.body.data[0].doctorId.name);
    assert.ok(myRes.body.data[0].doctorId.specialization);

    const aptId = b1.body.data._id;

    // Skip step (booked -> in-consultation) must fail with 400
    const skipRes = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'in-consultation' });
    assert.equal(skipRes.status, 400);

    // Forward-only progression succeeds
    for (const nextStatus of ['checked-in', 'in-consultation', 'completed']) {
      const okRes = await request(app)
        .patch(`/api/v1/appointments/${aptId}/status`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ status: nextStatus });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.body.data.status, nextStatus);
    }

    // Backward move (completed -> booked) -> 400
    const backRes = await request(app)
      .patch(`/api/v1/appointments/${aptId}/status`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ status: 'booked' });
    assert.equal(backRes.status, 400);

    // Unused b2 check
    assert.ok(b2.body.data._id);
  });

  it('caches GET /doctors under doctors:all with node-cache and invalidates on toggle', async () => {
    const first = await request(app).get('/api/v1/doctors');
    assert.equal(first.status, 200);
    assert.equal(first.headers['x-cache'], 'MISS');
    assert.ok(cache.keys().includes('doctors:all'));

    const second = await request(app).get('/api/v1/doctors');
    assert.equal(second.status, 200);
    assert.equal(second.headers['x-cache'], 'HIT');

    await request(app)
      .patch(`/api/v1/doctors/${doctorRecord._id.toString()}`)
      .set('Authorization', `Bearer ${doctorToken}`);

    assert.equal(cache.get('doctors:all'), undefined);

    const third = await request(app).get('/api/v1/doctors');
    assert.equal(third.status, 200);
    assert.equal(third.headers['x-cache'], 'MISS');
  });

  it('executes EventEmitter reminder asynchronously without blocking response', async () => {
    const res = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        doctorId: doctorRecord._id.toString(),
        date: '2026-12-29',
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

    const reminder = appointmentEvents.reminderHistory.find(
      (item) => item.appointmentNo === aptNo
    );
    assert.ok(reminder);
    assert.equal(reminder.status, 'sent');
  });
});
