const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const SQLiteBaseModel = require('../utils/SQLiteBaseModel');

const userSchema = mongoose.Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    middleName: { type: String },
    userCode: {
      type: String,
      required: true,
      unique: true,
      minlength: 7,
      maxlength: 7,
    },
    password: { type: String, required: false },
    role: {
      type: String,
      required: true,
      enum: ['Student', 'Teacher', 'Admin', 'Security Personnel'],
    },
    registered: { type: Boolean, default: false },
    deleted: { type: Boolean, default: false },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    deletedAt: { type: Date },
    passwordChangedAt: { type: Date },
    passwordChangedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    emergencyContact: {
      name: { type: String },
      relation: { type: String },
      number: { type: String },
      address: { type: String },
    },
    personalInfo: {
      levelGroup: { type: String },
      gradeLevel: { type: String },
      strandCourse: { type: String },
      contactNumber: { type: String },
    },
    pushToken: { type: String },
    lastSeenReport: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return false;
  return await bcrypt.compare(enteredPassword, this.password);
};

userSchema.pre('save', async function () {
  if (!this.isModified('password') || !this.password) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// SQLite bridge implementation
class UserSQLite extends SQLiteBaseModel {
  constructor() {
    super('users', userSchema.obj);
  }

  async create(data) {
    if (data.password) {
      const salt = await bcrypt.genSalt(10);
      data.password = await bcrypt.hash(data.password, salt);
    }
    return super.create(data);
  }

  // Wrap returned objects to include matchPassword
  _toMongo(row, options) {
    const user = super._toMongo(row, options);
    if (!user || options.lean) return user;

    user.matchPassword = async function (enteredPassword) {
      if (!this.password || !enteredPassword) return false;
      // Basic check: bcrypt hashes are usually long strings starting with $2
      if (this.password.length < 20) {
        console.log(`[Auth] Using plaintext comparison for user ${this.userCode}`);
        return this.password === enteredPassword;
      }
      return await bcrypt.compare(enteredPassword, this.password);
    };

    // Override save to ensure password hashing if it was changed to plaintext
    const originalSave = user.save;
    user.save = async function () {
      if (this.password && this.password.length < 20) {
        console.log(`[Auth] Hashing password for user ${this.userCode} before save`);
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
      }
      return originalSave.call(this);
    };

    return user;
  }
}

let dbMode = 'mongo';
try {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../db.config.json'), 'utf8'));
  dbMode = config.DB_MODE;
} catch (e) { }

const User = dbMode === 'mongo'
  ? mongoose.model('User', userSchema)
  : new UserSQLite();

module.exports = User;
