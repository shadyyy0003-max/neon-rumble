'use strict';

const MAX_PLAYERS = 4;
const VALID_MODES = new Set(['ffa', '2v2']);
// Keep this allow-list aligned with the browser game's actual action names.
// In particular, light/taunt/prone/jumpLeft/jumpRight are real controls.
const VALID_ACTIONS = new Set([
  'left', 'right', 'up', 'down', 'jump', 'jumpLeft', 'jumpRight',
  'prone', 'guard', 'light', 'heavy', 'dash', 'special', 'taunt'
]);

function teamForSlot(slot, mode) {
  if (mode !== '2v2') return null;
  if (!Number.isInteger(slot) || slot < 1 || slot > 4) return null;
  return slot <= 2 ? 'red' : 'blue';
}

function isLobbyEditable(started, roundOver) {
  return started !== true || roundOver === true;
}

// A rematch is a round transition, never a host-side escape hatch from a live fight.
function canStartRematch(started, roundOver) {
  return started === true && roundOver === true;
}

// Returning to the room lobby is a host-authorized transition after the
// complete match, not after an intermediate round KO.
function canReturnToLobby(started, matchOver) {
  return started === true && matchOver === true;
}

function validateMode(mode, playerCount) {
  if (!VALID_MODES.has(mode)) return { ok: false, reason: 'invalid-mode' };
  if (mode === '2v2' && playerCount !== 4) return { ok: false, reason: '2v2-requires-four' };
  return { ok: true };
}


// Ignore duplicate or out-of-order input packets. A reconnecting client starts
// a fresh sequence only after its room slot is recreated, so within one slot
// every accepted packet must move the sequence forward.
function isNewerInputSequence(current, incoming) {
  return Number.isSafeInteger(incoming) && incoming > (Number.isSafeInteger(current) ? current : 0);
}

// Client controls are sent about every 33ms. Reject pathological bursts while
// allowing normal mobile jitter and comfortably exceeding the expected rate.
function isInputRateAllowed(lastAt, now, minIntervalMs = 12) {
  if (!Number.isFinite(now) || !Number.isFinite(minIntervalMs) || minIntervalMs < 0) return false;
  if (!Number.isFinite(lastAt) || lastAt <= 0) return true;
  return now >= lastAt && now - lastAt >= minIntervalMs;
}

function sanitizeActions(actions) {
  if (!Array.isArray(actions)) return [];
  return [...new Set(actions.filter(a => VALID_ACTIONS.has(a)))].slice(0, VALID_ACTIONS.size);
}

// Character IDs are array indexes in the browser roster. Never allow a
// fractional, string, NaN, or out-of-range value into a room roster.
function sanitizeCharacter(value, maxCharacter = 5) {
  return Number.isInteger(value) && value >= 0 && value <= maxCharacter ? value : 0;
}

function evaluateOutcome(players, mode) {
  const alive = players.filter(p => p && p.connected !== false && p.alive !== false && Number(p.hp ?? 1) > 0);
  if (mode === '2v2') {
    const redAlive = alive.some(p => teamForSlot(p.slot, mode) === 'red');
    const blueAlive = alive.some(p => teamForSlot(p.slot, mode) === 'blue');
    if (redAlive && blueAlive) return { over: false, winner: null };
    if (!redAlive && !blueAlive) return { over: true, winner: 'draw' };
    return { over: true, winner: redAlive ? 'red' : 'blue' };
  }
  if (alive.length > 1) return { over: false, winner: null };
  if (alive.length === 1) return { over: true, winner: alive[0].slot };
  return { over: true, winner: 'draw' };
}


// Combat targeting is slot-agnostic: local 1v1 and online 4-player modes share
// the same rule set. Fighter IDs are zero-based room slots.
function isAliveFighter(fighter) {
  return !!fighter && fighter.alive !== false && Number(fighter.hp ?? 1) > 0;
}

function areHostileSlots(aSlot, bSlot, mode) {
  if (!Number.isInteger(aSlot) || !Number.isInteger(bSlot) || aSlot === bSlot) return false;
  if (mode === '2v2') return teamForSlot(aSlot + 1, mode) !== teamForSlot(bSlot + 1, mode);
  return true;
}

