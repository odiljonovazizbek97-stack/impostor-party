// Twelve deterministic, hand-built SVG characters. The server assigns each
// player a unique index so nobody in a room has the same avatar.

const STYLES = [
  { a: '#38e8ff', b: '#4666ff', eye: 'round', mouth: 'smile', hat: 'antenna' },
  { a: '#a06bff', b: '#ff5cb4', eye: 'wink', mouth: 'grin', hat: 'crown' },
  { a: '#ffd166', b: '#ff7a45', eye: 'visor', mouth: 'smile', hat: 'cap' },
  { a: '#51f2a6', b: '#14a37f', eye: 'round', mouth: 'grin', hat: 'headphones' },
  { a: '#5b8cff', b: '#7a3ff2', eye: 'sleepy', mouth: 'smile', hat: 'beanie' },
  { a: '#ff6b9d', b: '#d62d6a', eye: 'star', mouth: 'o', hat: 'bow' },
  { a: '#b6f36b', b: '#36a33c', eye: 'round', mouth: 'smile', hat: 'leaf' },
  { a: '#63d4ff', b: '#2b63d9', eye: 'visor', mouth: 'grin', hat: 'goggles' },
  { a: '#ffc46b', b: '#b06a2c', eye: 'wink', mouth: 'smile', hat: 'cowboy' },
  { a: '#c9a0ff', b: '#6b46c1', eye: 'star', mouth: 'grin', hat: 'halo' },
  { a: '#5eead4', b: '#0e7490', eye: 'sleepy', mouth: 'o', hat: 'antenna' },
  { a: '#ff9a8b', b: '#ff4d6d', eye: 'round', mouth: 'smile', hat: 'spikes' }
];

export const AVATAR_COUNT = STYLES.length;
let uidCounter = 0;

function eyes(kind) {
  if (kind === 'visor') {
    return `<rect x="27" y="38" width="46" height="15" rx="7.5" fill="#101633" stroke="rgba(255,255,255,.4)" stroke-width="2"/>
      <circle cx="40" cy="45.5" r="3.5" fill="#8ff6ff"/><circle cx="60" cy="45.5" r="3.5" fill="#8ff6ff"/>
      <path d="M44 51 H56" stroke="rgba(143,246,255,.7)" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (kind === 'sleepy') {
    return `<path d="M31 45 Q40 51 49 45" fill="none" stroke="#121733" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M51 45 Q60 51 69 45" fill="none" stroke="#121733" stroke-width="3.4" stroke-linecap="round"/>`;
  }
  if (kind === 'star') {
    const star = (x) => `<path d="M${x} 39 l1.8 3.8 4.2 .5 -3 3 .8 4.2 -3.8 -2 -3.8 2 .8 -4.2 -3 -3 4.2 -.5 z" fill="#121733"/>`;
    return star(40) + star(60);
  }
  if (kind === 'wink') {
    return `<circle cx="40" cy="45" r="4.2" fill="#121733"/><circle cx="38.6" cy="43.6" r="1.4" fill="#fff" opacity=".9"/>
      <path d="M55 45 Q60 41 65 45" fill="none" stroke="#121733" stroke-width="3.4" stroke-linecap="round"/>`;
  }
  return `<circle cx="40" cy="45" r="4.4" fill="#121733"/><circle cx="60" cy="45" r="4.4" fill="#121733"/>
    <circle cx="38.6" cy="43.5" r="1.5" fill="#fff" opacity=".9"/><circle cx="58.6" cy="43.5" r="1.5" fill="#fff" opacity=".9"/>`;
}

function mouth(kind) {
  if (kind === 'grin') {
    return `<rect x="40" y="55" width="20" height="9" rx="4.5" fill="#121733"/>
      <path d="M42 56 H58" stroke="#fff" stroke-width="2" opacity=".85" stroke-linecap="round"/>`;
  }
  if (kind === 'o') {
    return `<ellipse cx="50" cy="59" rx="4" ry="5.5" fill="#121733"/>`;
  }
  return `<path d="M41 57 Q50 66 59 57" fill="none" stroke="#121733" stroke-width="3.2" stroke-linecap="round"/>`;
}

