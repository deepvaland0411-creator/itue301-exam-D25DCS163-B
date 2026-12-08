const express = require('express');
const mongoose = require('mongoose');
const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const { authGuard } = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');
const validateAppointment = require('../middleware/validateAppointment');
const { calculateFee, STATUS_TRANSITIONS } = require('../utils/constants');
const { appEvents } = require('../utils/events');

const router = express.Router();

const NEXT_PROGRESS_STATUS = {
  booked: 'checked-in',
  'checked-in': 'in-consultation',
  'in-consultation': 'completed',
};

async function generateAppointmentNo() {
  const latest = await Appointment.findOne({}, { appointmentNo: 1 })
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  if (!latest || !latest.appointmentNo) {
    return 'APT-1001';
  }

  const numericPart = parseInt(latest.appointmentNo.replace('APT-', ''), 10);
  const nextNumber = Number.isNaN(numericPart) ? 1001 : numericPart + 1;
  return `APT-${nextNumber}`;
}

function findAppointmentQuery(identifier) {
  if (/^APT-\d{4,}$/i.test(identifier)) {
    return { appointmentNo: identifier.toUpperCase() };
  }
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    return { _id: identifier };
  }
  return { appointmentNo: identifier };
}

// POST /api/v1/appointments (Patient only)
router.post(
  '/',
  authGuard,
  authorize('patient'),
  validateAppointment,
  async (req, res, next) => {
    try {
      const { doctorId, date, timeSlot, visitType } = req.body;

      const doctor = await Doctor.findById(doctorId);
      if (!doctor) {
        return res.status(404).json({
          success: false,
          message: 'Selected doctor not found.',
        });
      }

      if (!doctor.isAvailable) {
        return res.status(400).json({
          success: false,
          message: `${doctor.name} is currently unavailable for bookings.`,
        });
      }

      const existingSlot = await Appointment.findOne({
        doctorId,
        date,
        timeSlot,
        status: { $ne: 'cancelled' },
      }).lean();

      if (existingSlot) {
        return res.status(409).json({
          success: false,
          message: `${doctor.name} is already booked on ${date} at ${timeSlot}. Please pick another slot.`,
        });
      }

      const fee = calculateFee(doctor.consultationFee, visitType);
      const appointmentNo = await generateAppointmentNo();

      const appointment = await Appointment.create({
        appointmentNo,
        patientId: req.user.id,
        doctorId: doctor._id,
        date,
        timeSlot,
        visitType,
        fee,
        status: 'booked',
      });

      await appointment.populate([
        { path: 'doctorId', select: 'name specialization consultationFee' },
        { path: 'patientId', select: 'name email phone' },
      ]);

      appEvents.emit('appointment:booked', {
        appointmentNo: appointment.appointmentNo,
        patientId: req.user.id,
        doctorId: doctor._id.toString(),
        doctorName: doctor.name,
        date: appointment.date,
        timeSlot: appointment.timeSlot,
        visitType: appointment.visitType,
        fee: appointment.fee,
      });

      return res.status(201).json({
        success: true,
        data: appointment,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// GET /api/v1/appointments/my (Patient only)
router.get('/my', authGuard, authorize('patient'), async (req, res, next) => {
  try {
    const appointments = await Appointment.find({ patientId: req.user.id })
      .populate('doctorId', 'name specialization consultationFee')
      .sort({ date: -1, timeSlot: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/v1/appointments/doctor (Doctor queue & appointments)
router.get('/doctor', authGuard, authorize('doctor', 'admin'), async (req, res, next) => {
  try {
    const { date, status, doctorId } = req.query;
    const filter = {};

    let doctorProfile = null;
    if (req.user.role === 'doctor') {
      doctorProfile = await Doctor.findOne({ userId: req.user.id }).lean();
      if (doctorProfile) {
        filter.doctorId = doctorProfile._id;
      } else if (doctorId) {
        filter.doctorId = doctorId;
      }
    } else if (doctorId) {
      filter.doctorId = doctorId;
    }

    if (date) filter.date = date;
    if (status) filter.status = status;

    const appointments = await Appointment.find(filter)
      .populate('patientId', 'name email phone')
      .populate('doctorId', 'name specialization consultationFee isAvailable')
      .sort({ date: 1, timeSlot: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      doctorProfile,
      data: appointments,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/appointments/:identifier/status (Doctor only - advance status)
router.patch(
  '/:identifier/status',
  authGuard,
  authorize('doctor'),
  async (req, res, next) => {
    try {
      const appointment = await Appointment.findOne(
        findAppointmentQuery(req.params.identifier)
      );

      if (!appointment) {
        return res.status(404).json({
          success: false,
          message: 'Appointment not found.',
        });
      }

      const nextStatus =
        req.body?.status || NEXT_PROGRESS_STATUS[appointment.status];

      if (!nextStatus) {
        return res.status(400).json({
          success: false,
          message: `Cannot advance appointment from '${appointment.status}'.`,
        });
      }

      const allowedNext = STATUS_TRANSITIONS[appointment.status] || [];
      if (!allowedNext.includes(nextStatus)) {
        return res.status(400).json({
          success: false,
          message: `Cannot transition appointment from '${appointment.status}' to '${nextStatus}'.`,
        });
      }

      const previousStatus = appointment.status;
      appointment.status = nextStatus;
      await appointment.save();

      await appointment.populate([
        { path: 'patientId', select: 'name email phone' },
        { path: 'doctorId', select: 'name specialization consultationFee' },
      ]);

      appEvents.emit('appointment:statusChanged', {
        appointmentNo: appointment.appointmentNo,
        previousStatus,
        newStatus: nextStatus,
      });

      return res.status(200).json({
        success: true,
        data: appointment,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// PATCH /api/v1/appointments/:identifier/cancel (Owner only)
router.patch('/:identifier/cancel', authGuard, async (req, res, next) => {
  try {
    const appointment = await Appointment.findOne(
      findAppointmentQuery(req.params.identifier)
    );

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found.',
      });
    }

    if (appointment.patientId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you can only cancel your own appointments.',
      });
    }

    if (appointment.status !== 'booked') {
      return res.status(400).json({
        success: false,
        message: `Only 'booked' appointments can be cancelled (current status: '${appointment.status}').`,
      });
    }

    appointment.status = 'cancelled';
    await appointment.save();

    await appointment.populate([
      { path: 'patientId', select: 'name email phone' },
      { path: 'doctorId', select: 'name specialization consultationFee' },
    ]);

    appEvents.emit('appointment:cancelled', {
      appointmentNo: appointment.appointmentNo,
      date: appointment.date,
      timeSlot: appointment.timeSlot,
    });

    return res.status(200).json({
      success: true,
      data: appointment,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
