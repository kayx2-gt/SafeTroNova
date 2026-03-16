//EmergencyReport.js
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const SQLiteBaseModel = require('../utils/SQLiteBaseModel');

const emergencyReportSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },
    type: {
      type: String,
      required: true,
      enum: ['medical', 'fire', 'earthquake', 'security', 'accident', 'other', 'Medical', 'Fire', 'Earthquake', 'Security', 'Accident', 'Other'],
    },
    location: {
      description: { type: String },
      // 2D map coordinates (percentage values 0..100 of image width/height)
      x: { type: Number },
      y: { type: Number },
      // GPS coordinates (for mobile app compatibility)
      latitude: { type: Number },
      longitude: { type: Number },
    },
    status: {
      type: String,
      required: true,
      enum: ['REPORTED', 'ACKNOWLEDGED', 'RESPONDING', 'RESOLVED'],
      default: 'REPORTED',
    },
    statusHistory: [
      {
        status: String,
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    // Optional description for additional context
    description: {
      type: String,
    },
    // Optional image URI (for mobile reports)
    imageUri: {
      type: String,
    },
    // Optional user message/details
    message: {
      type: String,
    },
    // Flag to indicate if this was synced from offline
    syncedFromOffline: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// SQLite bridge implementation
class EmergencyReportSQLite extends SQLiteBaseModel {
  constructor() {
    super('reports', emergencyReportSchema.obj);
  }

  // Enhanced populate for EmergencyReport
  async _populate(items, paths) {
    if (!items) return items;
    const isArray = Array.isArray(items);
    const results = isArray ? items : [items];
    const User = require('./User');

    for (const item of results) {
      if (paths.includes('user') && item.user) {
        item.user = await User.findById(item.user);
      }
      if (paths.includes('statusHistory.updatedBy') && item.statusHistory) {
        for (const history of item.statusHistory) {
          if (history.updatedBy) {
            history.updatedBy = await User.findById(history.updatedBy);
          }
        }
      }
    }
    return isArray ? results : results[0];
  }

  async findById(id) {
    return super.findById(id);
  }
}

let dbMode = 'mongo';
try {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../db.config.json'), 'utf8'));
  dbMode = config.DB_MODE;
} catch (e) { }

const EmergencyReport = dbMode === 'mongo'
  ? mongoose.model('EmergencyReport', emergencyReportSchema)
  : new EmergencyReportSQLite();

module.exports = EmergencyReport;