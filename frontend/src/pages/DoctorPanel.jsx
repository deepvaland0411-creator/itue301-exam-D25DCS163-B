import { useEffect, useState } from 'react';
import apiClient from '../api/client';

const NEXT_STATUS_ACTION = {
  booked: { next: 'checked-in', label: 'Check In' },
  'checked-in': { next: 'in-consultation', label: 'Start Consultation' },
  'in-consultation': { next: 'completed', label: 'Complete Visit' },
};

const STATUS_BADGE_COLORS = {
  booked: '#1d4ed8',
  'checked-in': '#0f766e',
  'in-consultation': '#c2410c',
  completed: '#15803d',
  cancelled: '#475569',
};

export default function DoctorPanel() {
  const [appointments, setAppointments] = useState([]);
  const [doctorProfile, setDoctorProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState('');

  useEffect(() => {
    let ignore = false;

    async function fetchDoctorQueue() {
      setLoading(true);
      setError('');
      try {
        const res = await apiClient.get('/appointments/doctor');
        if (!ignore) {
          setAppointments(res.data.data || []);
          setDoctorProfile(res.data.doctorProfile || null);
        }
      } catch (err) {
        if (!ignore) {
          setError(
            err.response?.data?.message || 'Failed to load doctor queue.'
          );
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    fetchDoctorQueue();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleStatusTransition(appointmentNo, nextStatus) {
    setUpdatingId(appointmentNo);
    setError('');
    try {
      const res = await apiClient.patch(`/appointments/${appointmentNo}/status`, {
        status: nextStatus,
      });
      const updated = res.data.data;
      setAppointments((prev) =>
        prev.map((apt) =>
          apt.appointmentNo === appointmentNo ? updated : apt
        )
      );
    } catch (err) {
      setError(
        err.response?.data?.message || `Failed to update ${appointmentNo}.`
      );
    } finally {
      setUpdatingId('');
    }
  }

  async function handleToggleAvailability() {
    if (!doctorProfile) return;
    setError('');
    try {
      const res = await apiClient.patch(
        `/doctors/${doctorProfile._id}/availability`,
        { isAvailable: !doctorProfile.isAvailable }
      );
      setDoctorProfile(res.data.data);
    } catch (err) {
      setError(
        err.response?.data?.message || 'Failed to update availability.'
      );
    }
  }

  const counts = appointments.reduce(
    (acc, apt) => {
      acc[apt.status] = (acc[apt.status] || 0) + 1;
      return acc;
    },
    {}
  );

  return (
    <section className="page-container">
      <div className="page-header">
        <div>
          <h1>Doctor Panel</h1>
          <p className="muted-text">
            {doctorProfile
              ? `${doctorProfile.name} · ${doctorProfile.specialization}`
              : 'Manage clinic patient queue and consultation statuses.'}
          </p>
        </div>

        {doctorProfile && (
          <button
            type="button"
            className={
              doctorProfile.isAvailable ? 'btn-secondary' : 'btn-primary'
            }
            onClick={handleToggleAvailability}
          >
            Status:{' '}
            {doctorProfile.isAvailable ? 'Available (Set Away)' : 'Unavailable (Set Available)'}
          </button>
        )}
      </div>

      <div className="stats-row">
        <div className="stat-card">
          <span className="stat-label">Booked</span>
          <strong className="stat-value">{counts.booked || 0}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Checked-in</span>
          <strong className="stat-value">{counts['checked-in'] || 0}</strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">In Consultation</span>
          <strong className="stat-value">
            {counts['in-consultation'] || 0}
          </strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">Completed</span>
          <strong className="stat-value">{counts.completed || 0}</strong>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {loading ? (
        <div className="card loading-state">
          <div className="spinner" />
          <p>Loading patient queue...</p>
        </div>
      ) : appointments.length === 0 ? (
        <div className="card empty-state">
          <p>No appointments scheduled in the queue.</p>
        </div>
      ) : (
        <div className="card table-wrapper">
          <div style={{ padding: '1rem 1rem 0.5rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>
              Appointment Status Updates
            </h2>
            <p className="muted-text">
              Move patients from booked → checked-in → in-consultation → completed.
            </p>
          </div>
          <table className="queue-table">
            <thead>
              <tr>
                <th>Appointment</th>
                <th>Patient</th>
                <th>Date & Slot</th>
                <th>Visit</th>
                <th>Fee</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {appointments.map((apt) => {
                const action = NEXT_STATUS_ACTION[apt.status];
                return (
                  <tr key={apt._id || apt.appointmentNo}>
                    <td>
                      <strong>{apt.appointmentNo}</strong>
                    </td>
                    <td>
                      <div>{apt.patientId?.name || 'Patient'}</div>
                      <small className="muted-text">
                        {apt.patientId?.phone || apt.patientId?.email}
                      </small>
                    </td>
                    <td>
                      {apt.date} · <strong>{apt.timeSlot}</strong>
                    </td>
                    <td>
                      {apt.visitType === 'video' ? (
                        <span className="video-tag">VIDEO</span>
                      ) : (
                        <span>in-person</span>
                      )}
                    </td>
                    <td>₹{apt.fee}</td>
                    <td>
                      <span
                        className="status-pill"
                        style={{
                          color: STATUS_BADGE_COLORS[apt.status] || '#475569',
                          borderColor:
                            STATUS_BADGE_COLORS[apt.status] || '#cbd5e1',
                          backgroundColor: '#f8fafc',
                        }}
                      >
                        {apt.status}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        {action && (
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            disabled={updatingId === apt.appointmentNo}
                            onClick={() =>
                              handleStatusTransition(
                                apt.appointmentNo,
                                action.next
                              )
                            }
                          >
                            {updatingId === apt.appointmentNo
                              ? 'Updating...'
                              : action.label}
                          </button>
                        )}
                        {apt.status === 'booked' && (
                          <button
                            type="button"
                            className="btn-cancel btn-sm"
                            disabled={updatingId === apt.appointmentNo}
                            onClick={() =>
                              handleStatusTransition(
                                apt.appointmentNo,
                                'cancelled'
                              )
                            }
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

