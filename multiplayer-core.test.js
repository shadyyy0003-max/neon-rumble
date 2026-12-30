'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('./multiplayer-core');

test('2v2 is unavailable until exactly four players are present', () => {
  assert.deepEqual(core.validateMode('2v2', 2), { ok: false, reason: '2v2-requires-four' });
  assert.deepEqual(core.validateMode('2v2', 3), { ok: false, reason: '2v2-requires-four' });
  assert.deepEqual(core.validateMode('2v2', 4), { ok: true });
});

test('2v2 teams are P1/P2 red and P3/P4 blue', () => {
  assert.deepEqual([1, 2, 3, 4].map(s => core.teamForSlot(s, '2v2')), ['red', 'red', 'blue', 'blue']);
  assert.deepEqual([1, 2, 3, 4].map(s => core.teamForSlot(s, 'ffa')), [null, null, null, null]);
});

test('FFA ends when one fighter remains', () => {
  const players = [{ slot: 1, hp: 0 }, { slot: 2, hp: 10 }, { slot: 3, hp: 0 }];
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: true, winner: 2 });
});

test('2v2 ends only when one team has no surviving connected players', () => {
  const players = [
    { slot: 1, hp: 20 }, { slot: 2, hp: 0 },
    { slot: 3, hp: 0 }, { slot: 4, hp: 0 },
  ];
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: true, winner: 'red' });
  players[0].connected = false;
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: true, winner: 'draw' });
});

test('input sequence rejects duplicate and out-of-order packets', () => {
  assert.equal(core.isNewerInputSequence(8, 9), true);
  assert.equal(core.isNewerInputSequence(8, 8), false);
  assert.equal(core.isNewerInputSequence(8, 7), false);
  assert.equal(core.isNewerInputSequence(0, 1), true);
  assert.equal(core.isNewerInputSequence(0, NaN), false);
});

