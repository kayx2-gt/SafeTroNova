const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, '../safetronova.db');
let db;

const initSQLite = () => {
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  // Create Users table
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      _id TEXT UNIQUE,
      firstName TEXT NOT NULL,
      lastName TEXT NOT NULL,
      middleName TEXT,
      userCode TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password TEXT,
      role TEXT NOT NULL,
      registered INTEGER DEFAULT 0,
      deleted INTEGER DEFAULT 0,
      deletedBy TEXT,
      deletedAt TEXT,
      passwordChangedAt TEXT,
      passwordChangedBy TEXT,
      emergencyContact TEXT,
      personalInfo TEXT,
      pushToken TEXT,
      lastSeenReport TEXT,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create Reports table
  db.exec(`
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      _id TEXT UNIQUE,
      user TEXT NOT NULL,
      type TEXT NOT NULL,
      location TEXT,
      status TEXT DEFAULT 'REPORTED',
      statusHistory TEXT,
      description TEXT,
      imageUri TEXT,
      message TEXT,
      syncedFromOffline INTEGER DEFAULT 0,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user) REFERENCES users(_id)
    )
  `);

  console.log('[SQLite] Database initialized and tables verified.');
  return db;
};

const getDB = () => {
  if (!db) return initSQLite();
  return db;
};

module.exports = {
  initSQLite,
  getDB,
  dbPath
};
