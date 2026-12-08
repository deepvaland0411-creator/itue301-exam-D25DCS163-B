import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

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

function getTodayISO() {
  return new Date().toISOString().split('T')[0];
}

export default function BookAppointmentPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [cacheStatus, setCacheStatus] = useState('');

  // Controlled form inputs
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [timeSlot, setTimeSlot] = useState('09:00');
  const [visitType, setVisitType] = useState('in-person');

  const [bookedSlots, setBookedSlots] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let ignore = false;

    async function fetchDoctors() {
      setLoadingDoctors(true);
      setError('');
      try {
        const res = await apiClient.get('/doctors');
        if (ignore) return;
        const list = res.data.data || [];
        setDoctors(list);
        setCacheStatus(res.headers['x-cache'] || (res.data.cached ? 'HIT' : 'MISS'));

        const firstAvailable = list.find((d) => d.isAvailable) || list[0];
        if (firstAvailable) {
          setSelectedDoctorId(firstAvailable._id);
        }
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Failed to load doctors list.');
        }
      } finally {
        if (!ignore) setLoadingDoctors(false);
      }
    }

    fetchDoctors();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedDoctorId || !date) return;
    let ignore = false;

    async function fetchBookedSlots() {
      try {
        const res = await apiClient.get(
          `/doctors/${selectedDoctorId}/booked-slots?date=${date}`
        );
        if (!ignore) {
          setBookedSlots(res.data.data || []);
        }
      } catch {
        if (!ignore) setBookedSlots([]);
      }
    }

    fetchBookedSlots();
    return () => {
      ignore = true;
    };
  }, [selectedDoctorId, date]);

  // Derived during render (not stored in separate state)
  const selectedDoctor = doctors.find((doc) => doc._id === selectedDoctorId) || null;
  const payableFee = selectedDoctor
    ? visitType === 'video'
      ? Math.round(selectedDoctor.consultationFee * 0.8)
      : selectedDoctor.consultationFee
    : null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);

    try {
      const res = await apiClient.post('/appointments', {
        doctorId: selectedDoctorId,
        date,
        timeSlot,
        visitType,
      });

      const created = res.data.data;
      setSuccessMsg(
        `Appointment ${created.appointmentNo} booked with ${created.doctorId?.name} on ${created.date} at ${created.timeSlot} (Fee: ₹${created.fee}).`
      );
      setBookedSlots((prev) => [...prev, timeSlot]);
    } catch (err) {
      if (err.response?.status === 401) {
        logout();
        navigate('/', { replace: true });
        return;
      }
      setError(
        err.response?.data?.message || 'Could not complete booking. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-container">
      <div className="page-header">
        <div>
          <h1>Book an Appointment</h1>
          <p className="muted-text">
            Select a specialist, slot, and visit mode. Video visits receive a 20% fee discount.
          </p>
        </div>
        {cacheStatus && (
          <span className="cache-badge">Doctors API Cache: {cacheStatus}</span>
        )}
      </div>

      {loadingDoctors ? (
        <div className="card loading-state">
          <div className="spinner" />
          <p>Loading available doctors...</p>
        </div>
      ) : (
        <div className="booking-grid">
          <form onSubmit={handleSubmit} className="card form-stack">
            {error && <div className="alert-error">{error}</div>}
            {successMsg && (
              <div className="alert-success">
                <span>{successMsg}</span>{' '}
                <Link to="/my-appointments" className="inline-link">
                  View My Appointments →
                </Link>
              </div>
            )}

            <div className="form-group">
              <label htmlFor="doctor">Doctor</label>
              <select
                id="doctor"
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                required
              >
                <option value="">-- Choose a doctor --</option>
                {doctors.map((doc) => (
                  <option key={doc._id} value={doc._id} disabled={!doc.isAvailable}>
                    {doc.name} — {doc.specialization} (₹{doc.consultationFee})
                    {!doc.isAvailable ? ' [Unavailable]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="date">Date</label>
                <input
                  id="date"
                  type="date"
                  value={date}
                  min={getTodayISO()}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="timeSlot">Time Slot</label>
                <select
                  id="timeSlot"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  required
                >
                  {ALLOWED_TIME_SLOTS.map((slot) => {
                    const isBooked = bookedSlots.includes(slot);
                    return (
                      <option key={slot} value={slot}>
                        {slot} {isBooked ? '(Booked)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="visitType">Visit Type</label>
              <select
                id="visitType"
                value={visitType}
                onChange={(e) => setVisitType(e.target.value)}
                required
              >
                <option value="in-person">In-Person (Standard Fee)</option>
                <option value="video">Video Consultation (20% Off)</option>
              </select>
            </div>

            <div className="fee-summary" aria-live="polite">
              <span>Payable fee: {payableFee !== null ? `₹${payableFee}` : '₹__'}</span>
              {selectedDoctor && visitType === 'video' && (
                <small className="muted-text">
                  (80% of ₹{selectedDoctor.consultationFee} consultation fee)
                </small>
              )}
            </div>

            <button
              type="submit"
              className="btn-primary"
              disabled={submitting || !selectedDoctorId || !selectedDoctor?.isAvailable}
            >
              {submitting ? 'Booking Appointment...' : 'Confirm Appointment'}
            </button>
          </form>

          <aside className="card doctors-sidebar">
            <h3>Clinic Specialists</h3>
            <ul className="doctor-list">
              {doctors.map((doc) => (
                <li
                  key={doc._id}
                  className={`doctor-item ${
                    doc._id === selectedDoctorId ? 'selected' : ''
                  }`}
                >
                  <div>
                    <strong>{doc.name}</strong>
                    <div className="muted-text">{doc.specialization}</div>
                  </div>
                  <div className="doctor-meta">
                    <span>₹{doc.consultationFee}</span>
                    <span
                      className={`availability-dot ${
                        doc.isAvailable ? 'available' : 'unavailable'
                      }`}
                    >
                      {doc.isAvailable ? 'Available' : 'Unavailable'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}
    </section>
  );
}

