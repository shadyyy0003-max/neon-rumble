'use strict';

// NEON RUMBLE room server.
// The room host is a spectator/authoritative simulation device and does not
// consume a fighter slot. Up to four fighter clients may join a room.
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { performance } = require('node:perf_hooks');
const { VALID_MODES, teamForSlot, validateMode, isNewerInputSequence, sanitizeActions, sanitizeCharacter, publicPlayers, findSocketMembership, nextAvailableSlot, isLobbyEditable, canStartRematch, canReturnToLobby, isInputRateAllowed } = require('./multiplayer-core');
// Host is a spectator; up to four fighter clients occupy slots P1-P4.
const MAX_PLAYERS = 4;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*' },
  transports: ['websocket', 'polling'],
  pingInterval: 25000,
  pingTimeout: 20000,
});
app.use(express.static(__dirname));
app.get('/health', (_req, res) => res.status(200).json({ ok: true, rooms: rooms.size }));

const rooms = new Map();
const MAX_CHARACTER = 5;

function makeCode() {
  let value;
  do { value = Math.random().toString(36).slice(2, 7).toUpperCase(); }
  while (!value || rooms.has(value));
  return value;
}
function publicRoom(room) {
  return {
    room: room.code,
    hostConnected: Boolean(room.host),
    players: publicPlayers([...room.players.values()], room.mode),
    maxPlayers: MAX_PLAYERS,
    mode: room.mode,
    started: room.started,
  };
}
function emitRoom(room, event, payload) { io.to(room.code).emit(event, payload); }
function getRoom(socket, code) {
  const room = rooms.get(String(code || '').trim().toUpperCase());
  if (!room || (room.host !== socket.id && ![...room.players.values()].some(p => p.id === socket.id))) return null;
  return room;
}
function playerBySocket(room, id) {
  for (const p of room.players.values()) if (p.id === id) return p;
  return null;
}
function cleanupRoom(room) {
  if (!room.host && room.players.size === 0) rooms.delete(room.code);
}
// Player slots are stable for the lifetime of a room. Repacking the roster
// after a pre-match departure would silently change the remaining clients'
// control index while their sockets still believe they own the old slot.

