# 🏓 Sphere PingPong (Circular Arena) - Online Multiplayer

A high-performance, real-time 360° circular pong game re-engineered with an **authoritative WebSocket multiplayer backend**, room matchmaking, and hardware-accelerated **HTML5 Canvas / Web Audio API**.

---

## 📲 Download for Android

**[Download Sphere PingPong for Android (.apk)](https://github.com/SONU2004129/Sphere-PingPong/raw/refs/heads/main/downloads/Sphere-PingPong-debug.apk)**

Android 7.0 or newer · 4.0 MB · Debug build

Open the downloaded APK on your phone and tap **Install**. Both CPU modes work offline. Online multiplayer requires an internet connection.

---

## 🌐 Real-Time Online Multiplayer Architecture

1. **Authoritative 60 FPS Server Loop**:
   - The server ([server.js](file:///e:/A%20Project/Sphere%20PingPong/server.js)) acts as the single source of truth for the sphere physics, wall bounces, paddle impacts, spin deflections, and goal scoring.
   - Prevents client desynchronization and cheating.
2. **Normalized Resolution-Independent Coordinates**:
   - The court radius is normalized ($R = 1.0$), ensuring that players on any screen size (desktop, tablet, or Android phone) experience identical physics and trajectories.
3. **Smooth Client Interpolation**:
   - Clients interpolate the ball position smoothly at 60Hz / 120Hz while sending paddle angle inputs at 40–60Hz.
4. **Room Matchmaking & Private Rooms**:
   - **⚡ Quick Match**: Instantly pairs two players waiting in the global matchmaking queue.
   - **➕ Create Private Room**: Generates a 4-digit code (e.g. `4821`) to invite a friend or connect from your Android phone.
   - **🔑 Join with Code**: Type the 4-digit code to jump directly into the 1v1 match.

---

## 🎮 Game Modes

- **🌐 ONLINE MULTIPLAYER (1V1)**: Real-time network duels across devices (PC vs Phone or Phone vs Phone).
- **👤 PLAYER VS CPU**: Single-player battle against adaptive AI with Relaxed, Standard, or Extreme difficulty.
- **🤖 CPU VS CPU**: Spectator mode with tactical AI cross-court slice aiming.

---

## 📱 Play in a Browser over Local Wi-Fi

1. Start the server on your PC:
   ```bash
   node server.js
   ```
2. The terminal will display your local network address (e.g. `http://192.168.x.x:3000`).
3. Open that address in Chrome on your Android phone (while on the same Wi-Fi network).
4. One device clicks **CREATE PRIVATE ROOM** and gets a 4-digit code.
5. The other device enters the code and clicks **JOIN**!
6. Enjoy real-time 60 FPS circular pong matches with live ping and countdown timers!
