process.env.NODE_ENV = 'test';

const http = require('node:http');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedDatabase } = require('../src/seed');
const { cache, getCacheMetrics, resetCacheMetrics } = require('../src/utils/cache');
const { appEvents } = require('../src/utils/events');

async function main() {
  await connectDB();
  await seedDatabase();

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    cache.flushAll();
    resetCacheMetrics();

    // 1. Measure node-cache MISS vs HIT
    const missRes = await fetch(`${baseUrl}/doctors`);
    const missHeader = missRes.headers.get('x-cache');
    const missMs = Number(missRes.headers.get('x-response-time-ms'));
    await missRes.json();

    const hitTimes = [];
    for (let i = 0; i < 5; i += 1) {
      const hitRes = await fetch(`${baseUrl}/doctors`);
      hitTimes.push({
        cache: hitRes.headers.get('x-cache'),
        ms: Number(hitRes.headers.get('x-response-time-ms')),
      });
      await hitRes.json();
    }

    // 2. Measure EventEmitter non-blocking booking response vs background task completion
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
        date: '2026-12-20',
        timeSlot: '12:00',
        visitType: 'video',
      }),
    });
    const bookJson = await bookRes.json();
    const httpResponseMs = Number(process.hrtime.bigint() - bookStart) / 1e6;
    const responseReturnedAt = new Date().toISOString();

    // Allow background EventEmitter task to finish
    await new Promise((r) => setTimeout(r, 80));

    const eventEntry = appEvents
      .getEventLog()
      .find((e) => e.appointmentNo === bookJson.data.appointmentNo);

    console.log('=== MEDISLOT MEASURED EVIDENCE ===');
    console.log('1) node-cache GET /api/v1/doctors:');
    console.log(`   MISS -> X-Cache: ${missHeader}, Server-Time: ${missMs} ms`);
    console.log(
      `   HITS -> ${hitTimes.map((h) => `${h.cache}:${h.ms}ms`).join(', ')}`
    );
    console.log('   Cache Metrics:', JSON.stringify(getCacheMetrics()));
    console.log('2) EventEmitter Non-Blocking Background Work:');
    console.log(
      `   Booking HTTP Response: ${httpResponseMs.toFixed(2)} ms (returned at ${responseReturnedAt})`
    );
    console.log('   Background Event Log:', JSON.stringify(eventEntry));
  } finally {
    server.close();
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

