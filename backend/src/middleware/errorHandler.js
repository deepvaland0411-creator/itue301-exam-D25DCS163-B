function errorHandler(err, _req, res, _next) {
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: details[0] || 'Validation failed',
      errors: details,
    });
  }

  if (err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes('doctorId') && keys.includes('date') && keys.includes('timeSlot')) {
      return res.status(409).json({
        success: false,
        message: 'This doctor already has an active appointment at the selected date and time slot.',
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
        'MongoDB Atlas connection failed (IP not allowlisted or network changed). Add 0.0.0.0/0 or your current IP in Atlas Network Access.',
    });
  }

  const statusCode = err.statusCode || 500;
  return res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
}

module.exports = errorHandler;

