/**
 * Sphere PingPong - High Performance Circular Arena Game
 * Re-engineered with Authoritative Real-Time Online Multiplayer (WebSockets)
 */

(function () {
  'use strict';

  // --- AUDIO SYNTHESIS ENGINE (Zero Assets, Ultra-low Latency) ---
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    playPaddleHit(isP1 = true) {
      if (!this.enabled || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        const baseFreq = isP1 ? 520 : 440;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.07);

        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc.stop(now + 0.08);
      } catch (e) {}
    }

    playWallBounce() {
      if (!this.enabled || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(260, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.06);

        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc.stop(now + 0.06);
      } catch (e) {}
    }

    playGoal() {
      if (!this.enabled || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const notes = [300, 450, 600, 750];
        notes.forEach((freq, idx) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          const t = now + idx * 0.05;

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.12);

          gain.gain.setValueAtTime(0.25, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

          osc.connect(gain);
          gain.connect(this.ctx.destination);

          osc.start(t);
          osc.stop(t + 0.13);
        });
      } catch (e) {}
    }
  }

  // --- PARTICLE FX ENGINE ---
  class ParticlePool {
    constructor(maxParticles = 140) {
      this.particles = [];
      for (let i = 0; i < maxParticles; i++) {
        this.particles.push({
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 0,
          color: '#ffffff',
          alpha: 0,
          life: 0,
          maxLife: 1,
          active: false
        });
      }
    }

    emit(x, y, color, count = 12, speedMult = 1) {
      let spawned = 0;
      for (let p of this.particles) {
        if (!p.active) {
          p.active = true;
          p.x = x;
          p.y = y;
          const angle = Math.random() * Math.PI * 2;
          const speed = (Math.random() * 220 + 80) * speedMult;
          p.vx = Math.cos(angle) * speed;
          p.vy = Math.sin(angle) * speed;
          p.radius = Math.random() * 3.5 + 1.5;
          p.color = color;
          p.alpha = 1;
          p.life = 0;
          p.maxLife = Math.random() * 0.35 + 0.25;
          spawned++;
          if (spawned >= count) break;
        }
      }
    }

    update(dt) {
      for (let p of this.particles) {
        if (p.active) {
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 0.94;
            p.vy *= 0.94;
            p.alpha = 1 - p.life / p.maxLife;
          }
        }
      }
    }

    draw(ctx) {
      ctx.save();
      for (let p of this.particles) {
        if (p.active) {
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // --- GAME CONSTANTS & MODES ---
  const PEER_INTERVAL_MS = 1000 / 40;

  function canvasPixelRatio() {
    const mobile = window.matchMedia('(max-width: 900px), (pointer: coarse)').matches;
    return Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  }

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  const GameMode = {
    PLAYER_VS_CPU: 'PLAYER_VS_CPU',
    CPU_VS_CPU: 'CPU_VS_CPU',
    ONLINE_1V1: 'ONLINE_1V1'
  };

  const DifficultySettings = {
    easy: { cpuSpeed: 2.2, reactionLag: 0.14, errorRange: 0.22 },
    normal: { cpuSpeed: 3.4, reactionLag: 0.08, errorRange: 0.12 },
    hard: { cpuSpeed: 4.8, reactionLag: 0.02, errorRange: 0.04 }
  };

  function angleDistance(a, b) {
    return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  }

  // --- MAIN SPHERE PINGPONG ENGINE ---
  class SpherePingPong {
    constructor() {
      // DOM Elements
      this.modeScreen = document.getElementById('mode-screen');
      this.gameScreen = document.getElementById('game-screen');
      this.canvas = document.getElementById('game-canvas');
      this.container = document.getElementById('canvas-container');
      this.ctx = this.canvas.getContext('2d');

      this.scoreP1El = document.getElementById('score-p1');
      this.scoreP2El = document.getElementById('score-p2');
      this.labelP1El = document.getElementById('label-p1');
      this.labelP2El = document.getElementById('label-p2');
      this.rallyTextEl = document.getElementById('rally-text');
      this.hudModeText = document.getElementById('hud-mode-text');
      this.hitFeedback = document.getElementById('hit-feedback');
      this.btnSound = document.getElementById('btn-sound');
      this.soundIcon = document.getElementById('sound-icon');
      this.btnPause = document.getElementById('btn-pause');
      this.pauseIcon = document.getElementById('pause-icon');

      // Online Multiplayer Modal Elements
      this.onlineModal = document.getElementById('online-modal');
      this.modalMain = document.getElementById('modal-view-main');
      this.modalWaiting = document.getElementById('modal-view-waiting');
      this.roomCodeDisplay = document.getElementById('room-code-display');
      this.displayCodeText = document.getElementById('display-code-text');
      this.waitingTitle = document.getElementById('waiting-title');
      this.onlineError = document.getElementById('online-error');
      this.pingBadge = document.getElementById('ping-badge');
      this.pingText = document.getElementById('ping-text');
      this.countdownOverlay = document.getElementById('countdown-overlay');
      this.onlineToast = document.getElementById('online-toast');

      // Audio & Particle Engines
      this.sound = new SoundEngine();
      this.particles = new ParticlePool(140);

      // Arena Geometry
      this.cx = 300;
      this.cy = 300;
      this.baseRadius = 220;
      this.arenaScale = 1;
      this.arenaRadius = this.baseRadius;
      this.arenaSlider = document.getElementById('arena-size-slider');
      this.arenaValue = document.getElementById('arena-size-value');
      this.speedMultiplier = 1;
      this.speedSlider = document.getElementById('speed-slider');
      this.speedValue = document.getElementById('speed-value');
      this.speedDown = document.getElementById('btn-speed-down');
      this.speedUp = document.getElementById('btn-speed-up');
      this.dpr = canvasPixelRatio();
      this.ballSprite = document.createElement('canvas');

      // Game state
      this.mode = GameMode.PLAYER_VS_CPU;
      this.difficulty = 'normal';
      this.isRunning = false;
      this.isPaused = false;
      this.leftScore = 0;
      this.rightScore = 0;
      this.rallyCount = 0;

      // Camera shake
      this.shakeIntensity = 0;
      this.shakeDecay = 0.9;

      // Ball State (Sphere)
      this.ball = {
        x: 0,
        y: 0,
        radius: 11,
        vx: 0,
        vy: 0,
        baseSpeed: 350,
        currentSpeed: 350,
        trail: [],
        maxTrail: 10
      };

      // Target Ball for Multiplayer Server Interpolation
      this.targetBall = { x: 0, y: 0 };

      // Paddles (Angle-based along circular perimeter)
      this.paddleArcLength = 0.42; // Sleeker ~24° arc
      this.paddleThickness = 15;

      // Left Paddle (Player 1 or CPU 1)
      this.leftPaddle = {
        angle: Math.PI,
        targetAngle: Math.PI,
        minAngle: Math.PI - 0.94,
        maxAngle: Math.PI + 0.94,
        color: '#00e5ff',
      };

      // Right Paddle (Player 2 or CPU)
      this.rightPaddle = {
        angle: 0,
        targetAngle: 0,
        minAngle: -0.94,
        maxAngle: 0.94,
        color: '#ff1744',
      };

      // Controls
      this.keys = { ArrowUp: false, ArrowDown: false, KeyW: false, KeyS: false };
      this.activePointer = null;
      this.goalSpan = 1.12;

      // Multiplayer Network State (WebSocket fallback)
      this.ws = null;
      this.myRole = null; // 'p1' or 'p2'
      this.roomCode = null;
      this.pingInterval = null;
      this.lastInputSendTime = 0;

      // P2P WebRTC State (PeerJS)
      this.peer = null;
      this.peerConn = null;     // DataConnection to remote peer
      this.isHost = false;
      this.hostPlaying = false;
      this.p2pPingInterval = null;
      this.p2pPingSentAt = 0;
      this.pingMs = 30;
      this.matchmakingPeer = null;
      this.matchmakingTimer = null;

      // Timing
      this.lastTime = performance.now();
      this.loop = this.loop.bind(this);

      this.bindEvents();
      this.bindMultiplayerEvents();
      this.setupObserver();
      this.resizeCanvas();
    }

    setupObserver() {
      if (window.ResizeObserver && this.container) {
        const ro = new ResizeObserver(() => {
          this.resizeCanvas();
        });
        ro.observe(this.container);
      }
    }

    bindEvents() {
      this.speedSlider.addEventListener('input', () => this.changeSpeed(this.speedSlider.valueAsNumber));
      this.speedDown.addEventListener('click', () => this.changeSpeed((this.speedMultiplier * 10 - 1) / 10));
      this.speedUp.addEventListener('click', () => this.changeSpeed((this.speedMultiplier * 10 + 1) / 10));
      this.arenaSlider.addEventListener('input', () => {
        this.setArenaSize(this.arenaSlider.valueAsNumber);
        if (this.mode !== GameMode.ONLINE_1V1) return;
        const request = { type: 'SET_ARENA_SIZE', scale: this.arenaScale };
        if (this.peerConn?.open) {
          if (this.isHost) this.sendArenaSize();
          else this.peerConn.send(JSON.stringify(request));
        } else if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify(request));
        }
      });
      window.addEventListener('resize', () => this.resizeCanvas());

      document.getElementById('btn-player-cpu').addEventListener('click', () => {
        this.sound.init();
        this.setMode(GameMode.PLAYER_VS_CPU);
      });

      document.getElementById('btn-cpu-cpu').addEventListener('click', () => {
        this.sound.init();
        this.setMode(GameMode.CPU_VS_CPU);
      });

      document.getElementById('btn-back').addEventListener('click', () => {
        this.leaveMatch();
        this.stopGame();
        this.gameScreen.classList.remove('active');
        this.modeScreen.classList.add('active');
      });

      document.getElementById('btn-restart').addEventListener('click', () => {
        this.sound.init();
        if (this.mode !== GameMode.ONLINE_1V1) {
          this.restartMatch();
        } else {
          this.showToast('Restart disabled in online match');
        }
      });

      const chips = document.querySelectorAll('.chip');
      chips.forEach(chip => {
        chip.addEventListener('click', () => {
          chips.forEach(c => c.classList.remove('active'));
          chip.classList.add('active');
          this.difficulty = chip.getAttribute('data-diff');
        });
      });

      this.btnSound.addEventListener('click', () => {
        this.sound.init();
        const enabled = this.sound.toggle();
        this.soundIcon.textContent = enabled ? '🔊' : '🔇';
      });

      this.btnPause.addEventListener('click', () => {
        if (this.mode === GameMode.ONLINE_1V1) {
          this.showToast('Pause disabled in online match');
          return;
        }
        this.isPaused = !this.isPaused;
        this.pauseIcon.textContent = this.isPaused ? '▶' : '⏸';
      });

      window.addEventListener('keydown', (e) => {
        if ((e.target === this.arenaSlider || e.target === this.speedSlider) && e.code.startsWith('Arrow')) return;
        if ((e.target === this.speedDown || e.target === this.speedUp) && e.code === 'Space') return;
        if (e.code in this.keys) {
          this.keys[e.code] = true;
          e.preventDefault();
        }
        if (e.code === 'Space' && this.mode !== GameMode.ONLINE_1V1) {
          this.isPaused = !this.isPaused;
          this.pauseIcon.textContent = this.isPaused ? '▶' : '⏸';
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code in this.keys) {
          this.keys[e.code] = false;
        }
      });

      // Pointer / Mouse / Touch Controls
      const processPointer = (clientX, clientY, isDown = false) => {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        // Pointer events use CSS pixels. The backing canvas already scales by DPR.
        const px = ((clientX - rect.left) / rect.width - 0.5) * 2 * this.cx;
        const py = ((clientY - rect.top) / rect.height - 0.5) * 2 * this.cy;
        const offset = Math.asin(Math.max(-1, Math.min(1, py / this.arenaRadius)));
        const angle = Math.max(-0.94, Math.min(0.94, offset));

        if (this.mode === GameMode.ONLINE_1V1) {
          if (this.myRole === 'p2') {
            // Player 2 controls right paddle: UP (negative py) -> negative angle
            this.rightPaddle.targetAngle = angle;
          } else {
            // Player 1 controls left paddle: UP (negative py) -> angle increases towards maxAngle
            this.leftPaddle.targetAngle = Math.PI - angle;
          }
        } else {
          // Offline Player vs CPU (Controls Left paddle)
          if (isDown || px <= 40) {
            this.leftPaddle.targetAngle = Math.PI - angle;
          }
        }

      };

      this.canvas.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || this.activePointer !== null) return;
        this.activePointer = e.pointerId;
        this.sound.init();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (err) {}
        processPointer(e.clientX, e.clientY, true);
      });

      this.canvas.addEventListener('pointermove', (e) => {
        const isDown = e.pointerId === this.activePointer;
        if (!isDown && (e.pointerType !== 'mouse' || this.activePointer !== null)) return;
        processPointer(e.clientX, e.clientY, isDown);
      });

      const endPointer = (e) => {
        if (e.pointerId === this.activePointer) this.activePointer = null;
      };

      this.canvas.addEventListener('pointerup', endPointer);
      this.canvas.addEventListener('pointercancel', endPointer);

      this.canvas.addEventListener('lostpointercapture', endPointer);
      window.addEventListener('blur', () => { this.activePointer = null; });
    }

    // --- MULTIPLAYER LOBBY EVENT BINDINGS (P2P via PeerJS) ---
    bindMultiplayerEvents() {
      const btnOnline = document.getElementById('btn-online');
      const btnCloseModal = document.getElementById('btn-close-modal');
      const btnQuickMatch = document.getElementById('btn-quick-match');
      const btnCreateRoom = document.getElementById('btn-create-room');
      const btnJoinRoom = document.getElementById('btn-join-room');
      const btnCancelMatch = document.getElementById('btn-cancel-match');
      const inputRoomCode = document.getElementById('input-room-code');

      btnOnline.addEventListener('click', () => {
        this.sound.init();
        this.onlineError.textContent = '';
        this.modalMain.style.display = 'flex';
        this.modalWaiting.style.display = 'none';
        this.onlineModal.classList.add('active');
      });

      btnCloseModal.addEventListener('click', () => {
        this.leaveMatch();
        this.onlineModal.classList.remove('active');
      });

      // --- HOST P2P MATCH ---
      btnCreateRoom.addEventListener('click', () => {
        this.onlineError.textContent = '';
        const code = String(Math.floor(1000 + Math.random() * 9000));
        this.roomCode = code;
        const peerId = 'spherepong-' + code;

        this.waitingTitle.textContent = 'CREATING P2P HOST...';
        this.roomCodeDisplay.style.display = 'flex';
        this.displayCodeText.textContent = code;
        this.modalMain.style.display = 'none';
        this.modalWaiting.style.display = 'flex';

        this.destroyPeer();
        this.peer = new Peer(peerId, { debug: 0 });

        this.peer.on('open', () => {
          this.waitingTitle.textContent = 'ROOM CREATED! WAITING FOR OPPONENT...';
          this.isHost = true;
          this.myRole = 'p1';
        });

        this.peer.on('connection', (conn) => {
          if (this.peerConn) {
            conn.close();
            return;
          }
          this.peerConn = conn;
          this.setupHostConnection(conn);
        });

        this.peer.on('error', (err) => {
          if (err.type === 'unavailable-id') {
            this.onlineError.textContent = 'Room code already in use! Try again.';
            this.modalMain.style.display = 'flex';
            this.modalWaiting.style.display = 'none';
          } else {
            this.onlineError.textContent = 'P2P Error: ' + (err.message || err.type);
          }
        });
      });

      // --- JOIN WITH CODE ---
      btnJoinRoom.addEventListener('click', () => {
        const code = inputRoomCode.value.trim();
        if (code.length !== 4) {
          this.onlineError.textContent = 'Please enter a 4-digit room code!';
          return;
        }
        this.onlineError.textContent = '';
        this.roomCode = code;
        const peerId = 'spherepong-' + code;

        this.waitingTitle.textContent = 'CONNECTING TO HOST...';
        this.roomCodeDisplay.style.display = 'none';
        this.modalMain.style.display = 'none';
        this.modalWaiting.style.display = 'flex';

        this.destroyPeer();
        this.peer = new Peer(undefined, { debug: 0 });

        this.peer.on('open', () => {
          this.isHost = false;
          this.myRole = 'p2';
          const conn = this.peer.connect(peerId, { reliable: true });
          this.peerConn = conn;
          this.setupGuestConnection(conn);
        });

        this.peer.on('error', (err) => {
          if (err.type === 'peer-unavailable') {
            this.onlineError.textContent = 'Room not found! Check the code.';
          } else {
            this.onlineError.textContent = 'P2P Error: ' + (err.message || err.type);
          }
          this.modalMain.style.display = 'flex';
          this.modalWaiting.style.display = 'none';
        });
      });

      // --- AUTO MATCHMAKING (P2P lobby polling) ---
      btnQuickMatch.addEventListener('click', () => {
        this.onlineError.textContent = '';
        this.waitingTitle.textContent = 'SEARCHING FOR OPPONENT...';
        this.roomCodeDisplay.style.display = 'none';
        this.modalMain.style.display = 'none';
        this.modalWaiting.style.display = 'flex';

        this.startAutoMatchmaking();
      });

      btnCancelMatch.addEventListener('click', () => {
        this.leaveMatch();
        this.modalMain.style.display = 'flex';
        this.modalWaiting.style.display = 'none';
      });
    }

    // --- P2P AUTO MATCHMAKING ---
    startAutoMatchmaking() {
      this.destroyPeer();
      // Generate a random lobby code and try to host it
      const lobbyCode = String(Math.floor(1000 + Math.random() * 9000));
      const lobbyPeerId = 'spherepong-auto-' + lobbyCode;

      // First, try to find an existing auto-host to join
      this.peer = new Peer(undefined, { debug: 0 });
      this.peer.on('open', () => {
        this.tryAutoJoin(0);
      });

      this.peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') {
          // Expected — the lobby peer we tried doesn't exist
          return;
        }
        console.log('Auto matchmaking error:', err.type);
      });
    }

    tryAutoJoin(attempt) {
      if (!this.peer || this.peer.destroyed) return;
      if (attempt >= 8) {
        // After 8 attempts to find a host, become a host ourselves
        this.becomeAutoHost();
        return;
      }

      // Try connecting to a range of auto-lobby peers
      const testCode = String(1000 + (attempt * 111));
      const testPeerId = 'spherepong-auto-' + testCode;

      const conn = this.peer.connect(testPeerId, { reliable: true });
      let responded = false;

      const timeout = setTimeout(() => {
        if (!responded) {
          responded = true;
          try { conn.close(); } catch (e) {}
          this.tryAutoJoin(attempt + 1);
        }
      }, 1500);

      conn.on('open', () => {
        if (responded) { conn.close(); return; }
        responded = true;
        clearTimeout(timeout);
        this.peerConn = conn;
        this.isHost = false;
        this.myRole = 'p2';
        this.roomCode = testCode;
        this.setupGuestConnection(conn);
      });

      conn.on('error', () => {
        if (!responded) {
          responded = true;
          clearTimeout(timeout);
          this.tryAutoJoin(attempt + 1);
        }
      });
    }

    becomeAutoHost() {
      if (!this.peer || this.peer.destroyed) return;
      this.destroyPeer();

      // Pick a deterministic lobby slot to host
      const slotCode = String(1000 + (Math.floor(Math.random() * 8) * 111));
      const hostPeerId = 'spherepong-auto-' + slotCode;

      this.peer = new Peer(hostPeerId, { debug: 0 });
      this.roomCode = slotCode;

      this.peer.on('open', () => {
        this.waitingTitle.textContent = 'HOSTING AUTO-MATCH... WAITING FOR OPPONENT';
        this.isHost = true;
        this.myRole = 'p1';
      });

      this.peer.on('connection', (conn) => {
        if (this.peerConn) {
          conn.close();
          return;
        }
        this.peerConn = conn;
        this.setupHostConnection(conn);
      });

      this.peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          // Slot taken, try another
          setTimeout(() => this.becomeAutoHost(), 500);
        }
      });

      // Re-try becoming joiner after 10s if nobody connects
      this.matchmakingTimer = setTimeout(() => {
        if (!this.peerConn) {
          this.destroyPeer();
          this.peer = new Peer(undefined, { debug: 0 });
          this.peer.on('open', () => this.tryAutoJoin(0));
          this.peer.on('error', (err) => {
            if (err.type !== 'peer-unavailable') {
              console.log('Matchmaking retry error:', err.type);
            }
          });
        }
      }, 10000);
    }

    // --- HOST: Setup connection when guest joins ---
    setupHostConnection(conn) {
      conn.on('open', () => {
        this.waitingTitle.textContent = 'OPPONENT CONNECTED! STARTING...';

        // The host runs the same collision simulation as local games.
        this.hostPlaying = false;

        // Tell guest their role
        conn.send(JSON.stringify({
          type: 'ROOM_JOINED', role: 'p2', code: this.roomCode, r: this.arenaScale,
          multiplier: this.speedMultiplier
        }));

        // Start countdown
        this.onlineModal.classList.remove('active');
        this.startOnlineMatch();
        setTimeout(() => {
          if (this.peerConn !== conn || !conn.open) return;

          let count = 3;
          const countdownTimer = setInterval(() => {
            if (this.peerConn !== conn || !conn.open) return clearInterval(countdownTimer);
            const msg = { type: 'COUNTDOWN', count };
            this.handleP2PMessage(msg);
            conn.send(JSON.stringify(msg));
            count--;
            if (count < 0) {
              clearInterval(countdownTimer);
              this.resetBall(Math.random() > 0.5 ? 1 : -1);
              this.hostPlaying = true;
            }
          }, 1000);
        }, 500);
      });

      conn.on('data', (rawData) => {
        try {
          const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
          if (this.peerConn !== conn) return;
          if (data.type === 'SET_SPEED' && Number.isFinite(data.multiplier)) {
            this.setSpeed(data.multiplier);
            conn.send(JSON.stringify({ type: 'SPEED_UPDATE', multiplier: this.speedMultiplier }));
          }
          if (data.type === 'SET_ARENA_SIZE') {
            this.setArenaSize(data.scale ?? data.r);
            this.sendArenaSize();
          }
          if (data.type === 'INPUT' && Number.isFinite(data.angle)) {
            this.rightPaddle.targetAngle = Math.max(-0.94, Math.min(0.94, data.angle));
          }
          if (data.type === 'PING') {
            conn.send(JSON.stringify({ type: 'PONG', t: data.t }));
          }
        } catch (e) {}
      });

      conn.on('close', () => {
        if (this.peerConn !== conn) return;
        this.showToast('Opponent disconnected!');
        setTimeout(() => {
          this.leaveMatch();
          this.stopGame();
          this.gameScreen.classList.remove('active');
          this.modeScreen.classList.add('active');
        }, 2000);
      });

      conn.on('error', (err) => {
        console.log('Host conn error:', err);
      });
    }

    // --- GUEST: Setup connection to host ---
    setupGuestConnection(conn) {
      conn.on('open', () => {
        this.waitingTitle.textContent = 'CONNECTED! WAITING FOR MATCH START...';
        this.startP2PPing();
      });

      conn.on('data', (rawData) => {
        try {
          const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
          this.handleP2PMessage(data);
        } catch (e) {}
      });

      conn.on('close', () => {
        if (this.peerConn !== conn) return;
        this.showToast('Host disconnected!');
        this.stopP2PPing();
        setTimeout(() => {
          this.leaveMatch();
          this.stopGame();
          this.gameScreen.classList.remove('active');
          this.modeScreen.classList.add('active');
        }, 2000);
      });

      conn.on('error', (err) => {
        this.onlineError.textContent = 'Connection error: ' + (err.message || err.type);
        console.log('Guest conn error:', err);
      });
    }

    // --- HANDLE P2P MESSAGES (same format as WebSocket) ---
    handleP2PMessage(data) {
      if (data.type === 'SPEED_UPDATE' || data.type === 'ROOM_JOINED' || data.type === 'TICK') {
        this.setSpeed(data.multiplier);
      }
      if (data.type === 'ARENA_SIZE' || data.type === 'ROOM_JOINED') {
        this.setArenaSize(data.r ?? data.scale);
      }
      if (data.type === 'PONG') {
        const ping = Date.now() - data.t;
        this.pingMs = ping;
        if (this.pingText) setText(this.pingText, `${ping} ms`);
        return;
      }

      if (data.type === 'ROOM_JOINED') {
        this.myRole = data.role;
        this.roomCode = data.code;
        if (this.displayCodeText) this.displayCodeText.textContent = data.code;
        this.onlineModal.classList.remove('active');
        this.startOnlineMatch();
        return;
      }

      if (data.type === 'COUNTDOWN') {
        this.showCountdown(data.count);
        return;
      }

      if (data.type === 'TICK') {
        const R = this.baseRadius;
        const serverX = data.b.x * R;
        const serverY = data.b.y * R;
        const serverVx = data.b.vx * R;
        const serverVy = data.b.vy * R;

        const latencySec = Math.max(0.01, (this.pingMs || 30) / 2000);
        this.targetBall.x = serverX + serverVx * latencySec;
        this.targetBall.y = serverY + serverVy * latencySec;
        this.ball.vx = serverVx;
        this.ball.vy = serverVy;

        if (this.myRole === 'p1') {
          this.rightPaddle.targetAngle = data.p2;
        } else {
          this.leftPaddle.targetAngle = data.p1;
        }

        this.applyScore(data);
        return;
      }

      if (data.type === 'EVENT') {
        if (data.event === 'PADDLE_HIT') {
          const hitX = this.cx + Math.cos(data.hitAngle) * this.arenaRadius;
          const hitY = this.cy + Math.sin(data.hitAngle) * this.arenaRadius;
          const color = data.isLeft ? this.leftPaddle.color : this.rightPaddle.color;
          this.particles.emit(hitX, hitY, color, 16, 1.2);
          this.sound.playPaddleHit(data.isLeft);
          this.shakeIntensity = 3.5;
        } else if (data.event === 'BUMPER_HIT') {
          const hitX = this.cx + Math.cos(data.hitAngle) * this.arenaRadius;
          const hitY = this.cy + Math.sin(data.hitAngle) * this.arenaRadius;
          this.particles.emit(hitX, hitY, '#ffffff', 8, 0.8);
          this.sound.playWallBounce();
          this.shakeIntensity = 2;
        } else if (data.event === 'GOAL') {
          this.sound.playGoal();
          this.shakeIntensity = 7;
          const isLeft = data.scoringSide === 'left';
          this.particles.emit(
            this.cx + this.ball.x,
            this.cy + this.ball.y,
            isLeft ? '#00e5ff' : '#ff1744',
            35,
            1.8
          );
          if (data.score) {
            this.leftScore = data.score[0];
            this.rightScore = data.score[1];
            this.updateScoreboard(data.scoringSide);
          }
          this.triggerHitFeedback(
            isLeft ? 'CYAN POINT!' : 'RED POINT!',
            isLeft ? '#00e5ff' : '#ff1744'
          );
        }
        return;
      }
    }

    startP2PPing() {
      this.stopP2PPing();
      this.p2pPingInterval = setInterval(() => {
        if (this.peerConn && this.peerConn.open) {
          this.peerConn.send(JSON.stringify({ type: 'PING', t: Date.now() }));
        }
      }, 2000);
    }

    stopP2PPing() {
      if (this.p2pPingInterval) {
        clearInterval(this.p2pPingInterval);
        this.p2pPingInterval = null;
      }
    }

    destroyPeer() {
      this.stopP2PPing();
      if (this.matchmakingTimer) {
        clearTimeout(this.matchmakingTimer);
        this.matchmakingTimer = null;
      }
      this.hostPlaying = false;
      if (this.peerConn) {
        const conn = this.peerConn;
        this.peerConn = null;
        try { conn.close(); } catch (e) {}
      }
      if (this.peer) {
        try { this.peer.destroy(); } catch (e) {}
        this.peer = null;
      }
    }

    initSocket(onOpenCallback) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        if (onOpenCallback) onOpenCallback();
        return;
      }

      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${location.host}`;

      try {
        this.ws = new WebSocket(wsUrl);
      } catch (e) {
        this.onlineError.textContent = 'Cannot connect to server. Check network!';
        return;
      }

      this.ws.onopen = () => {
        this.startPing();
        if (onOpenCallback) onOpenCallback();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleWsMessage(data);
        } catch (e) {}
      };

      this.ws.onerror = () => {
        this.onlineError.textContent = 'Multiplayer connection failed!';
      };

      this.ws.onclose = () => {
        this.stopPing();
        if (this.mode === GameMode.ONLINE_1V1) {
          this.showToast('Disconnected from server');
          setTimeout(() => {
            this.stopGame();
            this.gameScreen.classList.remove('active');
            this.modeScreen.classList.add('active');
          }, 2000);
        }
      };
    }

    startPing() {
      this.stopPing();
      this.pingInterval = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'PING', t: Date.now() }));
        }
      }, 2000);
    }

    stopPing() {
      if (this.pingInterval) {
        clearInterval(this.pingInterval);
        this.pingInterval = null;
      }
    }

    handleWsMessage(data) {
      if (data.type === 'SPEED_UPDATE' || data.type === 'MATCH_FOUND' || data.type === 'TICK') {
        this.setSpeed(data.multiplier);
      }
      if (data.type === 'ARENA_SIZE' || data.type === 'MATCH_FOUND' ||
          (data.type === 'TICK' && data.r !== this.arenaScale)) {
        this.setArenaSize(data.r ?? data.scale);
      }
      if (data.type === 'PONG') {
        const ping = Date.now() - data.t;
        this.pingMs = ping;
        if (this.pingText) setText(this.pingText, `${ping} ms`);
        return;
      }

      if (data.type === 'ROOM_JOINED') {
        this.myRole = data.role;
        this.roomCode = data.code;
        if (this.displayCodeText) this.displayCodeText.textContent = data.code;
        return;
      }

      if (data.type === 'WAITING_MATCH') {
        this.waitingTitle.textContent = 'LOOKING FOR AN OPPONENT...';
        return;
      }

      if (data.type === 'COUNTDOWN') {
        this.showCountdown(data.count);
        return;
      }

      if (data.type === 'MATCH_FOUND') {
        this.onlineModal.classList.remove('active');
        this.startOnlineMatch();
        return;
      }

      if (data.type === 'TICK') {
        const R = this.baseRadius;
        // Server sends normalized position and velocity
        const serverX = data.b.x * R;
        const serverY = data.b.y * R;
        const serverVx = data.b.vx * R;
        const serverVy = data.b.vy * R;

        // Estimate packet travel latency (half of current ping in seconds)
        const latencySec = Math.max(0.01, (this.pingMs || 30) / 2000);

        // Extrapolate (project forward where ball actually is right now)
        this.targetBall.x = serverX + serverVx * latencySec;
        this.targetBall.y = serverY + serverVy * latencySec;
        this.ball.vx = serverVx;
        this.ball.vy = serverVy;

        // Opponent angle sync with smooth target
        if (this.myRole === 'p1') {
          this.rightPaddle.targetAngle = data.p2;
        } else {
          this.leftPaddle.targetAngle = data.p1;
        }

        // Score update
        this.applyScore(data);
        return;
      }

      if (data.type === 'EVENT') {
        if (data.event === 'PADDLE_HIT') {
          const hitX = this.cx + Math.cos(data.hitAngle) * this.arenaRadius;
          const hitY = this.cy + Math.sin(data.hitAngle) * this.arenaRadius;
          const color = data.isLeft ? this.leftPaddle.color : this.rightPaddle.color;
          this.particles.emit(hitX, hitY, color, 16, 1.2);
          this.sound.playPaddleHit(data.isLeft);
          this.shakeIntensity = 3.5;
        } else if (data.event === 'BUMPER_HIT') {
          const hitX = this.cx + Math.cos(data.hitAngle) * this.arenaRadius;
          const hitY = this.cy + Math.sin(data.hitAngle) * this.arenaRadius;
          this.particles.emit(hitX, hitY, '#ffffff', 8, 0.8);
          this.sound.playWallBounce();
          this.shakeIntensity = 2;
        } else if (data.event === 'GOAL') {
          this.sound.playGoal();
          this.shakeIntensity = 7;
          const isLeft = data.scoringSide === 'left';
          this.particles.emit(
            this.cx + this.ball.x,
            this.cy + this.ball.y,
            isLeft ? '#00e5ff' : '#ff1744',
            35,
            1.8
          );
          if (data.score) {
            this.leftScore = data.score[0];
            this.rightScore = data.score[1];
            this.updateScoreboard(data.scoringSide);
          }
          this.triggerHitFeedback(
            isLeft ? 'CYAN POINT!' : 'RED POINT!',
            isLeft ? '#00e5ff' : '#ff1744'
          );
        }
        return;
      }

      if (data.type === 'OPPONENT_DISCONNECTED') {
        this.showToast('Opponent disconnected! Match ended.');
        setTimeout(() => {
          this.leaveMatch();
          this.stopGame();
          this.gameScreen.classList.remove('active');
          this.modeScreen.classList.add('active');
        }, 2200);
        return;
      }

      if (data.type === 'ERROR') {
        if (this.onlineError) this.onlineError.textContent = data.message;
        return;
      }
    }

    showCountdown(num) {
      if (!this.countdownOverlay) return;
      this.countdownOverlay.textContent = num === 0 ? 'GO!' : num;
      this.countdownOverlay.style.display = 'block';
      setTimeout(() => {
        if (num === 0) {
          this.countdownOverlay.style.display = 'none';
        }
      }, 700);
    }

    showToast(message) {
      if (!this.onlineToast) return;
      this.onlineToast.textContent = message;
      this.onlineToast.style.display = 'block';
      setTimeout(() => {
        this.onlineToast.style.display = 'none';
      }, 2500);
    }

    startOnlineMatch() {
      this.mode = GameMode.ONLINE_1V1;
      Object.assign(this.ball, { x: 0, y: 0, vx: 0, vy: 0, trail: [] });
      this.targetBall = { x: 0, y: 0 };
      this.isPaused = false;
      this.modeScreen.classList.remove('active');
      this.gameScreen.classList.add('active');

      if (this.pingBadge) this.pingBadge.style.display = 'flex';
      this.hudModeText.textContent = `ONLINE (ROOM ${this.roomCode || ''})`;

      if (this.myRole === 'p1') {
        this.labelP1El.textContent = 'YOU (CYAN)';
        this.labelP2El.textContent = 'OPPONENT';
      } else {
        this.labelP1El.textContent = 'OPPONENT';
        this.labelP2El.textContent = 'YOU (RED)';
      }

      this.leftScore = 0;
      this.rightScore = 0;
      this.updateScoreboard();

      this.resizeCanvas();
      setTimeout(() => {
        this.resizeCanvas();
        this.startLoop();
      }, 40);
    }

    leaveMatch() {
      this.destroyPeer();
      this.stopPing();
      if (this.pingBadge) this.pingBadge.style.display = 'none';
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
        this.ws.close();
      }
      this.ws = null;
      this.myRole = null;
    }

    changeSpeed(value) {
      const previous = this.speedMultiplier;
      this.setSpeed(value);
      if (previous === this.speedMultiplier || this.mode !== GameMode.ONLINE_1V1) return;
      const message = { type: 'SET_SPEED', multiplier: this.speedMultiplier };
      if (this.peerConn?.open) {
        if (this.isHost) message.type = 'SPEED_UPDATE';
        this.peerConn.send(JSON.stringify(message));
      } else if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(message));
      }
    }

    setSpeed(value) {
      if (!Number.isFinite(value)) return;
      const multiplier = Math.max(0.5, Math.min(2.5, value));
      if (multiplier === this.speedMultiplier) return;
      // Preserve the rally's accumulated acceleration and heading.
      const ratio = multiplier / this.speedMultiplier;
      this.ball.vx *= ratio;
      this.ball.vy *= ratio;
      this.ball.currentSpeed *= ratio;
      this.speedMultiplier = multiplier;
      this.speedSlider.value = multiplier;
      this.speedSlider.setAttribute('aria-valuetext', multiplier.toFixed(1) + ' times');
      setText(this.speedValue, multiplier.toFixed(1) + 'x');
      this.speedDown.disabled = multiplier <= 0.5;
      this.speedUp.disabled = multiplier >= 2.5;
    }

    sendArenaSize() {
      this.peerConn.send(JSON.stringify({ type: 'ARENA_SIZE', r: this.arenaScale }));
    }

    clampToArena(point) {
      const limit = this.arenaRadius - this.ball.radius - 2;
      const distance = Math.hypot(point.x, point.y);
      if (distance > limit) {
        point.x *= limit / distance;
        point.y *= limit / distance;
      }
    }

    setArenaSize(scale) {
      if (!Number.isFinite(scale)) return;
      this.arenaScale = Math.max(0.55, Math.min(1.15, scale));
      const radius = this.baseRadius * this.arenaScale;
      if (radius < this.arenaRadius) {
        this.ball.trail.length = 0;
      }
      this.arenaRadius = radius;
      this.clampToArena(this.ball);
      this.clampToArena(this.targetBall);
      const label = Math.round(this.arenaScale * 100) + '%';
      if (this.arenaSlider.valueAsNumber !== this.arenaScale) this.arenaSlider.value = this.arenaScale;
      if (this.arenaSlider.getAttribute('aria-valuetext') !== label) {
        this.arenaSlider.setAttribute('aria-valuetext', label);
        setText(this.arenaValue, label);
      }
    }

    resizeCanvas() {
      if (!this.container) return;
      const rect = this.container.getBoundingClientRect();
      const { width, height } = rect;
      if (!width || !height) return;

      const dpr = canvasPixelRatio();
      if (this.canvas.width && this.cx * 2 === width && this.cy * 2 === height && this.dpr === dpr && this.spriteSize) return;
      this.dpr = dpr;
      this.canvas.width = Math.floor(width * this.dpr);
      this.canvas.height = Math.floor(height * this.dpr);

      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.scale(this.dpr, this.dpr);

      this.cx = width / 2;
      this.cy = height / 2;

      // Reserve space for the largest selectable ring.
      this.baseRadius = Math.min(width, height) * 0.485 / 1.15;
      this.ball.radius = Math.max(5, this.baseRadius * 0.035);
      this.prepareBallSprite();
      this.setArenaSize(this.arenaScale);
    }

    setMode(mode) {
      this.mode = mode;
      this.leaveMatch();
      this.modeScreen.classList.remove('active');
      this.gameScreen.classList.add('active');

      if (this.pingBadge) this.pingBadge.style.display = 'none';

      if (mode === GameMode.PLAYER_VS_CPU) {
        this.hudModeText.textContent = 'PLAYER VS CPU';
        this.labelP1El.textContent = 'YOU';
        this.labelP2El.textContent = 'CPU';
      } else {
        this.hudModeText.textContent = 'CPU VS CPU';
        this.labelP1El.textContent = 'CPU 1';
        this.labelP2El.textContent = 'CPU 2';
      }

      this.resizeCanvas();
      setTimeout(() => {
        this.resizeCanvas();
        this.restartMatch();
        this.startLoop();
      }, 40);
    }

    restartMatch() {
      this.leftScore = 0;
      this.rightScore = 0;
      this.rallyCount = 0;
      this.updateScoreboard();

      this.leftPaddle.angle = Math.PI;
      this.leftPaddle.targetAngle = Math.PI;
      this.rightPaddle.angle = 0;
      this.rightPaddle.targetAngle = 0;

      this.resetBall(Math.random() > 0.5 ? 1 : -1);
    }

    resetBall(direction = 1) {
      this.ball.x = 0;
      this.ball.y = 0;
      this.ball.baseSpeed = 350;
      this.ball.currentSpeed = this.ball.baseSpeed * this.speedMultiplier;
      this.ball.trail = [];
      this.rallyCount = 0;
      setText(this.rallyTextEl, 'RALLY: 0');

      const sign = Math.random() > 0.5 ? 1 : -1;
      const verticalVariation = sign * (0.35 + Math.random() * 0.6);
      let angle = direction > 0 ? 0 : Math.PI;
      angle += verticalVariation;

      this.ball.vx = Math.cos(angle) * this.ball.currentSpeed;
      this.ball.vy = Math.sin(angle) * this.ball.currentSpeed;
    }

    applyScore({ score, rally }) {
      if (this.leftScore !== score[0] || this.rightScore !== score[1]) {
        this.leftScore = score[0];
        this.rightScore = score[1];
        this.updateScoreboard();
      }
      if (this.rallyCount !== rally) {
        this.rallyCount = rally;
        setText(this.rallyTextEl, `RALLY: ${rally}`);
      }
    }

    updateScoreboard(scoredSide = null) {
      setText(this.scoreP1El, String(this.leftScore));
      setText(this.scoreP2El, String(this.rightScore));

      if (scoredSide === 'left') {
        this.scoreP1El.classList.remove('score-bump');
        void this.scoreP1El.offsetWidth;
        this.scoreP1El.classList.add('score-bump');
      } else if (scoredSide === 'right') {
        this.scoreP2El.classList.remove('score-bump');
        void this.scoreP2El.offsetWidth;
        this.scoreP2El.classList.add('score-bump');
      }
    }

    triggerHitFeedback(text, color) {
      this.hitFeedback.textContent = text;
      this.hitFeedback.style.color = color;
      this.hitFeedback.style.textShadow = `0 0 20px ${color}`;
      this.hitFeedback.classList.add('show');
      setTimeout(() => {
        this.hitFeedback.classList.remove('show');
      }, 450);
    }

    startLoop() {
      if (this.isRunning) return;
      this.isRunning = true;
      this.lastTime = performance.now();
      this.frameId = requestAnimationFrame(this.loop);
    }

    stopGame() {
      this.isRunning = false;
      cancelAnimationFrame(this.frameId);
    }

    loop(currentTime) {
      if (!this.isRunning) return;

      const rawDt = (currentTime - this.lastTime) / 1000;
      this.lastTime = currentTime;
      const dt = Math.max(0, Math.min(rawDt, 0.05));

      if (this.arenaRadius <= 20 || this.canvas.width <= 10) {
        this.resizeCanvas();
      }

      if (!this.isPaused) {
        this.update(dt);
      }
      this.render();

      this.frameId = requestAnimationFrame(this.loop);
    }

    // --- GAME LOGIC UPDATE ---
    update(dt) {
      this.updatePaddles(dt);

      if (this.mode === GameMode.ONLINE_1V1) {
        if (this.peerConn && this.isHost) {
          if (this.hostPlaying && this.peerConn.open) {
            this.updateBall(dt);
            const now = this.lastTime;
            if (now - this.lastInputSendTime >= PEER_INTERVAL_MS) {
              this.lastInputSendTime = now;
              const { x, y, vx, vy } = this.ball;
              const R = this.baseRadius;
              this.peerConn.send(JSON.stringify({
                type: 'TICK', multiplier: this.speedMultiplier,
                b: { x: x / R, y: y / R, vx: vx / R, vy: vy / R },
                p1: this.leftPaddle.angle, p2: this.rightPaddle.angle,
                score: [this.leftScore, this.rightScore], rally: this.rallyCount
              }));
            }
          }
        } else {
          this.updateRemoteBall(dt);
        }
      } else {
        this.updateBall(dt);
      }

      this.particles.update(dt);
      this.shakeIntensity *= this.shakeDecay;
      if (this.shakeIntensity < 0.2) this.shakeIntensity = 0;
    }

    updateRemoteBall(dt) {
        // Project ball forward with its velocity + smooth correction towards extrapolated server target
        this.ball.x += this.ball.vx * dt;
        this.ball.y += this.ball.vy * dt;

        // Smooth error correction
        const errX = this.targetBall.x - this.ball.x;
        const errY = this.targetBall.y - this.ball.y;
        this.ball.x += errX * Math.min(1, 15 * dt);
        this.ball.y += errY * Math.min(1, 15 * dt);
        this.clampToArena(this.ball);

        this.ball.trail.push({ x: this.ball.x, y: this.ball.y });
        if (this.ball.trail.length > this.ball.maxTrail) {
          this.ball.trail.shift();
        }

        // Keep interpolation at display rate while limiting peer traffic.
        const now = this.lastTime;
        const interval = this.peerConn?.open ? PEER_INTERVAL_MS : 16;
        const connection = this.peerConn?.open ? this.peerConn : this.ws;
        if (now - this.lastInputSendTime >= interval && (connection?.open || connection?.readyState === WebSocket.OPEN)) {
          this.lastInputSendTime = now;
          const myAngle = this.myRole === 'p1' ? this.leftPaddle.angle : this.rightPaddle.angle;
          connection.send(JSON.stringify({ type: 'INPUT', angle: parseFloat(myAngle.toFixed(4)) }));
        }
    }

    updatePaddles(dt) {
      const diff = DifficultySettings[this.difficulty];
      const keySpeed = 3.6;

      if (this.mode === GameMode.ONLINE_1V1) {
        const opponent = this.myRole === 'p1' ? this.rightPaddle : this.leftPaddle;
        opponent.angle += (opponent.targetAngle - opponent.angle) * Math.min(1, 18 * dt);
        // Online Match: Player controls their assigned paddle
        if (this.myRole === 'p1') {
          if (this.keys.ArrowUp || this.keys.KeyW) this.leftPaddle.targetAngle += keySpeed * dt;
          if (this.keys.ArrowDown || this.keys.KeyS) this.leftPaddle.targetAngle -= keySpeed * dt;
          this.leftPaddle.targetAngle = Math.max(
            this.leftPaddle.minAngle,
            Math.min(this.leftPaddle.maxAngle, this.leftPaddle.targetAngle)
          );
          this.leftPaddle.angle += (this.leftPaddle.targetAngle - this.leftPaddle.angle) * Math.min(1, 18 * dt);
        } else if (this.myRole === 'p2') {
          if (this.keys.ArrowUp || this.keys.KeyW) this.rightPaddle.targetAngle -= keySpeed * dt;
          if (this.keys.ArrowDown || this.keys.KeyS) this.rightPaddle.targetAngle += keySpeed * dt;
          this.rightPaddle.targetAngle = Math.max(
            this.rightPaddle.minAngle,
            Math.min(this.rightPaddle.maxAngle, this.rightPaddle.targetAngle)
          );
          this.rightPaddle.angle += (this.rightPaddle.targetAngle - this.rightPaddle.angle) * Math.min(1, 18 * dt);
        }
      } else if (this.mode === GameMode.PLAYER_VS_CPU) {
        // Local Player vs CPU
        if (this.keys.ArrowUp || this.keys.KeyW) this.leftPaddle.targetAngle += keySpeed * dt;
        if (this.keys.ArrowDown || this.keys.KeyS) this.leftPaddle.targetAngle -= keySpeed * dt;

        this.leftPaddle.targetAngle = Math.max(
          this.leftPaddle.minAngle,
          Math.min(this.leftPaddle.maxAngle, this.leftPaddle.targetAngle)
        );
        this.leftPaddle.angle += (this.leftPaddle.targetAngle - this.leftPaddle.angle) * Math.min(1, 18 * dt);

        this.updatePaddleAI(this.rightPaddle, 0, diff, dt);
      } else {
        // CPU vs CPU
        this.updatePaddleAI(this.leftPaddle, Math.PI, diff, dt);
        this.updatePaddleAI(this.rightPaddle, 0, diff, dt);
      }

      this.leftPaddle.angle = Math.max(
        this.leftPaddle.minAngle,
        Math.min(this.leftPaddle.maxAngle, this.leftPaddle.angle)
      );
      this.rightPaddle.angle = Math.max(
        this.rightPaddle.minAngle,
        Math.min(this.rightPaddle.maxAngle, this.rightPaddle.angle)
      );
    }

    updatePaddleAI(paddle, homeAngle, diff, dt) {
      const isRight = homeAngle === 0;
      const isMovingTowards = isRight ? this.ball.vx > 0 : this.ball.vx < 0;

      let target = homeAngle;

      if (isMovingTowards) {
        const ballAngle = Math.atan2(this.ball.y, this.ball.x);

        let baseTargetAngle;
        if (isRight) {
          baseTargetAngle = ballAngle;
        } else {
          baseTargetAngle = ballAngle < 0 ? ballAngle + Math.PI * 2 : ballAngle;
        }

        const opponentPaddle = isRight ? this.leftPaddle : this.rightPaddle;
        const oppY = isRight
          ? -(opponentPaddle.angle - Math.PI)
          : opponentPaddle.angle;

        const tacticalSlice = oppY > 0 ? -0.10 : 0.10;
        target = baseTargetAngle + tacticalSlice;
      } else {
        target = homeAngle;
      }

      let delta = Math.atan2(Math.sin(target - paddle.angle), Math.cos(target - paddle.angle));
      const maxStep = diff.cpuSpeed * dt;

      if (Math.abs(delta) <= maxStep) {
        paddle.angle += delta;
      } else {
        paddle.angle += Math.sign(delta) * maxStep;
      }
    }

    updateBall(dt) {
      this.ball.trail.push({ x: this.ball.x, y: this.ball.y });
      if (this.ball.trail.length > this.ball.maxTrail) {
        this.ball.trail.shift();
      }

      // Consume the whole frame in small collision steps, even at maximum speed.
      const maxTravel = Math.max(1, (this.arenaRadius - this.ball.radius) * 0.25);
      const steps = Math.max(1, Math.ceil(this.ball.currentSpeed * dt / maxTravel));
      for (let i = 0; i < steps; i++) this.advanceBall(dt / steps);
    }

    advanceBall(dt) {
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
          const distToPaddle = angleDistance(hitAngle, this.rightPaddle.angle);
          if (distToPaddle <= this.paddleArcLength / 2 + 0.02) {
            this.handlePaddleBounce(this.rightPaddle, hitAngle, false);
          } else {
            this.handleGoal('left');
          }
        } else if (isLeftGoalZone) {
          const distToPaddle = angleDistance(hitAngle, this.leftPaddle.angle);
          if (distToPaddle <= this.paddleArcLength / 2 + 0.02) {
            this.handlePaddleBounce(this.leftPaddle, hitAngle, true);
          } else {
            this.handleGoal('right');
          }
        } else {
          this.handleBumperBounce(hitAngle);
        }
      }
    }

    handlePaddleBounce(paddle, hitAngle, isLeft) {
      const nx = -Math.cos(hitAngle);
      const ny = -Math.sin(hitAngle);

      const safeRadius = this.arenaRadius - this.ball.radius - 2;
      this.ball.x = Math.cos(hitAngle) * safeRadius;
      this.ball.y = Math.sin(hitAngle) * safeRadius;

      this.ball.currentSpeed = Math.min(
        this.ball.currentSpeed * 1.05 + 14 * this.speedMultiplier,
        960 * this.speedMultiplier
      );
      this.rallyCount++;
      setText(this.rallyTextEl, `RALLY: ${this.rallyCount}`);

      const angularDiff = Math.atan2(Math.sin(hitAngle - paddle.angle), Math.cos(hitAngle - paddle.angle));
      const offset = Math.max(-1, Math.min(1, angularDiff / (this.paddleArcLength / 2)));

      const tx = -ny;
      const ty = nx;

      const dot = this.ball.vx * nx + this.ball.vy * ny;
      let rx = this.ball.vx - 2 * dot * nx;
      let ry = this.ball.vy - 2 * dot * ny;

      rx += tx * offset * this.ball.currentSpeed * 0.60;
      ry += ty * offset * this.ball.currentSpeed * 0.60;

      const len = Math.hypot(rx, ry) || 1;
      this.ball.vx = (rx / len) * this.ball.currentSpeed;
      this.ball.vy = (ry / len) * this.ball.currentSpeed;

      const hitX = this.cx + Math.cos(hitAngle) * this.arenaRadius;
      const hitY = this.cy + Math.sin(hitAngle) * this.arenaRadius;
      this.particles.emit(hitX, hitY, paddle.color, 16, 1.2);
      this.sound.playPaddleHit(isLeft);
      this.shakeIntensity = 3.5;
    }

    handleBumperBounce(hitAngle) {
      const nx = -Math.cos(hitAngle);
      const ny = -Math.sin(hitAngle);

      const safeRadius = this.arenaRadius - this.ball.radius - 2;
      this.ball.x = Math.cos(hitAngle) * safeRadius;
      this.ball.y = Math.sin(hitAngle) * safeRadius;

      const dot = this.ball.vx * nx + this.ball.vy * ny;
      this.ball.vx = this.ball.vx - 2 * dot * nx;
      this.ball.vy = this.ball.vy - 2 * dot * ny;

      const hitX = this.cx + Math.cos(hitAngle) * this.arenaRadius;
      const hitY = this.cy + Math.sin(hitAngle) * this.arenaRadius;
      this.particles.emit(hitX, hitY, '#ffffff', 8, 0.8);
      this.sound.playWallBounce();
      this.shakeIntensity = 2;
    }

    handleGoal(scoringPlayer) {
      const isLeftScored = scoringPlayer === 'left';
      if (isLeftScored) {
        this.leftScore++;
        this.triggerHitFeedback('GOAL! +1', '#00e5ff');
      } else {
        this.rightScore++;
        this.triggerHitFeedback(this.mode === GameMode.ONLINE_1V1 ? 'RED POINT!' : 'CPU POINT!', '#ff1744');
      }

      this.updateScoreboard(scoringPlayer);
      this.sound.playGoal();
      this.shakeIntensity = 7;

      this.particles.emit(this.cx + this.ball.x, this.cy + this.ball.y, isLeftScored ? '#00e5ff' : '#ff1744', 35, 1.8);
      this.resetBall(isLeftScored ? 1 : -1);
    }

    // --- RENDERING PIPELINE ---
    render() {
      const ctx = this.ctx;
      const width = this.canvas.width / this.dpr;
      const height = this.canvas.height / this.dpr;

      if (width <= 0 || height <= 0) return;

      let shakeX = 0;
      let shakeY = 0;
      if (this.shakeIntensity > 0) {
        shakeX = (Math.random() - 0.5) * this.shakeIntensity;
        shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      }

      ctx.save();
      ctx.clearRect(0, 0, width, height);
      ctx.translate(this.cx + shakeX, this.cy + shakeY);

      this.renderArenaGround(ctx);
      this.renderArenaBoundaries(ctx);
      this.renderPaddles(ctx);
      this.renderBall(ctx);

      ctx.restore();
      this.particles.draw(ctx);
    }

    renderArenaGround(ctx) {
      const R = Math.max(30, this.arenaRadius);

      const fieldGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      fieldGrad.addColorStop(0, '#0d1527');
      fieldGrad.addColorStop(0.7, '#070b14');
      fieldGrad.addColorStop(1, '#020408');

      ctx.fillStyle = fieldGrad;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let r = 0.25; r < 1; r += 0.25) {
        ctx.beginPath();
        ctx.arc(0, 0, R * r, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(0, -R);
      ctx.lineTo(0, R);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    renderArenaBoundaries(ctx) {
      const R = Math.max(30, this.arenaRadius);

      // Top bumper
      ctx.save();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, R, -Math.PI + this.goalSpan, -this.goalSpan);
      ctx.stroke();

      // Bottom bumper
      ctx.beginPath();
      ctx.arc(0, 0, R, this.goalSpan, Math.PI - this.goalSpan);
      ctx.stroke();
      ctx.restore();

      // Left goal zone (Cyan)
      ctx.save();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, R, Math.PI - this.goalSpan, Math.PI + this.goalSpan);
      ctx.stroke();

      // Right goal zone (Red)
      ctx.strokeStyle = 'rgba(255, 23, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, R, -this.goalSpan, this.goalSpan);
      ctx.stroke();
      ctx.restore();
    }

    renderPaddles(ctx) {
      const R = Math.max(30, this.arenaRadius - this.paddleThickness / 2);
      const halfArc = this.paddleArcLength / 2;

      // Left Paddle (Cyan)
      ctx.save();
      ctx.strokeStyle = this.leftPaddle.color;
      ctx.lineWidth = this.paddleThickness + 10;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.18;

      ctx.beginPath();
      ctx.arc(0, 0, R, this.leftPaddle.angle - halfArc, this.leftPaddle.angle + halfArc);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = this.paddleThickness;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, R, this.leftPaddle.angle - halfArc * 0.7, this.leftPaddle.angle + halfArc * 0.7);
      ctx.stroke();
      ctx.restore();

      // Right Paddle (Red)
      ctx.save();
      ctx.strokeStyle = this.rightPaddle.color;
      ctx.lineWidth = this.paddleThickness + 10;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.18;

      ctx.beginPath();
      ctx.arc(0, 0, R, this.rightPaddle.angle - halfArc, this.rightPaddle.angle + halfArc);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = this.paddleThickness;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, R, this.rightPaddle.angle - halfArc * 0.7, this.rightPaddle.angle + halfArc * 0.7);
      ctx.stroke();
      ctx.restore();
    }

    renderBall(ctx) {
      const bx = this.ball.x;
      const by = this.ball.y;
      const br = this.ball.radius;

      // Motion trail
      for (let i = 0; i < this.ball.trail.length; i++) {
        const pt = this.ball.trail[i];
        const progress = (i + 1) / this.ball.trail.length;
        const trailRadius = br * (0.3 + progress * 0.6);
        ctx.fillStyle = `rgba(255, 255, 255, ${progress * 0.22})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, trailRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      const size = this.spriteSize;
      ctx.drawImage(this.ballSprite, bx - size / 2, by - size / 2, size, size);
    }

    // Rasterize the glow and sphere only when the canvas geometry changes.
    prepareBallSprite() {
      const br = this.ball.radius;
      const pixels = Math.ceil(br * 4.4 * this.dpr);
      this.spriteSize = pixels / this.dpr;
      this.ballSprite.width = this.ballSprite.height = pixels;
      const ctx = this.ballSprite.getContext('2d');
      ctx.scale(this.dpr, this.dpr);
      const bx = this.spriteSize / 2;
      const by = bx;
      const coronaGrad = ctx.createRadialGradient(bx, by, Math.max(1, br * 0.5), bx, by, Math.max(2, br * 2.2));
      coronaGrad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
      coronaGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = coronaGrad;
      ctx.beginPath();
      ctx.arc(bx, by, br * 2.2, 0, Math.PI * 2);
      ctx.fill();

      // 3D Ping Pong Sphere
      const sphereGrad = ctx.createRadialGradient(
        bx - br * 0.35,
        by - br * 0.35,
        Math.max(1, br * 0.1),
        bx,
        by,
        Math.max(2, br)
      );
      sphereGrad.addColorStop(0, '#ffffff');
      sphereGrad.addColorStop(0.5, '#e0f7fa');
      sphereGrad.addColorStop(0.85, '#80deea');
      sphereGrad.addColorStop(1, '#00838f');

      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- INITIALIZE ON LOAD ---
  window.addEventListener('DOMContentLoaded', () => {
    window.game = new SpherePingPong();
  });
})();
