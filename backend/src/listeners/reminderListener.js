const appointmentEvents = require('../events/appointmentEvents');

let isRegistered = false;

function registerReminderListener(delayMs = 2000) {
  if (isRegistered) return;
  isRegistered = true;

  appointmentEvents.on('appointment-booked', async (payload) => {
    const startTs = new Date().toISOString();
    try {
      console.log(
        `[REMINDER] start [${startTs}] appointmentNo=${payload?.appointmentNo} doctor=${payload?.doctorName} date=${payload?.date} slot=${payload?.timeSlot}`
      );

      await new Promise((resolve) => setTimeout(resolve, delayMs));

      const doneTs = new Date().toISOString();
      console.log(
        `[REMINDER] done  [${doneTs}] SMS reminder sent for ${payload?.appointmentNo}`
      );

      appointmentEvents.recordReminder({
        appointmentNo: payload?.appointmentNo,
        status: 'sent',
        startedAt: startTs,
        completedAt: doneTs,
      });
    } catch (err) {
      console.error(
        `[REMINDER] error [${new Date().toISOString()}]`,
        err.message
      );
    }
  });
}

module.exports = { registerReminderListener };

