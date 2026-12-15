import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignRoles,
  CODE_ALPHABET,
  evaluateWin,
  generateRoomCode,
  impostorCountFor,
  isValidCode,
  normalizeCode,
  randomWord,
  tallyVotes,
  WORDS
} from '../server/gameLogic.js';

// Deterministic pseudo-random generator for repeatable tests.
function seq(seed = 1) {
  let value = seed >>> 0;
  return (max) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return Math.floor((value / 4294967296) * max);
  };
}

test('room codes are 6 characters from the safe alphabet and avoid collisions', () => {
  const taken = new Set();
  for (let i = 0; i < 200; i += 1) {
    const code = generateRoomCode(taken, seq(7));
    assert.equal(code.length, 6);
    assert.match(code, new RegExp(`^[${CODE_ALPHABET}]{6}$`));
    assert.ok(!taken.has(code));
    taken.add(code);
  }
  assert.equal(isValidCode('AB12CD'), true);
  assert.equal(isValidCode(normalizeCode(' ab-12cd ')), true);
  assert.equal(isValidCode('ABC'), false);
});

test('impostor count follows the 7-player threshold', () => {
  assert.equal(impostorCountFor(3), 1);
  assert.equal(impostorCountFor(6), 1);
  assert.equal(impostorCountFor(7), 2);
  assert.equal(impostorCountFor(10), 2);
});

test('role assignment picks the right impostors and only crew receive the word', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const { roles, impostorIds, word } = assignRoles(ids, { impostors: 2, word: 'Lighthouse', rand: seq(3) });
  assert.equal(impostorIds.length, 2);
  assert.equal(new Set(impostorIds).size, 2);
  assert.equal(Object.keys(roles).length, ids.length);
  assert.equal(impostors(roles), 2);
  assert.ok(WORDS.includes(randomWord(seq(4))));
  assert.equal(word, 'Lighthouse');
  for (const id of ids) {
    if (roles[id] === 'impostor') assert.ok(impostorIds.includes(id));
    else assert.ok(!impostorIds.includes(id));
  }
});

function impostors(roles) {
  return Object.values(roles).filter((role) => role === 'impostor').length;
}

test('vote tally finds a sole winner and detects ties', () => {
  const ids = ['a', 'b', 'c'];
  const decisive = tallyVotes(new Map([['a', 'c'], ['b', 'c'], ['c', 'a']]), ids);
  assert.equal(decisive.tie, false);
  assert.equal(decisive.eliminatedId, 'c');
  assert.equal(decisive.counts.c, 2);

  const tied = tallyVotes(new Map([['a', 'b'], ['b', 'c'], ['c', 'a']]), ids);
  assert.equal(tied.tie, true);
  assert.equal(tied.eliminatedId, null);

  // Votes from ineligible voters or to ineligible targets are ignored.
  const filtered = tallyVotes(new Map([['a', 'b'], ['ghost', 'a'], ['b', 'ghost']]), ids);
  assert.equal(filtered.eliminatedId, 'b');
  assert.equal(filtered.counts.b, 1);
});

test('win conditions match the elimination rules', () => {
  const players = (impostorsAlive, crewAlive) => [
    ...Array.from({ length: impostorsAlive }, () => ({ alive: true, role: 'impostor' })),
    ...Array.from({ length: crewAlive }, () => ({ alive: true, role: 'crew' })),
    { alive: false, role: 'crew' }
  ];
  assert.equal(evaluateWin(players(0, 3)), 'crew');
  assert.equal(evaluateWin(players(1, 2)), null);
  assert.equal(evaluateWin(players(1, 1)), 'impostor');
  assert.equal(evaluateWin(players(2, 1)), 'impostor');
});
