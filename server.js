const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');
const os = require('os');

const PORT = process.env.PORT || 3000;
const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

// --- HTTP SERVER FOR ASSETS ---
const server = http.createServer((req, res) => {
  let filePath = path.join(__dirname, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`Server Error: ${err.code}`);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

// --- WEBSOCKET SERVER & ROOM MANAGEMENT ---
const wss = new WebSocketServer({ server });

function angleDistance(a, b) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

class GameRoom {
  constructor(code) {
    this.code = code;
    this.p1 = null; // Left Player (Cyan)
    this.p2 = null; // Right Player (Red)
    this.status = 'WAITING'; // WAITING, COUNTDOWN, PLAYING, ENDED

    // Normalized circular arena coordinates: radius R = 1.0
    this.arenaRadius = 1.0;
    this.speedMultiplier = 1;
    this.paddleArcLength = 0.42;
    this.paddleThickness = 0.05;
    this.goalSpan = 1.12;

    this.ball = {
      x: 0,
      y: 0,
      radius: 0.035,
      vx: 0,
      vy: 0,
      baseSpeed: 1.15,
      currentSpeed: 1.15
    };

    this.p1Angle = Math.PI;
    this.p2Angle = 0;
    this.score = [0, 0];
    this.rally = 0;

    this.loopInterval = null;
    this.broadcastInterval = null;
    this.lastTickTime = Date.now();
    this.isPausedForGoal = false;
  }

  addPlayer(ws) {
    if (!this.p1) {
      this.p1 = ws;
      ws.room = this;
      ws.role = 'p1';
      ws.send(JSON.stringify({ type: 'ROOM_JOINED', role: 'p1', code: this.code }));
      return true;
    } else if (!this.p2) {
      this.p2 = ws;
      ws.room = this;
      ws.role = 'p2';
      ws.send(JSON.stringify({ type: 'ROOM_JOINED', role: 'p2', code: this.code }));
      this.startCountdown();
      return true;
    }
    return false; // Room full
  }

  startCountdown() {
    this.status = 'COUNTDOWN';
    this.broadcast({
      type: 'MATCH_FOUND', code: this.code, r: this.arenaRadius, multiplier: this.speedMultiplier
    });

    let count = 3;
    const timer = setInterval(() => {
      this.broadcast({ type: 'COUNTDOWN', count });
      count--;
      if (count < 0) {
        clearInterval(timer);
        this.startGame();
      }
    }, 1000);
  }

  startGame() {
    this.status = 'PLAYING';
    this.score = [0, 0];
    this.resetBall(Math.random() > 0.5 ? 1 : -1);

    this.lastTickTime = Date.now();
    // 60 FPS authoritative physics loop
    this.loopInterval = setInterval(() => this.updatePhysics(), 1000 / 60);
    // 40 FPS state sync broadcast
    this.broadcastInterval = setInterval(() => this.broadcastState(), 1000 / 40);
  }

  resetBall(direction = 1) {
    this.ball.x = 0;
    this.ball.y = 0;
    this.ball.currentSpeed = this.ball.baseSpeed * this.speedMultiplier;
    this.rally = 0;
    this.isPausedForGoal = false;

    const sign = Math.random() > 0.5 ? 1 : -1;
    const verticalVariation = sign * (0.35 + Math.random() * 0.55);
    let angle = direction > 0 ? 0 : Math.PI;
    angle += verticalVariation;

    this.ball.vx = Math.cos(angle) * this.ball.currentSpeed;
    this.ball.vy = Math.sin(angle) * this.ball.currentSpeed;
  }

  updatePhysics() {
    if (this.status !== 'PLAYING' || this.isPausedForGoal) return;

    const now = Date.now();
    const dt = Math.min((now - this.lastTickTime) / 1000, 0.033);
    this.lastTickTime = now;

    // Ball movement
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;

    const dist = Math.hypot(this.ball.x, this.ball.y);
    const collisionRadius = this.arenaRadius - this.ball.radius;

    if (dist >= collisionRadius) {
      const hitAngle = Math.atan2(this.ball.y, this.ball.x);

      let normAngle = hitAngle;
      while (normAngle > Math.PI) normAngle -= Math.PI * 2;
      while (normAngle < -Math.PI) normAngle += Math.PI * 2;

      const isRightGoalZone = Math.abs(normAngle) <= this.goalSpan;
      const isLeftGoalZone = Math.abs(normAngle) >= (Math.PI - this.goalSpan);

      if (isRightGoalZone) {
        // Right Paddle check
        const distToPaddle = angleDistance(hitAngle, this.p2Angle);
        if (distToPaddle <= this.paddleArcLength / 2 + 0.03) {
          this.handlePaddleBounce(this.p2Angle, hitAngle, false);
        } else {
          this.handleGoal('left'); // P1 scores
        }
      } else if (isLeftGoalZone) {
        // Left Paddle check
        const distToPaddle = angleDistance(hitAngle, this.p1Angle);
        if (distToPaddle <= this.paddleArcLength / 2 + 0.03) {
          this.handlePaddleBounce(this.p1Angle, hitAngle, true);
        } else {
          this.handleGoal('right'); // P2 scores
        }
      } else {
        // Neutral curved top or bottom bumper
        this.handleBumperBounce(hitAngle);
      }
    }
  }

  handlePaddleBounce(paddleAngle, hitAngle, isLeft) {
    const nx = -Math.cos(hitAngle);
    const ny = -Math.sin(hitAngle);

    const safeRadius = this.arenaRadius - this.ball.radius - 0.005;
    this.ball.x = Math.cos(hitAngle) * safeRadius;
    this.ball.y = Math.sin(hitAngle) * safeRadius;

    this.ball.currentSpeed = Math.min(
      this.ball.currentSpeed * 1.05 + 0.05 * this.speedMultiplier,
      3.2 * this.speedMultiplier
    );
    this.rally++;

    const angularDiff = Math.atan2(Math.sin(hitAngle - paddleAngle), Math.cos(hitAngle - paddleAngle));
    const offset = Math.max(-1, Math.min(1, angularDiff / (this.paddleArcLength / 2)));

    const tx = -ny;
    const ty = nx;

    const dot = this.ball.vx * nx + this.ball.vy * ny;
    let rx = this.ball.vx - 2 * dot * nx;
    let ry = this.ball.vy - 2 * dot * ny;

    rx += tx * offset * this.ball.currentSpeed * 0.55;
    ry += ty * offset * this.ball.currentSpeed * 0.55;

    const len = Math.hypot(rx, ry) || 1;
    this.ball.vx = (rx / len) * this.ball.currentSpeed;
    this.ball.vy = (ry / len) * this.ball.currentSpeed;

    this.broadcast({
      type: 'EVENT',
      event: 'PADDLE_HIT',
      isLeft,
      hitAngle,
      rally: this.rally
    });
  }

  handleBumperBounce(hitAngle) {
    const nx = -Math.cos(hitAngle);
    const ny = -Math.sin(hitAngle);

    const safeRadius = this.arenaRadius - this.ball.radius - 0.005;
    this.ball.x = Math.cos(hitAngle) * safeRadius;
    this.ball.y = Math.sin(hitAngle) * safeRadius;

    const dot = this.ball.vx * nx + this.ball.vy * ny;
    this.ball.vx = this.ball.vx - 2 * dot * nx;
    this.ball.vy = this.ball.vy - 2 * dot * ny;

    this.broadcast({
      type: 'EVENT',
      event: 'BUMPER_HIT',
      hitAngle
    });
  }

  handleGoal(scoringSide) {
    this.isPausedForGoal = true;
    if (scoringSide === 'left') {
      this.score[0]++;
    } else {
      this.score[1]++;
    }

    this.broadcast({
      type: 'EVENT',
      event: 'GOAL',
      scoringSide,
      score: this.score
    });

    setTimeout(() => {
      if (this.status === 'PLAYING') {
        this.resetBall(scoringSide === 'left' ? 1 : -1);
      }
    }, 1200);
  }

  setSpeed(value) {
    if (!Number.isFinite(value)) return;
    const multiplier = Math.max(0.5, Math.min(2.5, value));
    const ratio = multiplier / this.speedMultiplier;
    this.ball.vx *= ratio;
    this.ball.vy *= ratio;
    this.ball.currentSpeed *= ratio;
    this.speedMultiplier = multiplier;
    this.broadcast({ type: 'SPEED_UPDATE', multiplier });
  }

  setArenaSize(scale) {
    if (!Number.isFinite(scale)) return;
    const radius = Math.max(0.55, Math.min(1.15, scale));
    if (radius < this.arenaRadius) {
      const limit = radius - this.ball.radius - 0.005;
      const distance = Math.hypot(this.ball.x, this.ball.y);
      if (distance > limit) {
        this.ball.x *= limit / distance;
        this.ball.y *= limit / distance;
      }
    }
    this.arenaRadius = radius;
    this.broadcast({ type: 'ARENA_SIZE', r: radius, scale: radius });
  }

  broadcastState() {
    if (this.status !== 'PLAYING') return;
    this.broadcast({
      type: 'TICK',
      multiplier: this.speedMultiplier,
      r: this.arenaRadius,
      b: {
        x: parseFloat(this.ball.x.toFixed(4)),
        y: parseFloat(this.ball.y.toFixed(4)),
        vx: parseFloat(this.ball.vx.toFixed(4)),
        vy: parseFloat(this.ball.vy.toFixed(4)),
        s: parseFloat(this.ball.currentSpeed.toFixed(3))
      },
      p1: parseFloat(this.p1Angle.toFixed(3)),
      p2: parseFloat(this.p2Angle.toFixed(3)),
      score: this.score,
      rally: this.rally
    });
  }

  broadcast(msg) {
    const data = JSON.stringify(msg);
    if (this.p1 && this.p1.readyState === WebSocket.OPEN) this.p1.send(data);
    if (this.p2 && this.p2.readyState === WebSocket.OPEN) this.p2.send(data);
  }

  cleanup() {
    clearInterval(this.loopInterval);
    clearInterval(this.broadcastInterval);
    this.status = 'ENDED';
  }
}

// Room Manager
const rooms = new Map();
const matchmakingQueue = [];

function generateRoomCode() {
  let code;
  do {
    code = Math.floor(1000 + Math.random() * 9000).toString();
  } while (rooms.has(code));
  return code;
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      // PING-PONG LATENCY CHECK
      if (data.type === 'PING') {
        ws.send(JSON.stringify({ type: 'PONG', t: data.t }));
        return;
      }

      // QUICK MATCH
      if (data.type === 'FIND_MATCH') {
        // Remove from existing queue if already present
        const idx = matchmakingQueue.indexOf(ws);
        if (idx !== -1) matchmakingQueue.splice(idx, 1);

        if (matchmakingQueue.length > 0) {
          const opponent = matchmakingQueue.shift();
          if (opponent.readyState === WebSocket.OPEN) {
            const code = generateRoomCode();
            const room = new GameRoom(code);
            rooms.set(code, room);
            room.addPlayer(opponent);
            room.addPlayer(ws);
            return;
          }
        }
        // No opponent yet, push to queue
        matchmakingQueue.push(ws);
        ws.send(JSON.stringify({ type: 'WAITING_MATCH' }));
        return;
      }

      // CREATE CUSTOM ROOM
      if (data.type === 'CREATE_ROOM') {
        const code = generateRoomCode();
        const room = new GameRoom(code);
        rooms.set(code, room);
        room.addPlayer(ws);
        return;
      }

      // JOIN CUSTOM ROOM
      if (data.type === 'JOIN_ROOM') {
        const code = (data.code || '').trim();
        const room = rooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: 'ERROR', message: 'Room not found. Check the code!' }));
          return;
        }
        if (room.p2) {
          ws.send(JSON.stringify({ type: 'ERROR', message: 'Room is already full!' }));
          return;
        }
        room.addPlayer(ws);
        return;
      }

      if (data.type === 'SET_SPEED' && ws.room) {
        ws.room.setSpeed(data.multiplier);
        return;
      }

      if (data.type === 'SET_ARENA_SIZE' && ws.room) {
        ws.room.setArenaSize(data.scale ?? data.r);
        return;
      }

      // PLAYER INPUT (Angle update)
      if (data.type === 'INPUT' && ws.room) {
        if (ws.role === 'p1') {
          ws.room.p1Angle = data.angle;
        } else if (ws.role === 'p2') {
          ws.room.p2Angle = data.angle;
        }
        return;
      }

      // LEAVE ROOM
      if (data.type === 'LEAVE_ROOM' && ws.room) {
        handleDisconnect(ws);
      }
    } catch (err) {
      console.error('Error handling message:', err);
    }
  });

  ws.on('close', () => {
    handleDisconnect(ws);
  });
});

function handleDisconnect(ws) {
  // Remove from matchmaking queue
  const qIdx = matchmakingQueue.indexOf(ws);
  if (qIdx !== -1) matchmakingQueue.splice(qIdx, 1);

  if (ws.room) {
    const room = ws.room;
    room.broadcast({ type: 'OPPONENT_DISCONNECTED' });
    room.cleanup();
    rooms.delete(room.code);
    ws.room = null;
  }
}

// Heartbeat to sweep dead connections
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(heartbeatInterval));

// Get Local IPv4 Address
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

server.listen(PORT, '0.0.0.0', () => {
  const localIP = getLocalIP();
  console.log(`=======================================================`);
  console.log(`  🏓 Sphere PingPong Authoritative Multiplayer Server  `);
  console.log(`=======================================================`);
  console.log(`  Local (This PC):     http://localhost:${PORT}`);
  console.log(`  On Android / Wi-Fi:  http://${localIP}:${PORT}`);
  console.log(`  WebSocket Server:    ws://${localIP}:${PORT}`);
  console.log(`=======================================================`);
});
