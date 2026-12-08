const ALLOWED_TIME_SLOTS = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
];

const VISIT_TYPES = ['in-person', 'video'];

const APPOINTMENT_STATUSES = [
  'booked',
  'checked-in',
  'in-consultation',
  'completed',
  'cancelled',
];

const USER_ROLES = ['patient', 'doctor', 'admin'];

const STATUS_TRANSITIONS = {
  booked: ['checked-in', 'cancelled'],
  'checked-in': ['in-consultation', 'cancelled'],
  'in-consultation': ['completed'],
  completed: [],
  cancelled: [],
};

/**
 * Computes payable fee: full consultationFee for in-person, 80% rounded to nearest rupee for video.
 */
function calculateFee(consultationFee, visitType) {
  if (typeof consultationFee !== 'number' || Number.isNaN(consultationFee)) {
    throw new Error('Invalid consultationFee');
  }
  return visitType === 'video'
    ? Math.round(consultationFee * 0.8)
    : Math.round(consultationFee);
}

module.exports = {
  ALLOWED_TIME_SLOTS,
  VISIT_TYPES,
  APPOINTMENT_STATUSES,
  USER_ROLES,
  STATUS_TRANSITIONS,
  calculateFee,
};

