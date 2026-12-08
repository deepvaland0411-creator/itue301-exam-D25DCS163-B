const express = require('express');
const mongoose = require('mongoose');
const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const { authGuard } = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');
const validateAppointment = require('../middleware/validateAppointment');
const {
  calculateFee,
  FORWARD_STATUS_TRANSITIONS,
  normalizeDateToMidnightUTC,
} = require('../utils/constants');
const { appEvents } = require('../utils/events');
const appointmentEvents = require('../events/appointmentEvents');

const router = express.Router();

function generateAppointmentNo() {
  const randomDigits = Math.floor(100 + Math.random() * 900);
  return `MS${Date.now()}${randomDigits}`;
}

function findAppointmentQuery(identifier) {
  if (mongoose.Types.ObjectId.isValid(identifier)) {
    return { _id: identifier };
  }
  return { appointmentNo: identifier.toUpperCase() };
}

// POST /api/v1/appointments (Patient only)
router.post(
  '/',
  authGuard,
  authorize('patient'),
  validateAppointment,
  async (req, res, next) => {
    try {
      const { doctorId, date, timeSlot, visitType = 'in-person' } = req.body;

      // a) 400 if doctor does not exist or isAvailable is false
      const doctor = await Doctor.findById(doctorId);
      if (!doctor || !doctor.isAvailable) {
        return res.status(400).json({
          success: false,
          message: !doctor
            ? 'Selected doctor does not exist.'
            : `${doctor.name} is currently unavailable for bookings.`,
        });
      }

      // b) Normalize date to midnight UTC and check for non-cancelled clash
      const normalizedDate = normalizeDateToMidnightUTC(date);
      const existingSlot = await Appointment.findOne({
        doctorId,
        date: normalizedDate,
        timeSlot,
        status: { $ne: 'cancelled' },
      }).lean();

      if (existingSlot) {
        return res.status(409).json({
          success: false,
          message: `${doctor.name} is already booked on ${date} at ${timeSlot}. Please pick another slot.`,
        });
      }

      // c) Compute fee server-side (ignore client-sent fee)
      const fee = calculateFee(doctor.consultationFee, visitType);

      // d) Generate unique appointmentNo and save
      const appointmentNo = generateAppointmentNo();

      const appointment = await Appointment.create({
        appointmentNo,
        patientId: req.user.id,
        doctorId: doctor._id,
        date: normalizedDate,
        timeSlot,
        visitType,
        fee,
        status: 'booked',
      });

      await appointment.populate([
        { path: 'doctorId', select: 'name specialization consultationFee' },
        { path: 'patientId', select: 'name email phone' },
      ]);

      const formattedDate = appointment.date.toISOString().split('T')[0];

      appointmentEvents.emit('appointment-booked', {
        appointmentNo: appointment.appointmentNo,
        doctorName: doctor.name,
        date: formattedDate,
        timeSlot: appointment.timeSlot,
      });

      appEvents.emit('appointment:booked', {
        appointmentNo: appointment.appointmentNo,
        patientId: req.user.id,
        doctorId: doctor._id.toString(),
        doctorName: doctor.name,
        date: formattedDate,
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
      .sort({ date: -1 })
      .populate('doctorId', 'name specialization')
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

    if (date) filter.date = normalizeDateToMidnightUTC(date);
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

// PATCH /api/v1/appointments/:identifier/status (Doctor only - strict forward-only)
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

      const expectedNext = FORWARD_STATUS_TRANSITIONS[appointment.status];
      if (!expectedNext) {
        return res.status(400).json({
          success: false,
          message: `Cannot advance appointment from '${appointment.status}'.`,
        });
      }

      const requestedStatus = req.body?.status || expectedNext;
      if (requestedStatus !== expectedNext) {
        return res.status(400).json({
          success: false,
          message: `Invalid status transition: '${appointment.status}' can only move forward to '${expectedNext}'.`,
        });
      }

      const previousStatus = appointment.status;
      appointment.status = expectedNext;
      await appointment.save();

      await appointment.populate([
        { path: 'patientId', select: 'name email phone' },
        { path: 'doctorId', select: 'name specialization consultationFee' },
      ]);

      appEvents.emit('appointment:statusChanged', {
        appointmentNo: appointment.appointmentNo,
        previousStatus,
        newStatus: expectedNext,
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
      { path: 'doctorId', select: 'name specialization' },
    ]);

    appEvents.emit('appointment:cancelled', {
      appointmentNo: appointment.appointmentNo,
      date: appointment.date.toISOString().split('T')[0],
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