test('input sequence must be a safe integer before server acceptance', () => {
  for (const seq of [undefined, null, NaN, Infinity, 1.5, '9', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(Number.isSafeInteger(seq), false);
  }
  assert.equal(Number.isSafeInteger(9), true);
});

test('watchdog release watermark rejects delayed pre-timeout held input', () => {
  const lastAccepted = 41;
  const afterForcedRelease = lastAccepted + 1;
  assert.equal(core.isNewerInputSequence(afterForcedRelease, 41), false);
  assert.equal(core.isNewerInputSequence(afterForcedRelease, 42), false);
  assert.equal(core.isNewerInputSequence(afterForcedRelease, 43), true);
});

test('action packets are allow-listed and deduplicated', () => {
  assert.deepEqual(core.sanitizeActions(['left', 'light', 'left', 'admin', null]), ['left', 'light']);
});


test('browser combat actions are preserved by the server allow-list', () => {
  const browserActions = [
    'left', 'right', 'up', 'down', 'jump', 'jumpLeft', 'jumpRight',
    'prone', 'guard', 'light', 'heavy', 'dash', 'special', 'taunt'
  ];
  assert.deepEqual(core.sanitizeActions(browserActions), browserActions);
});

test('unknown or malformed actions are discarded without rejecting valid input', () => {
  assert.deepEqual(core.sanitizeActions(['light', 'admin', null, 'special', 'light']), ['light', 'special']);
  assert.deepEqual(core.sanitizeActions('light'), []);
});


test('FFA targeting returns every living opponent and picks the nearest', () => {
  const fighters = [
    { id: 0, x: 100, y: 0, hp: 80 },
    { id: 1, x: 500, y: 0, hp: 70 },
    { id: 2, x: 140, y: 0, hp: 60 },
    { id: 3, x: 120, y: 0, hp: 0 },
  ];
  assert.deepEqual(core.getHostileTargets(fighters[0], fighters, 'ffa').map(f => f.id), [1, 2]);
  assert.equal(core.getPrimaryTarget(fighters[0], fighters, 'ffa').id, 2);
});

test('2v2 targeting excludes teammates and includes both opposing fighters', () => {
  const fighters = [
    { id: 0, x: 100, hp: 80 }, { id: 1, x: 130, hp: 80 },
    { id: 2, x: 300, hp: 80 }, { id: 3, x: 330, hp: 80 },
  ];
  assert.deepEqual(core.getHostileTargets(fighters[0], fighters, '2v2').map(f => f.id), [2, 3]);
  assert.equal(core.getPrimaryTarget(fighters[1], fighters, '2v2').id, 2);
  assert.equal(core.getPrimaryTarget(fighters[2], fighters, '2v2').id, 1);
});

test('target selection handles missing or eliminated fighters safely', () => {
  assert.deepEqual(core.getHostileTargets(null, [], 'ffa'), []);
  const fighters = [{ id: 0, hp: 0 }, { id: 1, hp: 0 }];
  assert.equal(core.getPrimaryTarget(fighters[0], fighters, 'ffa'), null);
});


test('damage checks reject allies, self, dead fighters and accept enemies', () => {
  const fighters = [
    { id: 0, hp: 80 }, { id: 1, hp: 80 },
    { id: 2, hp: 80 }, { id: 3, hp: 0 },
  ];
  assert.equal(core.canDamage(fighters[0], fighters[1], '2v2'), false);
  assert.equal(core.canDamage(fighters[0], fighters[2], '2v2'), true);
  assert.equal(core.canDamage(fighters[0], fighters[0], 'ffa'), false);
  assert.equal(core.canDamage(fighters[0], fighters[3], 'ffa'), false);
});

test('area targeting returns all enemies inside radius without including teammates', () => {
  const fighters = [
    { id: 0, x: 100, y: 100, hp: 100 },
    { id: 1, x: 110, y: 100, hp: 100 },
    { id: 2, x: 130, y: 100, hp: 100 },
    { id: 3, x: 240, y: 100, hp: 100 },
  ];
  assert.deepEqual(core.getHostileTargetsInRange(fighters[0], fighters, 50, '2v2').map(f => f.id), [2]);
  assert.deepEqual(core.getHostileTargetsInRange(fighters[0], fighters, 50, 'ffa').map(f => f.id), [1, 2]);
  assert.deepEqual(core.getHostileTargetsInRange(fighters[0], fighters, -1, 'ffa'), []);
});


test('hostile pair enumeration creates each FFA matchup once', () => {
  const fighters = [0, 1, 2, 3].map(id => ({ id, hp: 100 }));
  const pairs = core.getHostilePairs(fighters, 'ffa').map(([a, b]) => [a.id, b.id]);
  assert.deepEqual(pairs, [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]);
});

test('hostile pair enumeration excludes teammates in 2v2', () => {
  const fighters = [0, 1, 2, 3].map(id => ({ id, hp: 100 }));
  const pairs = core.getHostilePairs(fighters, '2v2').map(([a, b]) => [a.id, b.id]);
  assert.deepEqual(pairs, [[0, 2], [0, 3], [1, 2], [1, 3]]);
});

test('hostile pair enumeration ignores eliminated fighters and malformed input', () => {
  assert.deepEqual(core.getHostilePairs(null, 'ffa'), []);
  const fighters = [{ id: 0, hp: 100 }, { id: 1, hp: 0 }, { id: 2, hp: 100 }];
  assert.deepEqual(core.getHostilePairs(fighters, 'ffa').map(([a, b]) => [a.id, b.id]), [[0, 2]]);
});

test('disconnecting a player removes only that slot from FFA outcome checks', () => {
  const players = [
    { slot: 1, hp: 80, connected: true },
    { slot: 2, hp: 50, connected: false },
    { slot: 3, hp: 35, connected: true },
    { slot: 4, hp: 0, connected: true },
  ];
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: false, winner: null });
  players[3].connected = false;
  players[3].hp = 0;
  players[2].hp = 0;
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: true, winner: 1 });
});

test('2v2 disconnect of one teammate does not end the match while their partner survives', () => {
  const players = [
    { slot: 1, hp: 0, connected: false },
    { slot: 2, hp: 45, connected: true },
    { slot: 3, hp: 70, connected: true },
    { slot: 4, hp: 0, connected: false },
  ];
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: false, winner: null });
  players[2].hp = 0;
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: true, winner: 'red' });
});

test('a disconnected host-side slot does not shift the identity/team of remaining 2v2 slots', () => {
  assert.equal(core.teamForSlot(2, '2v2'), 'red');
  assert.equal(core.teamForSlot(3, '2v2'), 'blue');
  assert.equal(core.teamForSlot(4, '2v2'), 'blue');
  assert.deepEqual(core.publicPlayers([
    { slot: 2, character: 1, connected: true },
    { slot: 4, character: 5, connected: true },
  ], '2v2').map(p => [p.slot, p.team]), [[2, 'red'], [4, 'blue']]);
});


test('character selection accepts only valid integer roster indexes', () => {
  assert.equal(core.sanitizeCharacter(0), 0);
  assert.equal(core.sanitizeCharacter(5), 5);
  for (const value of [1.5, '2', -1, 6, NaN, Infinity, null, undefined]) {
    assert.equal(core.sanitizeCharacter(value), 0);
  }
});

test('four-player FFA only ends when one fighter remains', () => {
  const players = [1, 2, 3, 4].map(slot => ({ slot, hp: 100, connected: true }));
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: false, winner: null });
  players[1].hp = 0;
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: false, winner: null });
  players[2].connected = false;
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: false, winner: null });
  players[0].hp = 0;
  assert.deepEqual(core.evaluateOutcome(players, 'ffa'), { over: true, winner: 4 });
});

