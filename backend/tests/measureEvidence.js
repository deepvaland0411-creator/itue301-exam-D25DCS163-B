process.env.NODE_ENV = 'test';

const http = require('node:http');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedDatabase } = require('../src/seed');
const { cache, resetCacheMetrics } = require('../src/utils/cache');
const { registerReminderListener } = require('../src/listeners/reminderListener');
const appointmentEvents = require('../src/events/appointmentEvents');

async function main() {
  registerReminderListener(2000);
  await connectDB();
  await seedDatabase();

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    resetCacheMetrics();

    // Measure 3 MISSes (del 'doctors:all' before each) and 3 HITs
    const misses = [];
    for (let i = 0; i < 3; i += 1) {
      cache.del('doctors:all');
      const t0 = process.hrtime.bigint();
      const res = await fetch(`${baseUrl}/doctors`);
      const wallMs = Number(process.hrtime.bigint() - t0) / 1e6;
      await res.json();
      misses.push({
        header: res.headers.get('x-cache'),
        serverMs: Number(res.headers.get('x-response-time-ms')),
        wallMs: Number(wallMs.toFixed(3)),
      });
    }

    const hits = [];
    for (let i = 0; i < 3; i += 1) {
      const t0 = process.hrtime.bigint();
      const res = await fetch(`${baseUrl}/doctors`);
      const wallMs = Number(process.hrtime.bigint() - t0) / 1e6;
      await res.json();
      hits.push({
        header: res.headers.get('x-cache'),
        serverMs: Number(res.headers.get('x-response-time-ms')),
        wallMs: Number(wallMs.toFixed(3)),
      });
    }

    const avgMiss = Number(
      (misses.reduce((s, r) => s + r.serverMs, 0) / misses.length).toFixed(3)
    );
    const avgHit = Number(
      (hits.reduce((s, r) => s + r.serverMs, 0) / hits.length).toFixed(3)
    );

    // Measure non-blocking POST /appointments vs 2s background reminder
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'patient@medislot.in',
        password: 'password123',
      }),
    });
    const { token } = await loginRes.json();

    const docsRes = await fetch(`${baseUrl}/doctors`);
    const docsJson = await docsRes.json();
    const doctorId = docsJson.data[0]._id;

    const bookStart = process.hrtime.bigint();
    const bookRes = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        doctorId,
        date: '2026-12-30',
        timeSlot: '12:00',
        visitType: 'video',
      }),
    });
    const bookJson = await bookRes.json();
    const httpResponseMs = Number(process.hrtime.bigint() - bookStart) / 1e6;

    console.log('=== TASK 5 MEASURED BENCHMARK ===');
    console.log('MISS runs (ms):', misses.map((m) => m.serverMs), 'Avg:', avgMiss);
    console.log('HIT runs (ms):', hits.map((h) => h.serverMs), 'Avg:', avgHit);
    console.log(`POST /appointments returned ${bookRes.status} in ${httpResponseMs.toFixed(2)} ms`);

    // Wait 2.2s so 2s simulated SMS reminder logs [REMINDER] start -> [REMINDER] done
    await new Promise((r) => setTimeout(r, 2200));
    console.log('Reminder history:', JSON.stringify(appointmentEvents.reminderHistory[0]));
  } finally {
    server.close();
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