io.on('connection', socket => {
  socket.on('room:create', () => {
    const code = makeCode();
    const room = { code, host: socket.id, players: new Map(), mode: 'ffa', started: false, roundOver: false, matchOver: false, paused: false, stateSeq: 0, createdAt: Date.now() };
    rooms.set(code, room);
    socket.join(code);
    socket.emit('room:created', publicRoom(room));
  });

  socket.on('room:join', data => {
    const code = String(data?.room || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return socket.emit('room:error', { message: '找不到這個房間，請確認代碼。' });
    if (!room.host) return socket.emit('room:error', { message: '房主已離線，房間暫時無法加入。' });
    if (room.host === socket.id) return socket.emit('room:error', { message: '房主是觀戰者，不需要以玩家身份加入。' });
    // Joining is idempotent for a socket already in this room. A double tap,
    // delayed retry, or duplicate client event must never allocate a second
    // fighter slot to the same device.
    const existingPlayer = playerBySocket(room, socket.id);
    if (existingPlayer) {
      socket.join(code);
      return socket.emit('room:joined', { ...publicRoom(room), yourSlot: existingPlayer.slot });
    }
    // One socket may own only one fighter slot across all rooms. This avoids
    // ghost roster entries if a client retries a join against another room.
    const membership = findSocketMembership(rooms, socket.id);
    if (membership && membership.room !== room.code) {
      return socket.emit('room:error', { message: '此裝置已加入其他房間，請先離開原房間。' });
    }
    // A vacant slot may be reclaimed between rounds after a disconnect, but
    // never join an active fight. The host's authoritative snapshot sets
    // roundOver; this keeps the room's slot identity stable for rematches.
    if (room.started && !room.matchOver) return socket.emit('room:error', { message: '戰鬥已經開始，暫時不能加入。' });
    if (room.players.size >= MAX_PLAYERS) return socket.emit('room:error', { message: '房間已滿，最多四位戰鬥玩家。' });
    const slot = nextAvailableSlot(room.players, MAX_PLAYERS);
    if (slot === null) return socket.emit('room:error', { message: '房間已滿，最多四位戰鬥玩家。' });
    const player = { id: socket.id, slot, character: sanitizeCharacter(data?.character, MAX_CHARACTER), actions: [], lastInputAt: 0, lastInputPacketAt: 0, inputSeq: 0, joinedAt: Date.now() };
    room.players.set(slot, player);
    socket.join(code);
    socket.emit('room:joined', { ...publicRoom(room), yourSlot: slot });
    emitRoom(room, 'room:roster', publicRoom(room));
  });

  socket.on('room:leave', data => {
    const room = getRoom(socket, data?.room);
    if (!room) return;
    if (room.host === socket.id) {
      // The host owns the authoritative simulation. Once it leaves, the match
      // cannot safely continue; notify guests and retire the room immediately.
      emitRoom(room, 'room:host-left', { room: room.code, reason: 'host-left' });
      rooms.delete(room.code);
      for (const member of io.sockets.adapter.rooms.get(room.code) || []) {
        io.sockets.sockets.get(member)?.leave(room.code);
      }
      return;
    } else {
      const player = playerBySocket(room, socket.id);
      if (player) {
        room.players.delete(player.slot);
        emitRoom(room, 'room:player-left', { slot: player.slot });
      }
    }
    socket.leave(room.code);
    emitRoom(room, 'room:roster', publicRoom(room));
    cleanupRoom(room);
  });

  socket.on('room:character', data => {
    const room = getRoom(socket, data?.room);
    if (!room || !isLobbyEditable(room.started, room.matchOver)) return;
    const character = Number(data?.character);
    if (!Number.isInteger(character) || character < 0 || character > MAX_CHARACTER) return;
    const player = playerBySocket(room, socket.id);
    if (!player) return;
    player.character = character;
    emitRoom(room, 'room:roster', publicRoom(room));
  });

  socket.on('room:mode', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || !isLobbyEditable(room.started, room.matchOver)) return;
    const mode = String(data?.mode || '');
    if (!VALID_MODES.has(mode)) return;
    const check = validateMode(mode, room.players.size);
    if (!check.ok) return socket.emit('room:error', { message: check.reason === '2v2-requires-four' ? '2V2 必須剛好有四位戰鬥玩家。' : '不支援的遊戲模式。' });
    room.mode = mode;
    emitRoom(room, 'room:roster', publicRoom(room));
  });

  socket.on('room:start', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || (room.started && !room.matchOver)) return;
    if (room.players.size < 2 || room.players.size > MAX_PLAYERS) return socket.emit('room:error', { message: 'FFA 需要 2 至 4 位戰鬥玩家。' });
    const modeCheck = validateMode(room.mode, room.players.size);
    if (!modeCheck.ok) return socket.emit('room:error', { message: modeCheck.reason === '2v2-requires-four' ? '2V2 必須剛好有四位戰鬥玩家。' : '遊戲模式設定無效。' });
    room.started = true;
    room.roundOver = false;
    room.matchOver = false;
    room.paused = false;
    room.stateSeq = 0;
    room.lastStateAt = 0;
    room.matchConfig = { mode: room.mode, players: [...room.players.values()].sort((a, b) => a.slot - b.slot).map(p => ({ slot: p.slot, character: p.character, team: teamForSlot(p.slot, room.mode) })) };
    emitRoom(room, 'room:started', { ...publicRoom(room), config: room.matchConfig });
  });

  socket.on('player:input', data => {
    const room = getRoom(socket, data?.room);
    if (!room || !room.started) return;
    const player = playerBySocket(room, socket.id);
    if (!player) return;
    // Reject delayed/replayed packets before they can overwrite a newer
    // button state (for example, a stale 'left' packet after 'left' was released).
    // Every input packet must carry a valid monotonic sequence. Accepting
    // unsequenced packets would reopen the stale-packet overwrite path for
    // older clients or malformed traffic.
    if (!Number.isSafeInteger(data?.seq) || !isNewerInputSequence(player.inputSeq, data.seq)) return;
    // Use a monotonic clock for both rate limiting and the stale-input
    // watchdog. Date.now() can jump when the system clock is adjusted,
    // briefly disabling the limiter or releasing healthy players too early.
    const packetAt = performance.now();
    // Normal clients send every ~33ms. A 12ms floor tolerates jitter while
    // preventing one device from flooding the authoritative host with input.
    if (!isInputRateAllowed(player.lastInputPacketAt, packetAt, 12)) return;
    const actions = sanitizeActions(data?.actions);
    player.actions = actions;
    player.lastInputAt = packetAt;
    player.lastInputPacketAt = packetAt;
    player.inputSeq = data.seq;
    // Only the host simulation receives player inputs. Other players cannot
    // inject or overwrite another player's slot.
    if (room.host) io.to(room.host).emit('player:input', { slot: player.slot, actions, seq: player.inputSeq });
  });

  socket.on('host:state', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || !room.started || !data?.state) return;
    // Bound snapshot size and rate so one host cannot flood every client.
    const now = Date.now();
    if (now - (room.lastStateAt || 0) < 25) return; // maximum 40 snapshots/sec
    let encoded;
    try { encoded = JSON.stringify(data.state); } catch { return; }
    if (encoded.length > 900_000) return;
    // Track the authoritative round boundary so a disconnected player can
    // reclaim their original vacant slot only after the fight has ended.
    room.roundOver = data.state.roundOver === true;
    room.paused = data.state.paused === true;
    room.lastStateAt = now;
    room.stateSeq++;
    emitRoom(room, 'host:state', { seq: room.stateSeq, state: data.state });
  });

  socket.on('host:match-ended', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || !room.started || room.matchOver) return;
    // A round KO is not necessarily the end of the best-of-three match.
    // Only the host's final match result unlocks lobby edits and a new start.
    room.matchOver = true;
    room.roundOver = true;
    emitRoom(room, 'host:match-ended', { result: data?.result ?? null });
  });

  // Host may return the whole room to character select after a completed
  // match, or immediately from the synchronized pause menu while paused.
  socket.on('room:pause', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || !room.started || room.matchOver || typeof data?.paused !== 'boolean') return;
    room.paused = data.paused;
    emitRoom(room, 'room:pause', { paused: room.paused });
  });
  socket.on('room:lobby', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || !(canReturnToLobby(room.started, room.matchOver) || (room.started && room.paused && data?.fromPause === true))) return;
    room.started = false;
    room.roundOver = true;
    room.matchOver = true;
    room.paused = false;
    room.stateSeq = 0;
    emitRoom(room, 'room:lobby', { room: room.code, mode: room.mode, players: publicPlayers([...room.players.values()], room.mode) });
  });

  // A rematch keeps the same room and player slots. Only the host may
  // authorize it, so guests cannot reset an active match unilaterally.
  socket.on('host:rematch', data => {
    const room = getRoom(socket, data?.room);
    if (!room || room.host !== socket.id || !canStartRematch(room.started, room.matchOver)) return;
    // A rematch must satisfy the same roster constraints as the first start.
    // In particular, never silently launch a 3-player match with 2v2 rules
    // after someone disconnected during the previous round.
    if (room.players.size < 2 || room.players.size > MAX_PLAYERS) {
      return socket.emit('room:error', { message: '重新開戰至少需要兩位戰鬥玩家。' });
    }
    const modeCheck = validateMode(room.mode, room.players.size);
    if (!modeCheck.ok) {
      return socket.emit('room:error', { message: modeCheck.reason === '2v2-requires-four'
        ? '2V2 重新開戰需要四位玩家全部重新加入。'
        : '目前房間模式設定無效，無法重新開戰。' });
    }
    room.stateSeq = 0;
    room.lastStateAt = 0;
    room.roundOver = false;
    room.matchOver = false;
    room.matchConfig = { mode: room.mode, players: [...room.players.values()].sort((a, b) => a.slot - b.slot).map(p => ({ slot: p.slot, character: p.character, team: teamForSlot(p.slot, room.mode) })) };
    for (const player of room.players.values()) {
      player.actions = [];
      player.lastInputAt = 0;
      player.lastInputPacketAt = 0;
    }
    emitRoom(room, 'room:rematch', { room: room.code, mode: room.mode,
      players: publicPlayers([...room.players.values()], room.mode) });
  });

  socket.on('disconnect', () => {
    for (const room of rooms.values()) {
      if (room.host === socket.id) {
        // No host means no authoritative game loop. Close instead of leaving
        // an orphaned room that can never accept a new host or restart.
        emitRoom(room, 'room:host-left', { room: room.code, reason: 'host-disconnected' });
        rooms.delete(room.code);
        for (const member of io.sockets.adapter.rooms.get(room.code) || []) {
          io.sockets.sockets.get(member)?.leave(room.code);
        }
        continue;
      } else {
        const player = playerBySocket(room, socket.id);
        if (player) {
          room.players.delete(player.slot);
          emitRoom(room, 'room:player-left', { slot: player.slot });
          }
      }
      emitRoom(room, 'room:roster', publicRoom(room));
      cleanupRoom(room);
    }
  });
});

// Drop stale held buttons if a mobile browser backgrounds or loses packets.
// A healthy client sends an input heartbeat every ~33ms; 300ms without one
// is treated as a release so fighters cannot keep walking/attacking forever.
const inputWatchdog = setInterval(() => {
  const now = performance.now();
  for (const room of rooms.values()) {
    if (!room.started || !room.host) continue;
    for (const player of room.players.values()) {
      if (player.actions.length && player.lastInputAt && now - player.lastInputAt > 300) {
        player.actions = [];
        player.lastInputAt = 0;
        // Advance the accepted sequence watermark when forcibly releasing
        // held controls. Any delayed packet already in flight from before the
        // timeout is now stale and cannot re-press a button after the release.
        player.inputSeq += 1;
        io.to(room.host).emit('player:input', {
          slot: player.slot, actions: [], stale: true, seq: player.inputSeq
        });
      }
    }
  }
}, 100);
inputWatchdog.unref?.();

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`NEON RUMBLE multiplayer server listening on ${PORT}`));
