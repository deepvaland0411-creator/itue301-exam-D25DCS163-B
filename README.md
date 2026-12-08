# MediSlot — Clinic Appointment Booking System

Full-stack MERN implementation for **SET B: MediSlot Clinic Appointment Booking System** (ITUE301).

## Project Structure

- `backend/` — Express + Mongoose REST API (`/api/v1`)
  - `src/models/` — `User`, `Doctor`, `Appointment` (exact MongoDB collection names, schema validation: `required`, `unique`, `enum`, `min`/`max`, `match`, plus partial unique compound index preventing double-booking)
  - `src/middleware/` — `requestLogger`, `authGuard`, `authorize(role)`, `errorHandler`
  - `src/utils/` — `cache.js` (`node-cache`), `events.js` (`MediSlotEventEmitter`), `constants.js` (allowed slots, fee rule)
  - `src/routes/` — `authRoutes.js`, `doctorRoutes.js`, `appointmentRoutes.js`, `systemRoutes.js`
  - `tests/` — `api.test.js` (integration tests) and `measureEvidence.js` (measured cache & EventEmitter benchmarks)
- `frontend/` — React + Vite frontend
  - `src/context/AuthContext.jsx` — Global auth state (`user`, `token`, `role`, `login()`, `logout()`)
  - `src/components/` — `AppointmentCard.jsx`, `NavBar.jsx`, `ProtectedRoute.jsx`
  - `src/pages/` — `LoginPage.jsx`, `BookAppointmentPage.jsx`, `MyAppointmentsPage.jsx`, `DoctorPanel.jsx` (lazy-loaded via `React.lazy` + `Suspense`)

## Running Locally

### 1. Backend
```bash
cd backend
npm install
npm start
```
Runs at `http://localhost:5000/api/v1`. Uses `MONGODB_URI` from `.env` and falls back to `mongodb-memory-server` automatically if local MongoDB is unavailable.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Runs at `http://localhost:5173`.

### Demo Credentials (password: `password123`)
- **Patient:** `patient@medislot.in`
- **Doctor:** `doctor@medislot.in`
- **Admin:** `admin@medislot.in`

## Verification Commands
```bash
# Backend integration tests
cd backend && npm test

# Measured cache & EventEmitter benchmark
cd backend && npm run measure

# Frontend production build (verifies lazy-loaded DoctorPanel chunk)
cd frontend && npm run build
```

## Lazy Loading Build Size Comparison (`DoctorPanel`)

| Build Mode | Main JS Bundle | Separate `DoctorPanel` Chunk |
| --- | --- | --- |
| Before (eager static import) | `345.80 kB` (`111.75 kB` gzip) | None (bundled in main JS) |
| After (`React.lazy` + `Suspense`) | `342.14 kB` (`111.24 kB` gzip) | `4.96 kB` (`1.67 kB` gzip) — `dist/assets/DoctorPanel-CZKQs160.js` |

## Richardson Maturity Model

**Level 2 (HTTP Verbs & Status Codes):** The API exposes plural resource-oriented URIs (`/api/v1/doctors`, `/api/v1/appointments`) combined with appropriate HTTP methods (`GET`, `POST`, `PATCH`) and semantic HTTP status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`, `500`). It does not include HATEOAS hypermedia controls (`_links`) in responses, which keeps it at Level 2 rather than Level 3.

