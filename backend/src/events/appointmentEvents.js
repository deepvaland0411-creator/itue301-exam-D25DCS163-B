const EventEmitter = require('events');

class AppointmentEvents extends EventEmitter {
  constructor() {
    super();
    this.reminderHistory = [];
  }

  recordReminder(entry) {
    this.reminderHistory.unshift(entry);
    if (this.reminderHistory.length > 100) {
      this.reminderHistory.pop();
    }
  }
}

module.exports = new AppointmentEvents();

