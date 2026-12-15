import { randomInt } from 'node:crypto';

// Ambiguous characters (I, O, 0, 1) are intentionally excluded so codes are
// easy to read out loud and type on a phone keyboard.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const MAX_AVATARS = 12;

export const WORDS = [
  'Cinema', 'Mountain', 'Bicycle', 'Cactus', 'Pirate', 'Telescope', 'Soup',
  'Airport', 'Guitar', 'Blizzard', 'Sunflower', 'Submarine', 'Pancake',
  'Library', 'Rollercoaster', 'Umbrella', 'Dragon', 'Marble', 'Lighthouse',
  'Sneaker', 'Coral', 'Space station', 'Cookie', 'Waterfall', 'Camera',
  'Wizard', 'Bus stop', 'Helicopter', 'Aquarium', 'Volcano', 'Train',
  'Moonlight', 'Popcorn', 'Skateboard', 'Dinosaur', 'Postcard', 'Harbor',
  'Kite', 'Robot', 'Pineapple', 'Thunderstorm', 'Violin', 'Sandwich',
  'Observatory', 'Turtle', 'Backpack', 'Watering can', 'Circus', 'Lantern',
  'Surfboard', 'Mushroom', 'Snowman', 'Ticket', 'Fountain', 'Castle',
  'Headphones', 'Zebra', 'Tent', 'Paintbrush', 'Planet', 'Hamburger',
  'River', 'Alarm clock', 'Feather', 'Carnival', 'Ice cream', 'Compass',
  'Balloon', 'Garden', 'Motorbike', 'Laptop', 'Pillow', 'Stadium',
  'Fireworks', 'Suitcase', 'Seashell', 'Mirror', 'Banana', 'Waterfall',
  'Gallery', 'Windmill', 'Blanket', 'Bubble', 'Magnet', 'Candle',
  'Soccer ball', 'Rainbow', 'Espresso', 'Trampoline', 'Octopus'
];

export function randomIndex(max, rand = randomInt) {
  return rand(max);
}

export function generateRoomCode(taken = new Set(), rand = randomInt) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) {
      code += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
    }
    if (!taken.has(code)) return code;
  }
  throw new Error('Unable to generate a unique room code');
}

export function randomWord(rand = randomInt) {
  return WORDS[rand(WORDS.length)];
}

export function impostorCountFor(playerCount) {
  return playerCount >= 7 ? 2 : 1;
}

export function assignRoles(playerIds, { impostors = 1, word, rand = randomInt } = {}) {
  const ids = [...playerIds];
  const shuffled = [...ids];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = rand(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const chosen = new Set(shuffled.slice(0, Math.min(impostors, ids.length)));
  const roles = {};
  for (const id of ids) roles[id] = chosen.has(id) ? 'impostor' : 'crew';
  return { roles, impostorIds: [...chosen], word: chosen.size ? word : null };
}

export function tallyVotes(votes, eligibleIds) {
  const eligible = [...eligibleIds];
  const counts = new Map(eligible.map((id) => [id, 0]));
  for (const [voter, target] of votes) {
    if (eligible.includes(voter) && counts.has(target)) {
      counts.set(target, counts.get(target) + 1);
    }
  }
  const max = Math.max(0, ...counts.values());
  const leaders = [...counts.entries()]
    .filter(([, count]) => count === max && count > 0)
    .map(([id]) => id);
  return {
    counts: Object.fromEntries(counts),
    leaders,
    tie: leaders.length > 1,
    eliminatedId: leaders.length === 1 ? leaders[0] : null
  };
}

export function evaluateWin(players) {
  const alive = players.filter((p) => p.alive);
  const impostors = alive.filter((p) => p.role === 'impostor').length;
  const crew = alive.filter((p) => p.role === 'crew').length;
  if (impostors === 0) return 'crew';
  if (impostors >= crew) return 'impostor';
  return null;
}

export function cleanName(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 18) || 'Player';
}

export function cleanChat(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 240);
}

export function normalizeCode(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

export function isValidCode(value) {
  return normalizeCode(value).length === CODE_LENGTH;
}
