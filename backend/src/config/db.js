const mongoose = require('mongoose');

let memoryServer = null;

function maskMongoUri(uri) {
  return uri.replace(/(mongodb(?:\+srv)?:\/\/[^:]+:)[^@]+(@)/, '$1****$2');
}

async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return { mode: 'existing' };
  }

  const useMemoryOnly =
    process.env.NODE_ENV === 'test' || process.env.USE_MEMORY_DB === 'true';
  const mongoUri =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    'mongodb://127.0.0.1:27017/medislot';
  const allowFallback = process.env.USE_MEMORY_DB_FALLBACK !== 'false';
  const isAtlasUri = mongoUri.startsWith('mongodb+srv://');

  if (!useMemoryOnly) {
    try {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: isAtlasUri ? 10000 : 3000,
        family: isAtlasUri ? 4 : undefined,
      });
      console.log(
        `MongoDB connected (${isAtlasUri ? 'Atlas' : 'Local'}): ${maskMongoUri(mongoUri)}`
      );
      return { mode: isAtlasUri ? 'atlas' : 'mongodb', uri: maskMongoUri(mongoUri) };
    } catch (err) {
      if (!allowFallback) {
        throw err;
      }
      console.warn(
        `MongoDB connection failed (${err.message}). Starting in-memory MongoDB server...`
      );
    }
  }

  const { MongoMemoryServer } = require('mongodb-memory-server');
  memoryServer = await MongoMemoryServer.create();
  const memUri = memoryServer.getUri();
  await mongoose.connect(memUri);
  if (process.env.NODE_ENV !== 'test') {
    console.log(`MongoMemoryServer connected: ${memUri}`);
  }
  return { mode: 'memory', uri: memUri };
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

module.exports = {
  connectDB,
  disconnectDB,
};