function getHostileTargets(fighter, fighters, mode = 'ffa') {
  if (!fighter || !Array.isArray(fighters)) return [];
  return fighters.filter(target => isAliveFighter(target) &&
    areHostileSlots(fighter.id, target.id, mode));
}


// Shared damage/area-query primitives for the browser combat engine. These
// helpers deliberately accept an explicit mode so local versus stays intact.
function canDamage(attacker, target, mode = 'ffa') {
  if (!isAliveFighter(attacker) || !isAliveFighter(target)) return false;
  return areHostileSlots(attacker.id, target.id, mode);
}

function getHostileTargetsInRange(fighter, fighters, radius, mode = 'ffa', origin = null) {
  if (!Number.isFinite(radius) || radius < 0) return [];
  const ox = Number(origin?.x ?? fighter?.x);
  const oy = Number(origin?.y ?? fighter?.y);
  if (!Number.isFinite(ox) || !Number.isFinite(oy)) return [];
  return getHostileTargets(fighter, fighters, mode).filter(target =>
    Math.hypot(Number(target.x ?? 0) - ox, Number(target.y ?? 0) - oy) <= radius
  );
}

// Enumerate each live hostile pair exactly once. This is the primitive the
// multi-fighter collision/update loop can use instead of assuming 1-v-1.
function getHostilePairs(fighters, mode = 'ffa') {
  if (!Array.isArray(fighters)) return [];
  const live = fighters.filter(isAliveFighter).slice().sort((a, b) => a.id - b.id);
  const pairs = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      if (areHostileSlots(live[i].id, live[j].id, mode)) {
        pairs.push([live[i], live[j]]);
      }
    }
  }
  return pairs;
}

function getPrimaryTarget(fighter, fighters, mode = 'ffa') {

  const targets = getHostileTargets(fighter, fighters, mode);
  if (!targets.length) return null;
  return targets.sort((a, b) => {
    const da = Math.hypot((a.x || 0) - (fighter.x || 0), (a.y || 0) - (fighter.y || 0));
    const db = Math.hypot((b.x || 0) - (fighter.x || 0), (b.y || 0) - (fighter.y || 0));
    return da - db || a.id - b.id;
  })[0];
}


// Allocate the lowest vacant stable slot without renumbering existing players.
// Accept either a Map of slot -> player or an array of player records.
function findSocketMembership(rooms, socketId) {
  if (!(rooms instanceof Map) || typeof socketId !== 'string' || !socketId) return null;
  for (const room of rooms.values()) {
    if (!(room?.players instanceof Map)) continue;
    for (const player of room.players.values()) {
      if (player?.id === socketId) return { room: room.code ?? null, slot: player.slot ?? null };
    }
  }
  return null;
}

function nextAvailableSlot(players, maxPlayers = MAX_PLAYERS) {
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1) return null;
  const entries = players instanceof Map ? [...players.values()] : Array.isArray(players) ? players : [];
  const used = new Set(entries
    .map(player => Number(player?.slot))
    .filter(slot => Number.isInteger(slot) && slot >= 1 && slot <= maxPlayers));
  for (let slot = 1; slot <= maxPlayers; slot++) {
    if (!used.has(slot)) return slot;
  }
  return null;
}

function publicPlayers(players, mode) {
  return [...players].sort((a, b) => a.slot - b.slot).map(p => ({
    slot: p.slot,
    character: p.character,
    team: teamForSlot(p.slot, mode),
    connected: p.connected !== false,
  }));
}

module.exports = { MAX_PLAYERS, VALID_MODES, VALID_ACTIONS, teamForSlot, validateMode, isLobbyEditable, isNewerInputSequence, sanitizeActions, sanitizeCharacter, evaluateOutcome, publicPlayers, isAliveFighter, areHostileSlots, getHostileTargets, getHostilePairs, getPrimaryTarget, canDamage, getHostileTargetsInRange, findSocketMembership, nextAvailableSlot, canStartRematch, canReturnToLobby, isInputRateAllowed };
