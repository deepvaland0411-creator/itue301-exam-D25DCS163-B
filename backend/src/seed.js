require('dotenv').config();
const User = require('./models/User');
const Doctor = require('./models/Doctor');
const Appointment = require('./models/Appointment');
const { normalizeDateToMidnightUTC } = require('./utils/constants');

async function seedDatabase() {
  const userCount = await User.countDocuments();
  const doctorCount = await Doctor.countDocuments();

  if (userCount > 0 || doctorCount > 0) {
    return;
  }

  const patient = await User.create({
    name: 'Riya Patel',
    email: 'patient@medislot.in',
    password: 'password123',
    phone: '9876543210',
    role: 'patient',
  });

  const patient2 = await User.create({
    name: 'Karan Shah',
    email: 'karan@medislot.in',
    password: 'password123',
    phone: '9876543211',
    role: 'patient',
  });

  const doctorUser = await User.create({
    name: 'Dr. Aarav Mehta',
    email: 'doctor@medislot.in',
    password: 'password123',
    phone: '9876543212',
    role: 'doctor',
  });

  await User.create({
    name: 'Clinic Admin',
    email: 'admin@medislot.in',
    password: 'password123',
    phone: '9876543213',
    role: 'admin',
  });

  const doctors = await Doctor.insertMany([
    {
      name: 'Dr. Aarav Mehta',
      specialization: 'General Medicine',
      consultationFee: 500,
      isAvailable: true,
      userId: doctorUser._id,
    },
    {
      name: 'Dr. Sneha Joshi',
      specialization: 'Cardiology',
      consultationFee: 800,
      isAvailable: true,
    },
    {
      name: 'Dr. Vikram Rao',
      specialization: 'Dermatology',
      consultationFee: 600,
      isAvailable: true,
    },
    {
      name: 'Dr. Nisha Desai',
      specialization: 'Pediatrics',
      consultationFee: 450,
      isAvailable: true,
    },
    {
      name: 'Dr. Kabir Verma',
      specialization: 'Orthopedics',
      consultationFee: 700,
      isAvailable: false,
    },
  ]);

  const todayUTC = normalizeDateToMidnightUTC(new Date());

  await Appointment.create([
    {
      appointmentNo: 'MS1000000000001',
      patientId: patient._id,
      doctorId: doctors[0]._id,
      date: todayUTC,
      timeSlot: '09:00',
      visitType: 'in-person',
      fee: 500,
      status: 'booked',
    },
    {
      appointmentNo: 'MS1000000000002',
      patientId: patient._id,
      doctorId: doctors[1]._id,
      date: todayUTC,
      timeSlot: '10:00',
      visitType: 'video',
      fee: 640,
      status: 'checked-in',
    },
    {
      appointmentNo: 'MS1000000000003',
      patientId: patient2._id,
      doctorId: doctors[0]._id,
      date: todayUTC,
      timeSlot: '10:30',
      visitType: 'video',
      fee: 400,
      status: 'in-consultation',
    },
    {
      appointmentNo: 'MS1000000000004',
      patientId: patient._id,
      doctorId: doctors[2]._id,
      date: todayUTC,
      timeSlot: '11:00',
      visitType: 'in-person',
      fee: 600,
      status: 'completed',
    },
    {
      appointmentNo: 'MS1000000000005',
      patientId: patient._id,
      doctorId: doctors[3]._id,
      date: todayUTC,
      timeSlot: '11:30',
      visitType: 'video',
      fee: 360,
      status: 'cancelled',
    },
  ]);

  console.log('Seeded initial MediSlot users, doctors, and appointments.');
}

if (require.main === module) {
  const { connectDB, disconnectDB } = require('./config/db');
  connectDB()
    .then(() => seedDatabase())
    .then(() => disconnectDB())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