test('four-player 2v2 ends only after an entire team is eliminated', () => {
  const players = [1, 2, 3, 4].map(slot => ({ slot, hp: 100, connected: true }));
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: false, winner: null });
  players[2].hp = 0;
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: false, winner: null });
  players[3].connected = false;
  assert.deepEqual(core.evaluateOutcome(players, '2v2'), { over: true, winner: 'red' });
});

test('all four 2v2 slots can target both opposing slots but never either teammate', () => {
  const fighters = [0, 1, 2, 3].map(id => ({ id, hp: 100, x: id * 10, y: 0 }));
  const targets = fighters.map(f => core.getHostileTargets(f, fighters, '2v2').map(t => t.id));
  assert.deepEqual(targets, [[2, 3], [2, 3], [0, 1], [0, 1]]);
});

test('all four FFA slots can target the other three fighters', () => {
  const fighters = [0, 1, 2, 3].map(id => ({ id, hp: 100 }));
  for (const fighter of fighters) {
    assert.deepEqual(core.getHostileTargets(fighter, fighters, 'ffa').map(t => t.id),
      fighters.filter(t => t.id !== fighter.id).map(t => t.id));
  }
});


test('slot allocation fills the first vacancy without shifting existing identities', () => {
  const players = new Map([
    [2, { slot: 2, character: 1 }],
    [4, { slot: 4, character: 5 }],
  ]);
  assert.equal(core.nextAvailableSlot(players, 4), 1);
  players.set(1, { slot: 1, character: 2 });
  assert.equal(core.nextAvailableSlot(players, 4), 3);
  players.set(3, { slot: 3, character: 0 });
  assert.equal(core.nextAvailableSlot(players, 4), null);
});

test('slot allocation ignores malformed and out-of-range slot records', () => {
  assert.equal(core.nextAvailableSlot([
    { slot: 0 }, { slot: 2 }, { slot: 2 }, { slot: 9 }, { slot: 1.5 }, null
  ], 4), 1);
  assert.equal(core.nextAvailableSlot([], 0), null);
});


test('socket membership lookup prevents one device occupying multiple room slots', () => {
  const rooms = new Map([
    ['AAA', { code: 'AAA', players: new Map([[1, { id: 'socket-a', slot: 1 }]]) }],
    ['BBB', { code: 'BBB', players: new Map([[2, { id: 'socket-b', slot: 2 }]]) }],
  ]);
  assert.deepEqual(core.findSocketMembership(rooms, 'socket-a'), { room: 'AAA', slot: 1 });
  assert.equal(core.findSocketMembership(rooms, 'socket-c'), null);
  assert.equal(core.findSocketMembership(null, 'socket-a'), null);
  assert.equal(core.findSocketMembership(rooms, ''), null);
});


test('lobby settings are editable before a match and between completed rounds only', () => {
  assert.equal(core.isLobbyEditable(false, false), true);
  assert.equal(core.isLobbyEditable(true, false), false);
  assert.equal(core.isLobbyEditable(true, true), true);
  assert.equal(core.isLobbyEditable(false, true), true);
});


test('rematches are allowed only after a started round has ended', () => {
  assert.equal(core.canStartRematch(false, false), false);
  assert.equal(core.canStartRematch(true, false), false);
  assert.equal(core.canStartRematch(false, true), false);
  assert.equal(core.canStartRematch(true, true), true);
});


test('a completed best-of-three match unlocks the room lobby, but an intermediate KO does not', () => {
  // The server's matchOver flag is deliberately separate from roundOver:
  // a round can end and auto-advance without allowing lobby edits.
  assert.equal(core.isLobbyEditable(true, false), false);
  assert.equal(core.canStartRematch(true, false), false);
  assert.equal(core.isLobbyEditable(true, true), true);
  assert.equal(core.canStartRematch(true, true), true);
});

test('input rate limiter accepts normal cadence and rejects rapid bursts', () => {
  assert.equal(core.isInputRateAllowed(0, 1000, 12), true);
  assert.equal(core.isInputRateAllowed(1000, 1012, 12), true);
  assert.equal(core.isInputRateAllowed(1000, 1011, 12), false);
  assert.equal(core.isInputRateAllowed(1000, 1033, 12), true);
  assert.equal(core.isInputRateAllowed(1000, 999, 12), false);
  assert.equal(core.isInputRateAllowed(1000, NaN, 12), false);
});

test('room lobby transition is allowed only after the complete match ends', () => {
  assert.equal(core.canReturnToLobby(false, false), false);
  assert.equal(core.canReturnToLobby(true, false), false);
  assert.equal(core.canReturnToLobby(false, true), false);
  assert.equal(core.canReturnToLobby(true, true), true);
});
