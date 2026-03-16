const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { initSQLite, dbPath } = require('./sqliteDB');

const configPath = path.join(__dirname, '../db.config.json');

const getConfig = () => {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return { DB_MODE: 'mongo' };
  }
};

const saveConfig = (config) => {
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
};

const askQuestion = (query) => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => rl.question(query, (ans) => {
    rl.close();
    resolve(ans);
  }));
};

const connectDB = async () => {
  let config = getConfig();

  // Handle manual switch commands
  if (process.argv.includes('switch-to-mongo')) {
    console.log('[Database] Manual switch to MongoDB requested...');
    config.DB_MODE = 'mongo';
    saveConfig(config);
  } else if (process.argv.includes('switch-to-sqlite')) {
    console.log('[Database] Manual switch to SQLite requested...');
    config.DB_MODE = 'sqlite';
    saveConfig(config);
  }

  if (config.DB_MODE === 'sqlite') {
    console.log('[Database] Using SQLite (persisted preference)');
    initSQLite();
    return;
  }

  try {
    // Attempt MongoDB connection
    console.log('[Database] Attempting MongoDB connection...');
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 5000 // 5 second timeout for detection
    });
    console.log(`[Database] MongoDB Connected: ${conn.connection.host}`);

    if (config.DB_MODE !== 'mongo') {
      config.DB_MODE = 'mongo';
      saveConfig(config);
    }
  } catch (error) {
    console.error(`[Database] MongoDB Connection Failed: ${error.message}`);

    // Fallback logic
    if (fs.existsSync(dbPath)) {
      console.log('[Database] SQLite database found. Falling back automatically.');
      config.DB_MODE = 'sqlite';
      saveConfig(config);
      initSQLite();
    } else {
      console.log('----------------------------------------------------');
      const answer = await askQuestion('MongoDB not detected. Create SQLite database instead? (YES/NO): ');
      console.log('----------------------------------------------------');

      if (answer.toUpperCase() === 'YES' || answer.toUpperCase() === 'Y') {
        console.log('[Database] Creating SQLite database...');
        config.DB_MODE = 'sqlite';
        saveConfig(config);
        initSQLite();
      } else {
        console.warn('[Database] Continuing without a connected database. Some features will fail.');
      }
    }
  }
};

module.exports = connectDB;
