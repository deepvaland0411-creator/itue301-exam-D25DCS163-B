const User = require('./models/User');
const Doctor = require('./models/Doctor');
const Appointment = require('./models/Appointment');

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

  const today = new Date().toISOString().split('T')[0];

  await Appointment.create([
    {
      appointmentNo: 'APT-1001',
      patientId: patient._id,
      doctorId: doctors[0]._id,
      date: today,
      timeSlot: '09:00',
      visitType: 'in-person',
      fee: 500,
      status: 'booked',
    },
    {
      appointmentNo: 'APT-1002',
      patientId: patient._id,
      doctorId: doctors[1]._id,
      date: today,
      timeSlot: '10:00',
      visitType: 'video',
      fee: 640,
      status: 'checked-in',
    },
    {
      appointmentNo: 'APT-1003',
      patientId: patient2._id,
      doctorId: doctors[0]._id,
      date: today,
      timeSlot: '10:30',
      visitType: 'video',
      fee: 400,
      status: 'in-consultation',
    },
    {
      appointmentNo: 'APT-1004',
      patientId: patient._id,
      doctorId: doctors[2]._id,
      date: today,
      timeSlot: '11:00',
      visitType: 'in-person',
      fee: 600,
      status: 'completed',
    },
    {
      appointmentNo: 'APT-1005',
      patientId: patient._id,
      doctorId: doctors[3]._id,
      date: today,
      timeSlot: '11:30',
      visitType: 'video',
      fee: 360,
      status: 'cancelled',
    },
  ]);

  console.log('Seeded initial MediSlot users, doctors, and appointments.');
}

module.exports = { seedDatabase };

