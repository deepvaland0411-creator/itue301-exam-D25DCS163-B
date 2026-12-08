require('dotenv').config();
const app = require('./app');
const { connectDB } = require('./config/db');
const { seedDatabase } = require('./seed');
const User = require('./models/User');
const Appointment = require('./models/Appointment');
const { registerReminderListener } = require('./listeners/reminderListener');

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    registerReminderListener();
    await connectDB();
    await Promise.all([User.syncIndexes(), Appointment.syncIndexes()]);
    await seedDatabase();

    app.listen(PORT, () => {
      console.log(`MediSlot backend running at http://localhost:${PORT}/api/v1`);
    });
  } catch (err) {
    console.error('Failed to start MediSlot backend:', err);
    process.exit(1);
  }
}

startServer();
