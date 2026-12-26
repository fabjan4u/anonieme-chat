const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const {
  TokenBucketLimiter,
  validateRoomId,
  validateEncryptedPayload,
  buildTurnConfig,
} = require('./security');

const MAX_PEERS_PER_ROOM = 2;
const MAX_TOTAL_ROOMS = 1000;

const app = express();
// Vertrouw 1 reverse-proxy hop (o.a. Render) zodat express-rate-limit het echte client-IP gebruikt
app.set('trust proxy', 1);

const allowedOrigins = process.env.ALLOWED_ORIGIN
  ? process.env.ALLOWED_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
  : null;

if (allowedOrigins && allowedOrigins.length > 0) {
  app.use(cors({ origin: allowedOrigins }));
}

// Beveiliging: Rate limiting tegen DDoS / Brute-force requests op HTTP niveau
const limiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Te veel verzoeken, probeer het later opnieuw.',
});
app.use(limiter);

// Serve static files from the 'public' directory
app.use(express.static('public'));

// Dynamische TURN-configuratie (ondersteunt eigen coturn HMAC of fallback naar OpenRelay)
app.get('/turn-config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(buildTurnConfig(process.env));
});

const server = http.createServer(app);

const io = new Server(server, {
  serveClient: false,
  maxHttpBufferSize: 64 * 1024, // 64 KB limiet per WebSocket-bericht
  pingInterval: 25000,
  pingTimeout: 20000,
  cors: allowedOrigins && allowedOrigins.length > 0
    ? { origin: allowedOrigins }
    : undefined,
});

const wsLimiter = new TokenBucketLimiter();
const cleanupInterval = setInterval(() => wsLimiter.cleanup(), 5 * 60 * 1000);
cleanupInterval.unref();

function allowEvent(socket, eventName, maxTokens, refillPerSecond) {
  const key = `${socket.id}:${eventName}`;
  if (!wsLimiter.consume(key, maxTokens, refillPerSecond)) {
    socket.emit('rate-limited', { event: eventName });
    return false;
  }
  return true;
}

io.on('connection', (socket) => {
  // Beveiliging: Zero Logging — geen socket ID's, IP's of room-activiteit in logs.

  socket.on('join-room', (roomId) => {
    if (!allowEvent(socket, 'join-room', 5, 5 / 60)) return;
    if (!validateRoomId(roomId)) {
      socket.emit('invalid-payload', { event: 'join-room' });
      return;
    }

    const existingRoom = io.sockets.adapter.rooms.get(roomId);
    if (!existingRoom && io.sockets.adapter.rooms.size >= MAX_TOTAL_ROOMS) {
      socket.emit('server-busy');
      return;
    }

    if (existingRoom && existingRoom.size >= MAX_PEERS_PER_ROOM && !existingRoom.has(socket.id)) {
      socket.emit('room-full');
      return;
    }

    socket.join(roomId);
    socket.to(roomId).emit('user-joined');
  });

  socket.on('key-exchange', (data) => {
    if (!allowEvent(socket, 'key-exchange', 10, 10 / 60)) return;
    if (
      !data ||
      !validateRoomId(data.roomId) ||
      !socket.rooms.has(data.roomId) ||
      !validateEncryptedPayload(data.payload)
    ) {
      return;
    }
    socket.to(data.roomId).emit('key-exchange', { payload: data.payload });
  });

  socket.on('offer', (data) => {
    if (!allowEvent(socket, 'offer', 10, 10 / 60)) return;
    if (
      !data ||
      !validateRoomId(data.roomId) ||
      !socket.rooms.has(data.roomId) ||
      !validateEncryptedPayload(data.offer)
    ) {
      return;
    }
    socket.to(data.roomId).emit('offer', { offer: data.offer, roomId: data.roomId });
  });

  socket.on('answer', (data) => {
    if (!allowEvent(socket, 'answer', 10, 10 / 60)) return;
    if (
      !data ||
      !validateRoomId(data.roomId) ||
      !socket.rooms.has(data.roomId) ||
      !validateEncryptedPayload(data.answer)
    ) {
      return;
    }
    socket.to(data.roomId).emit('answer', { answer: data.answer, roomId: data.roomId });
  });

  socket.on('ice-candidate', (data) => {
    if (!allowEvent(socket, 'ice-candidate', 40, 40 / 60)) return;
    if (
      !data ||
      !validateRoomId(data.roomId) ||
      !socket.rooms.has(data.roomId) ||
      !validateEncryptedPayload(data.candidate)
    ) {
      return;
    }
    socket.to(data.roomId).emit('ice-candidate', { candidate: data.candidate, roomId: data.roomId });
  });

  socket.on('disconnect', () => {
    wsLimiter.deleteByPrefix(`${socket.id}:`);
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Signaling server secure & running on port ${PORT}`);
  });
}

module.exports = { app, server, io };
