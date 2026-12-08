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

const FORWARD_STATUS_TRANSITIONS = {
  booked: 'checked-in',
  'checked-in': 'in-consultation',
  'in-consultation': 'completed',
};

/**
 * Normalizes a YYYY-MM-DD string or Date object to midnight UTC Date.
 */
function normalizeDateToMidnightUTC(dateInput) {
  if (dateInput instanceof Date) {
    if (Number.isNaN(dateInput.getTime())) return dateInput;
    return new Date(
      Date.UTC(
        dateInput.getUTCFullYear(),
        dateInput.getUTCMonth(),
        dateInput.getUTCDate()
      )
    );
  }
  if (typeof dateInput === 'string') {
    const match = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return new Date(
        Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      );
    }
    const parsed = new Date(dateInput);
    if (!Number.isNaN(parsed.getTime())) {
      return new Date(
        Date.UTC(
          parsed.getUTCFullYear(),
          parsed.getUTCMonth(),
          parsed.getUTCDate()
        )
      );
    }
  }
  return dateInput;
}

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
  FORWARD_STATUS_TRANSITIONS,
  normalizeDateToMidnightUTC,
  calculateFee,
};
