// Raft 2D - WebSocket Relay Server (Variant B, no WebRTC, no NAT issues)
// Deploy: Render.com / Fly.io / Railway - Node 18+
// Start: npm install && npm start
// Env: PORT (auto on Render), no other config needed

const WebSocket = require('ws');
const PORT = process.env.PORT || 8080;
const wss = new WebSocket.Server({ port: PORT });

// rooms: Map<code, Set<ws>>
// state per room: shared items, tiles, inv, levels - host is authoritative, relay just forwards
// For simplicity relay is dumb: it forwards every message to other peers in same room.
// Game logic (host authoritative) stays in browser, exactly like your current code.

const rooms = new Map();

function getRoom(code) {
  if (!rooms.has(code)) rooms.set(code, new Set());
  return rooms.get(code);
}

function broadcast(room, sender, data) {
  for (const ws of room) {
    if (ws !== sender && ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

wss.on('connection', (ws) => {
  let roomCode = null;
  let isHost = false;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    // { t: 'join', code: '1234', host: true/false }
    if (msg.t === 'join') {
      roomCode = String(msg.code || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
      if (!roomCode) return;
      isHost = !!msg.host;
      const room = getRoom(roomCode);
      room.add(ws);
      ws.send(JSON.stringify({ t: 'joined', code: roomCode, host: isHost, players: room.size }));
      // notify others
      broadcast(room, ws, JSON.stringify({ t: 'peer-joined', players: room.size }));
      return;
    }

    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;

    // Forward everything else: st, sy, ev, act, presence (__p)
    // msg already has { t, d } shape from client
    broadcast(room, ws, raw.toString());
  });

  ws.on('close', () => {
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    room.delete(ws);
    if (room.size === 0) rooms.delete(roomCode);
    else broadcast(room, ws, JSON.stringify({ t: 'peer-left', players: room.size }));
  });
});

console.log(`Raft relay running on :${PORT}`);