function hat(kind) {
  switch (kind) {
    case 'antenna':
      return `<path d="M50 22 V10" stroke="rgba(255,255,255,.75)" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="50" cy="8" r="4.5" fill="#fff" opacity=".92"/>`;
    case 'crown':
      return `<path d="M31 25 L36 10 L45 20 L50 7 L55 20 L64 10 L69 25 Z" fill="#ffd166" stroke="#b87912" stroke-width="1.6" stroke-linejoin="round"/>
        <circle cx="50" cy="14" r="2.2" fill="#ff5cb4"/>`;
    case 'cap':
      return `<path d="M22 36 Q26 13 50 14 Q74 13 78 36 Z" fill="#1b2450" opacity=".92"/>
        <path d="M20 36 Q50 27 80 36 Q50 43 20 36 Z" fill="#101833" stroke="rgba(255,255,255,.28)" stroke-width="1.5"/>`;
    case 'headphones':
      return `<path d="M22 48 A28 28 0 0 1 78 48" fill="none" stroke="#161c3c" stroke-width="6" stroke-linecap="round"/>
        <rect x="16" y="43" width="10" height="17" rx="5" fill="#161c3c"/><rect x="74" y="43" width="10" height="17" rx="5" fill="#161c3c"/>`;
    case 'beanie':
      return `<path d="M22 40 Q25 12 50 14 Q75 12 78 40 Z" fill="#26205c" stroke="rgba(255,255,255,.2)" stroke-width="1.5"/>
        <rect x="21" y="37" width="58" height="8" rx="4" fill="#191543"/>
        <circle cx="50" cy="11" r="6" fill="#f2e9ff"/>`;
    case 'bow':
      return `<path d="M72 24 L86 15 L86 33 Z" fill="#ff4d6d"/><path d="M72 24 L58 15 L58 33 Z" fill="#ff4d6d"/>
        <circle cx="72" cy="24" r="4.5" fill="#ffd166"/>`;
    case 'leaf':
      return `<path d="M50 21 Q50 6 68 7 Q67 24 50 21 Z" fill="#d9ff8a" stroke="#3f8b2f" stroke-width="1.4"/>
        <path d="M50 21 Q58 14 66 9" fill="none" stroke="#3f8b2f" stroke-width="1.4"/>`;
    case 'goggles':
      return `<path d="M24 43 H76" stroke="#141a3a" stroke-width="4"/>
        <circle cx="40" cy="45" r="10" fill="rgba(16,22,51,.75)" stroke="#d8e8ff" stroke-width="2.4"/>
        <circle cx="60" cy="45" r="10" fill="rgba(16,22,51,.75)" stroke="#d8e8ff" stroke-width="2.4"/>
        <path d="M30 45 H20 M70 45 H80" stroke="#141a3a" stroke-width="4"/>`;
    case 'cowboy':
      return `<ellipse cx="50" cy="25" rx="36" ry="7" fill="#5b3217" stroke="#2c1809" stroke-width="1.6"/>
        <path d="M32 25 Q33 8 50 8 Q67 8 68 25 Z" fill="#7a4420" stroke="#2c1809" stroke-width="1.6"/>
        <path d="M33 20 H67" stroke="#ffd166" stroke-width="2.4"/>`;
    case 'halo':
      return `<ellipse cx="50" cy="10" rx="17" ry="5" fill="none" stroke="#ffd166" stroke-width="3" opacity=".95"/>`;
    case 'spikes':
      return `<path d="M30 27 L27 13 L40 21 Z" fill="#1a2145"/><path d="M50 20 L50 6 L60 19 Z" fill="#1a2145"/><path d="M70 27 L73 13 L60 21 Z" fill="#1a2145"/>`;
    default:
      return '';
  }
}

export function avatarSVG(id) {
  const index = ((Number(id) || 0) % STYLES.length + STYLES.length) % STYLES.length;
  const style = STYLES[index];
  const uid = `ipa${++uidCounter}`;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Player avatar ${index + 1}">
    <defs>
      <linearGradient id="${uid}g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${style.a}"/><stop offset="1" stop-color="${style.b}"/>
      </linearGradient>
      <radialGradient id="${uid}h" cx="35%" cy="24%" r="80%">
        <stop offset="0" stop-color="#ffffff" stop-opacity=".6"/>
        <stop offset=".62" stop-color="#ffffff" stop-opacity=".06"/>
        <stop offset="1" stop-color="#000000" stop-opacity=".2"/>
      </radialGradient>
    </defs>
    <rect width="100" height="100" rx="26" fill="url(#${uid}g)"/>
    <circle cx="16" cy="16" r="24" fill="#ffffff" opacity=".09"/>
    <path d="M6 100 Q10 73 50 73 Q90 73 94 100 Z" fill="rgba(0,0,0,.24)"/>
    <circle cx="50" cy="46" r="27" fill="url(#${uid}h)" stroke="rgba(255,255,255,.42)" stroke-width="1.6"/>
    ${eyes(style.eye)}
    ${mouth(style.mouth)}
    ${hat(style.hat)}
  </svg>`;
}
