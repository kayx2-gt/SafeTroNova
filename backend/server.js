const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { Server } = require('socket.io');

// Load environment variables early
dotenv.config();

const connectDB = require('./config/db');

const startServer = async () => {
  // 1. Initialize Database (Potential Fallback Prompt here)
  await connectDB();

  // 2. Now import components that depend on the database mode
  const User = require('./models/User');
  const EmergencyReport = require('./models/EmergencyReport');
  const authRoutes = require('./routes/authRoutes');
  const reportRoutes = require('./routes/reportRoutes');
  const notificationRoutes = require('./routes/notificationRoutes');
  const { setIO } = require('./controllers/reportController');
  const { sendPushNotification } = require('./utils/notification');

  const app = express();
  const server = http.createServer(app);

  // ============================================
  // SOCKET.IO CONFIGURATION
  // ============================================
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    transports: ['websocket', 'polling'],
  });

  app.use(cors());
  app.use(express.json());

  // ============================================
  // ROUTES
  // ============================================
  app.use('/api/users', authRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.get('/', (req, res) => {
    res.send('SafeTroNova API is running...');
  });

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: Date.now(),
      uptime: process.uptime(),
      connections: io.engine.clientsCount
    });
  });

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: Date.now(),
      uptime: process.uptime(),
      connections: io.engine.clientsCount
    });
  });

  // ============================================
  // SOCKET.IO EVENT HANDLERS
  // ============================================
  let connectedClients = 0;

  io.on('connection', async (socket) => {
    connectedClients++;
    console.log('[Socket.io] Client connected:', socket.id, '| Total clients:', connectedClients);

    try {
      const active = await EmergencyReport.find({ status: { $ne: 'RESOLVED' } });
      // Note: SQLite bridge handles basic populate or we map it if needed
      const populated = (typeof active.populate === 'function') ? await active.populate(['user', 'statusHistory.updatedBy']) : active;

      socket.emit('reports:active', populated);
      console.log('[Socket.io] Sent', populated.length, 'active reports to', socket.id);
    } catch (err) {
      console.error('[Socket.io] Error sending initial reports:', err.message);
    }

    socket.on('reports:request_all', async () => {
      try {
        const allReports = await EmergencyReport.find({});
        const populated = (typeof allReports.populate === 'function') ? await allReports.populate(['user', 'statusHistory.updatedBy']) : allReports;

        socket.emit('reports:all', populated);
        console.log('[Socket.io] Sent all reports to', socket.id);
      } catch (err) {
        console.error('[Socket.io] Error sending all reports:', err.message);
      }
    });

    socket.on('disconnect', (reason) => {
      connectedClients--;
      console.log('[Socket.io] Client disconnected:', socket.id, '| Reason:', reason, '| Remaining:', connectedClients);
    });
  });

  setIO(io);

  // ============================================
  // DATABASE SEEDER
  // ============================================
  const seedAdmin = async () => {
    try {
      const count = await User.countDocuments();
      if (count === 0) {
        console.log('[Seeder] No users found. Creating default admin...');
        await User.create({
          firstName: 'System',
          lastName: 'Admin',
          userCode: 'ADMIN01',
          password: 'password123',
          role: 'Admin',
          registered: true
        });
        console.log('[Seeder] ✓ Default Admin Created (ADMIN01 / password123)');
      }
    } catch (error) {
      console.error('[Seeder] Error:', error.message);
    }
  };

  await seedAdmin();

  // ============================================
  // BONJOUR / mDNS DISCOVERY
  // ============================================
  const PORT = process.env.PORT || 5000;
  const startBonjour = () => {
    try {
      const bonjour = require('bonjour')();
      const service = bonjour.publish({
        name: 'SafeTroNova Backend',
        type: 'http',
        port: PORT,
        txt: { path: '/api/health' }
      });
      service.on('up', () => console.log('[Bonjour] Service is UP!'));
    } catch (err) {
      console.error('[Bonjour] Critical failure:', err.message);
    }
  };

  setTimeout(startBonjour, 5000);

  // SERVER STARTUP
  // ============================================
  server.listen(PORT, '0.0.0.0', () => {
    let mode = 'Unknown';
    try {
      mode = JSON.parse(fs.readFileSync(path.join(__dirname, 'db.config.json'), 'utf8')).DB_MODE;
    } catch (e) { }

    // Detect all non-internal IPv4 network addresses
    const networkIPs = [];
    const ifaces = os.networkInterfaces();
    for (const ifaceName of Object.keys(ifaces)) {
      for (const alias of ifaces[ifaceName]) {
        if (alias.family === 'IPv4' && !alias.internal) {
          networkIPs.push({ name: ifaceName, address: alias.address });
        }
      }
    }

    const isNetworkMode = networkIPs.length > 0;
    const LINE = '═'.repeat(55);

    console.log(`\n╔${LINE}╗`);
    console.log(`║  🛡️  SafeTroNova Backend Server                       ║`);
    console.log(`╠${LINE}╣`);
    console.log(`║  Status   : ✅ RUNNING on port ${PORT}                   ║`);
    console.log(`║  Database : ${mode.toUpperCase().padEnd(42)}║`);
    console.log(`║  Mode     : ${(isNetworkMode ? '🌐 NETWORK (accessible to other devices)' : '🏠 LOCAL ONLY (not accessible on network)').padEnd(42)}║`);
    console.log(`╠${LINE}╣`);
    console.log(`║  Local    : http://localhost:${PORT}                      ║`);
    if (isNetworkMode) {
      for (const { name, address } of networkIPs) {
        const url = `http://${address}:${PORT}`;
        console.log(`║  Network  : ${url.padEnd(42)}║`);
      }
    } else {
      console.log(`║  ⚠️  No active network interfaces detected.           ║`);
      console.log(`║     Mobile devices cannot connect.                   ║`);
    }
    console.log(`╚${LINE}╝\n`);
  });

  // Graceful Shutdown
  const gracefulShutdown = async (signal) => {
    console.log(`\n[${signal}] Shutting down...`);
    io.close(() => {
      server.close(() => {
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
};

// Start the bootstrap process
startServer().catch(err => {
  console.error('[Critical] Server failed to start:', err);
  process.exit(1);
});