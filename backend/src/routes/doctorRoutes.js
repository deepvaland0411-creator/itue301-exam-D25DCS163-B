const express = require('express');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const { authGuard } = require('../middleware/authGuard');
const authorize = require('../middleware/authorize');
const { normalizeDateToMidnightUTC } = require('../utils/constants');
const {
  cache,
  recordCacheTiming,
  invalidateDoctorCache,
} = require('../utils/cache');

const router = express.Router();

// GET /api/v1/doctors (Public - cached with node-cache)
router.get('/', async (req, res, next) => {
  const startNs = process.hrtime.bigint();
  try {
    const { specialization, available } = req.query;
    const cacheKey =
      !specialization && !available
        ? 'doctors:all'
        : `doctors:list:${specialization || 'all'}:${available || 'all'}`;

    const cachedDoctors = cache.get(cacheKey);
    if (cachedDoctors) {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      recordCacheTiming('HIT', durationMs);
      res.set('X-Cache', 'HIT');
      res.set('X-Response-Time-Ms', durationMs.toFixed(3));
      return res.json({
        success: true,
        cached: true,
        responseTimeMs: Number(durationMs.toFixed(3)),
        data: cachedDoctors,
      });
    }

    const filter = {};
    if (specialization) {
      filter.specialization = new RegExp(specialization.trim(), 'i');
    }
    if (available === 'true') {
      filter.isAvailable = true;
    } else if (available === 'false') {
      filter.isAvailable = false;
    }

    const doctors = await Doctor.find(filter).sort({ name: 1 }).lean();
    cache.set(cacheKey, doctors, 60);

    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    recordCacheTiming('MISS', durationMs);
    res.set('X-Cache', 'MISS');
    res.set('X-Response-Time-Ms', durationMs.toFixed(3));
    return res.json({
      success: true,
      cached: false,
      responseTimeMs: Number(durationMs.toFixed(3)),
      data: doctors,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/v1/doctors/:id (cached with node-cache)
router.get('/:id', async (req, res, next) => {
  const startNs = process.hrtime.bigint();
  try {
    const cacheKey = `doctors:id:${req.params.id}`;
    const cachedDoctor = cache.get(cacheKey);
    if (cachedDoctor) {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      recordCacheTiming('HIT', durationMs);
      res.set('X-Cache', 'HIT');
      res.set('X-Response-Time-Ms', durationMs.toFixed(3));
      return res.json({
        success: true,
        cached: true,
        responseTimeMs: Number(durationMs.toFixed(3)),
        data: cachedDoctor,
      });
    }

    const doctor = await Doctor.findById(req.params.id).lean();
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: 'Doctor not found.',
      });
    }

    cache.set(cacheKey, doctor);
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    recordCacheTiming('MISS', durationMs);
    res.set('X-Cache', 'MISS');
    res.set('X-Response-Time-Ms', durationMs.toFixed(3));
    return res.json({
      success: true,
      cached: false,
      responseTimeMs: Number(durationMs.toFixed(3)),
      data: doctor,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/v1/doctors/:id/booked-slots?date=YYYY-MM-DD
router.get('/:id/booked-slots', async (req, res, next) => {
  try {
    const { date } = req.query;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        success: false,
        message: 'Query parameter date (YYYY-MM-DD) is required.',
      });
    }

    const normalizedDate = normalizeDateToMidnightUTC(date);
    const activeAppointments = await Appointment.find({
      doctorId: req.params.id,
      date: normalizedDate,
      status: { $ne: 'cancelled' },
    })
      .select('timeSlot -_id')
      .lean();

    return res.json({
      success: true,
      data: activeAppointments.map((a) => a.timeSlot),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/v1/doctors (admin only)
router.post('/', authGuard, authorize('admin'), async (req, res, next) => {
  try {
    const { name, specialization, consultationFee, isAvailable, userId } = req.body;
    const doctor = await Doctor.create({
      name,
      specialization,
      consultationFee,
      isAvailable: isAvailable !== undefined ? isAvailable : true,
      userId: userId || null,
    });

    invalidateDoctorCache();

    return res.status(201).json({
      success: true,
      data: doctor,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/doctors/:id (Doctor - toggle isAvailable)
router.patch('/:id', authGuard, authorize('doctor'), async (req, res, next) => {
  try {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: 'Doctor not found.',
      });
    }

    if (typeof req.body?.isAvailable === 'boolean') {
      doctor.isAvailable = req.body.isAvailable;
    } else {
      doctor.isAvailable = !doctor.isAvailable;
    }

    await doctor.save();
    cache.del('doctors:all');
    invalidateDoctorCache();

    return res.status(200).json({
      success: true,
      data: doctor,
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/v1/doctors/:id/availability (doctor or admin)
router.patch(
  '/:id/availability',
  authGuard,
  authorize('doctor', 'admin'),
  async (req, res, next) => {
    try {
      const { isAvailable } = req.body;
      if (typeof isAvailable !== 'boolean') {
        return res.status(400).json({
          success: false,
          message: 'isAvailable must be a boolean.',
        });
      }

      const doctor = await Doctor.findByIdAndUpdate(
        req.params.id,
        { isAvailable },
        { new: true, runValidators: true }
      );

      if (!doctor) {
        return res.status(404).json({
          success: false,
          message: 'Doctor not found.',
        });
      }

      invalidateDoctorCache();

      return res.json({
        success: true,
        data: doctor,
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
