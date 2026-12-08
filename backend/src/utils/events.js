const EventEmitter = require('events');

class MediSlotEventEmitter extends EventEmitter {
  constructor() {
    super();
    this.eventLog = [];
    this.maxLogEntries = 100;
    this.registerListeners();
  }

  recordLog(entry) {
    this.eventLog.unshift(entry);
    if (this.eventLog.length > this.maxLogEntries) {
      this.eventLog.pop();
    }
  }

  /**
   * Dispatches non-blocking asynchronous background work using setImmediate.
   */
  runBackgroundTask(eventName, payload, taskFn) {
    const emittedAt = Date.now();
    setImmediate(async () => {
      try {
        const result = await taskFn(payload);
        const completedAt = Date.now();
        this.recordLog({
          event: eventName,
          appointmentNo: payload.appointmentNo,
          status: 'processed',
          emittedAt: new Date(emittedAt).toISOString(),
          completedAt: new Date(completedAt).toISOString(),
          backgroundDurationMs: completedAt - emittedAt,
          detail: result,
        });
      } catch (err) {
        this.recordLog({
          event: eventName,
          appointmentNo: payload.appointmentNo,
          status: 'failed',
          emittedAt: new Date(emittedAt).toISOString(),
          error: err.message,
        });
      }
    });
  }

  registerListeners() {
    this.on('appointment:booked', (payload) => {
      this.runBackgroundTask('appointment:booked', payload, async (data) => {
        // Simulate non-blocking notification dispatch (SMS/Email confirmation)
        await new Promise((resolve) => setTimeout(resolve, 25));
        const message = `Confirmation sent for ${data.appointmentNo} (${data.visitType}, ₹${data.fee}) on ${data.date} at ${data.timeSlot}`;
        if (process.env.NODE_ENV !== 'test') {
          console.log(`[EventEmitter] appointment:booked -> ${message}`);
        }
        return message;
      });
    });

    this.on('appointment:statusChanged', (payload) => {
      this.runBackgroundTask('appointment:statusChanged', payload, async (data) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        const message = `Status update for ${data.appointmentNo}: ${data.previousStatus} -> ${data.newStatus}`;
        if (process.env.NODE_ENV !== 'test') {
          console.log(`[EventEmitter] appointment:statusChanged -> ${message}`);
        }
        return message;
      });
    });

    this.on('appointment:cancelled', (payload) => {
      this.runBackgroundTask('appointment:cancelled', payload, async (data) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        const message = `Cancellation notice sent for ${data.appointmentNo}; slot ${data.date} ${data.timeSlot} released`;
        if (process.env.NODE_ENV !== 'test') {
          console.log(`[EventEmitter] appointment:cancelled -> ${message}`);
        }
        return message;
      });
    });
  }

  getEventLog() {
    return this.eventLog;
  }

  clearEventLog() {
    this.eventLog = [];
  }
}

const appEvents = new MediSlotEventEmitter();

module.exports = {
  MediSlotEventEmitter,
  appEvents,
};

