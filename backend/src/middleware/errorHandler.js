function errorHandler(err, _req, res, _next) {
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: errors[0] || 'Validation failed',
      errors,
    });
  }

  if (err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes('doctorId') && keys.includes('date') && keys.includes('timeSlot')) {
      return res.status(409).json({
        success: false,
        message: 'Appointment slot already booked for this doctor and date.',
      });
    }
    if (keys.includes('email')) {
      return res.status(409).json({
        success: false,
        message: 'Email already exists.',
      });
    }
    if (keys.includes('appointmentNo')) {
      return res.status(409).json({
        success: false,
        message: 'Appointment number already exists.',
      });
    }
    const field = keys[0] || 'field';
    return res.status(409).json({
      success: false,
      message: `Duplicate value for ${field}.`,
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `Invalid ${err.path}: ${err.value}`,
    });
  }

  if (
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerSelectionError' ||
    (err.message && err.message.includes('SSL alert'))
  ) {
    return res.status(503).json({
      success: false,
      message:
        'MongoDB connection failed (IP not allowlisted or network unreachable).',
    });
  }

  const statusCode = err.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 ? 'Internal Server Error' : err.message,
  });
}

module.exports = errorHandler;
