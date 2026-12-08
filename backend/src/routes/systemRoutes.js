const express = require('express');
const mongoose = require('mongoose');
const { getCacheMetrics } = require('../utils/cache');
const { appEvents } = require('../utils/events');

const router = express.Router();

// GET /api/v1/system/health
router.get('/health', (_req, res) => {
  res.json({
    success: true,
    service: 'MediSlot API',
    dbState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// GET /api/v1/system/metrics
router.get('/metrics', (_req, res) => {
  res.json({
    success: true,
    cache: getCacheMetrics(),
    backgroundEvents: appEvents.getEventLog(),
  });
});

module.exports = router;

