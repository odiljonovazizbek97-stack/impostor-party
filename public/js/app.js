import { SoundBoard } from './audio.js';
import { avatarSVG, AVATAR_COUNT } from './avatars.js';

if (typeof window.io !== 'function') {
  const toast = document.getElementById('toast');
  if (toast) {
    toast.textContent = 'Could not load the real-time connection. Refresh the page.';
    toast.classList.add('show');
  }
  throw new Error('Socket.IO client was not loaded');
}

const $ = (selector) => document.querySelector(selector);
const el = {
  nameInput: $('#nameInput'),
  codeInput: $('#codeInput'),
  avatarPicker: $('#avatarPicker'),
  createBtn: $('#createBtn'),
  joinBtn: $('#joinBtn'),
  lobbyCode: $('#lobbyCode'),
  lobbyCount: $('#lobbyCount'),
  lobbyPlayers: $('#lobbyPlayers'),
  lobbyStatus: $('#lobbyStatus'),
  startBtn: $('#startBtn'),
  leaveLobbyBtn: $('#leaveLobbyBtn'),
  copyCodeBtn: $('#copyCodeBtn'),
  chipCode: $('#chipCode'),
  roomChip: $('#roomChip'),
  copyChip: $('#copyChip'),
  connDot: $('#connDot'),
  soundBtn: $('#soundBtn'),
  soundIcon: $('#soundIcon'),
  soundLabel: $('#soundLabel'),
  gamePlayers: $('#gamePlayers'),
  playerCount: $('#playerCount'),
  phaseBanner: $('#phaseBanner'),
  stageContent: $('#stageContent'),
  chatLog: $('#chatLog'),
  chatForm: $('#chatForm'),
  chatInput: $('#chatInput'),
  playersPanel: $('#playersPanel'),
  chatPanel: $('#chatPanel'),
  playersToggle: $('#playersToggle'),
  chatToggle: $('#chatToggle'),
  roleButton: $('#roleButton'),
  revealOverlay: $('#revealOverlay'),
  flipCard: $('#flipCard'),
  flipFront: $('#flipFront'),
  flipBtn: $('#flipBtn'),
  enterGameBtn: $('#enterGameBtn'),
  revealIcon: $('#revealIcon'),
  revealRole: $('#revealRole'),
  revealWordBox: $('#revealWordBox'),
  revealWord: $('#revealWord'),
  revealHint: $('#revealHint'),
  resultOverlay: $('#resultOverlay'),
  resultCard: $('#resultCard'),
  resultTag: $('#resultTag'),
  resultTitle: $('#resultTitle'),
  resultAvatar: $('#resultAvatar'),
  resultText: $('#resultText'),
  resultDetails: $('#resultDetails'),
  resultClose: $('#resultClose'),
  victoryOverlay: $('#victoryOverlay'),
  victoryCard: $('#victoryCard'),
  victoryIcon: $('#victoryIcon'),
  victoryEyebrow: $('#victoryEyebrow'),
  victoryTitle: $('#victoryTitle'),
  victoryText: $('#victoryText'),
  victoryRoles: $('#victoryRoles'),
  playAgainBtn: $('#playAgainBtn'),
  victoryCloseBtn: $('#victoryCloseBtn'),
  toast: $('#toast'),
  ghostLayer: $('#ghostLayer')
};

const SESSION_KEY = 'ip-session-v1';
const NAME_KEY = 'ip-name-v1';
const AVATAR_KEY = 'ip-avatar-v1';

const sound = new SoundBoard();
const state = {
  socket: window.io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 400,
    reconnectionDelayMax: 2000
  }),
  room: null,
  you: null,
  name: localStorage.getItem(NAME_KEY) || '',
  avatar: Number(localStorage.getItem(AVATAR_KEY)) || 0,
  messages: [],
  seenPlayers: new Set(),
  pendingJoin: null,
  selectedTarget: null,
  lastRevealedRound: -1,
  revealedFlipped: false,
  busy: false,
  toastTimer: null
};

// ------------------------------ small helpers ----------------------------
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

function saveSession() {
  if (!state.room || !state.you) return;
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    code: state.room.code,
    id: state.you.id,
    token: state.you.token
  }));
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function savePrefs() {
  localStorage.setItem(NAME_KEY, state.name);
  localStorage.setItem(AVATAR_KEY, String(state.avatar));
}

function showScreen(name) {
  for (const screen of document.querySelectorAll('.screen')) {
    screen.classList.toggle('active', screen.id === `screen-${name}`);
  }
}

function toast(message) {
  el.toast.textContent = String(message);
  el.toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2800);
}

function ask(event, payload = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result || { ok: false, error: 'No response from server.' });
    };
    const timer = setTimeout(() => {
      finish({ ok: false, error: 'Server did not respond. Check your connection.' });
    }, 7000);
    try {
      state.socket.emit(event, payload, finish);
    } catch (error) {
      finish({ ok: false, error: error.message });
    }
  });
}

async function runAction(action) {
  if (state.busy) return;
  state.busy = true;
  try { await action(); } finally { state.busy = false; }
}

function fail(result) {
  toast(result?.error || 'That action could not be completed.');
  sound.play('error');
}

async function copyCode(code) {
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    const area = document.createElement('textarea');
    area.value = code;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } catch { /* clipboard unavailable */ }
    area.remove();
  }
  sound.play('click');
  toast('Room code copied — send it to your friends!');
}

// ------------------------------- rendering --------------------------------
function renderAvatarPicker() {
  el.avatarPicker.innerHTML = Array.from({ length: AVATAR_COUNT }, (_, index) => `
    <button class="avatar-option ${index === state.avatar ? 'selected' : ''}" type="button"
      data-avatar="${index}" aria-label="Choose avatar ${index + 1}">
      <span class="avatar">${avatarSVG(index)}</span>
    </button>`).join('');
}

function updateTopbar() {
  const inRoom = Boolean(state.room) && !$('#screen-menu').classList.contains('active');
  el.roomChip.classList.toggle('hidden', !inRoom);
  el.chipCode.textContent = state.room?.code || '------';
  el.connDot.classList.toggle('online', state.socket.connected);
  el.soundIcon.textContent = sound.enabled ? '🔊' : '🔇';
  el.soundLabel.textContent = sound.enabled ? 'SOUND ON' : 'SOUND OFF';
  el.soundBtn.classList.toggle('muted', !sound.enabled);
  el.soundBtn.setAttribute('aria-label', sound.enabled ? 'Turn sound off' : 'Turn sound on');
}

function renderLobby() {
  const room = state.room;
  const players = room.players;
  el.lobbyCode.textContent = room.code;
  el.chipCode.textContent = room.code;
  el.lobbyCount.textContent = `${players.length} / 10`;
  el.startBtn.classList.toggle('hidden', !state.you.isHost);

  const online = players.filter((p) => p.connected).length;
  el.lobbyStatus.textContent = online < 3
    ? `Need ${3 - online} more player${3 - online === 1 ? '' : 's'} to start`
    : state.you.isHost
      ? 'Everyone is here — start when you are ready!'
      : 'Waiting for the host to start the game…';

  el.lobbyPlayers.innerHTML = players.map((p) => {
    const isNew = state.pendingJoin === p.id || !state.seenPlayers.has(p.id);
    state.seenPlayers.add(p.id);
    return `<div class="player-card ${isNew ? 'joining' : ''}" data-player="${esc(p.id)}">
      <span class="avatar">${avatarSVG(p.avatar)}</span>
      <div class="player-info">
        <div class="player-name">${esc(p.name)}${p.id === state.you.id ? ' <small>(you)</small>' : ''}</div>
        <div class="player-meta">${p.connected ? '● ONLINE' : '○ OFFLINE'}${p.isHost ? ' · HOST' : ''}</div>
      </div>
      ${p.isHost ? '<span class="host-badge">HOST</span>' : ''}
    </div>`;
  }).join('');
  state.pendingJoin = null;
}

function gamePlayerHTML(p) {
  const { room, you } = state;
  const status = !p.connected ? 'DISCONNECTED' : !p.alive ? 'ELIMINATED' : 'IN THE GAME';
  return `<div class="list-player ${p.id === you.id ? 'you' : ''} ${!p.alive ? 'dead' : ''}">
    <span class="avatar">${avatarSVG(p.avatar)}</span>
    <div class="player-info">
      <div class="player-name">${esc(p.name)}${p.isHost ? ' ♛' : ''}${p.id === you.id ? ' (you)' : ''}</div>
      <div class="player-meta">${status}</div>
    </div>
    ${room.phase === 'voting' && p.hasVoted ? '<span class="vote-tick" title="Vote submitted">✓</span>' : ''}
  </div>`;
}

function discussionHTML() {
  const { room, you } = state;
  const crew = you.role === 'crew';
  let html = `<h2 class="stage-title">Discuss &amp; deduce</h2>
    <p class="stage-copy">Chat with everyone. Crew members know the secret word — impostors must pretend they do.</p>
    <div class="role-summary ${crew ? 'crew' : 'impostor'}">
      <div class="summary-label">YOUR ROLE · PRIVATE</div>
      <div class="summary-role">${crew ? 'CREW' : 'IMPOSTOR'}</div>
      <div class="summary-word">${crew
        ? `Secret word <strong>${esc(you.word || '—')}</strong>`
        : 'No secret word for you. Listen carefully and blend in.'}</div>
      <button class="btn tiny ghost" type="button" data-action="view-role">VIEW ROLE CARD</button>
    </div>
    <div class="discussion-tip">Drop hints without saying the word directly. Watch who is guessing too well.</div>`;
  html += you.isHost
    ? '<button class="btn primary big wide" type="button" data-action="start-vote">START VOTING <span class="btn-arrow">→</span></button>'
    : '<div class="waiting">Waiting for the host to open voting…</div>';
  return html;
}

function votingHTML() {
  const { room, you } = state;
  const eligible = room.players.filter((p) => p.connected && p.alive);
  const voted = eligible.filter((p) => p.hasVoted).length;
  const percent = eligible.length ? Math.round((voted / eligible.length) * 100) : 0;
  let html = `<h2 class="stage-title">Who is the impostor?</h2>
    <p class="stage-copy">Pick one living player. You cannot vote for yourself, and you only get one vote.</p>`;

  if (!you.alive || !you.connected) {
    html += '<div class="waiting">You are out of this round. Watch the vote unfold.</div>';
  } else if (you.hasVoted) {
    html += '<div class="submitted-note">✓ Your vote is locked in — waiting for the other players…</div>';
  } else {
    const candidates = eligible.filter((p) => p.id !== you.id);
    html += `<div class="vote-grid">${candidates.map((p) => `
      <button class="vote-card ${state.selectedTarget === p.id ? 'selected' : ''}" type="button"
        data-vote-id="${esc(p.id)}" aria-label="Vote for ${esc(p.name)}">
        <span class="vote-mark">✓</span>
        <span class="avatar">${avatarSVG(p.avatar)}</span>
        <strong>${esc(p.name)}</strong>
      </button>`).join('')}</div>
      <button class="btn primary big wide" type="button" data-action="confirm-vote" ${state.selectedTarget ? '' : 'disabled'}>
        CONFIRM VOTE <span class="btn-arrow">→</span>
      </button>`;
  }

  html += `<div class="vote-progress">
    <div class="vote-stats"><span>VOTES IN</span><span>${voted} / ${eligible.length}</span></div>
    <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
  </div>`;
  return html;
}

function endedHTML() {
  const { room, you } = state;
  const crewWin = room.winner === 'crew';
  const won = room.winner === you.role;
  const board = room.players.map((p) => `<div class="final-row">
    <span class="avatar">${avatarSVG(p.avatar)}</span>
    <strong>${esc(p.name)}${p.id === you.id ? ' (you)' : ''}</strong>
    <span class="role-badge ${p.role === 'impostor' ? 'impostor' : 'crew'}">${p.role === 'impostor' ? 'IMPOSTOR' : 'CREW'}</span>
  </div>`).join('');
  return `<h2 class="stage-title">${crewWin ? 'CREW WINS' : 'IMPOSTORS WIN'}</h2>
    <p class="stage-copy">${won ? 'Victory — your side pulled it off!' : 'Defeat this time. Study the reveals and try again.'}</p>
    <div class="final-board">${board}</div>
    ${you.isHost
      ? '<button class="btn primary big wide" type="button" data-action="next-round">PLAY AGAIN <span class="btn-arrow">→</span></button>'
      : '<div class="waiting">Waiting for the host to start another round…</div>'}`;
}

function renderGame() {
  const { room } = state;
  const labels = { discussion: 'DISCUSSION', voting: 'VOTING', ended: 'ROUND OVER' };
  el.phaseBanner.innerHTML = `<strong>${labels[room.phase] || room.phase.toUpperCase()}</strong>
    <span>ROUND ${room.round} · ${room.impostorCount} IMPOSTOR${room.impostorCount > 1 ? 'S' : ''}</span>`;
  el.playerCount.textContent = `${room.players.filter((p) => p.alive && p.connected).length} ALIVE`;
  el.gamePlayers.innerHTML = room.players.map(gamePlayerHTML).join('');

  if (state.selectedTarget) {
    const target = room.players.find((p) => p.id === state.selectedTarget);
    if (!target || !target.alive || !target.connected) state.selectedTarget = null;
  }

  el.stageContent.innerHTML = room.phase === 'voting'
    ? votingHTML()
    : room.phase === 'ended' ? endedHTML() : discussionHTML();
}

function renderChat() {
  if (!state.messages.length) {
    el.chatLog.innerHTML = '<div class="chat-empty">No messages yet.<br />Say hello to the party.</div>';
    return;
  }
  el.chatLog.innerHTML = state.messages.map((m) => `<div class="chat-msg ${m.own ? 'own' : ''}">
    <span class="avatar">${avatarSVG(m.avatar)}</span>
    <div class="chat-body">
      <div class="chat-meta"><b>${esc(m.name)}</b> · ${new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
      <div class="chat-text">${esc(m.text)}</div>
    </div>
  </div>`).join('');
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
}

// ------------------------------- overlays ---------------------------------
function openReveal(animate) {
  if (!state.you?.role) return;
  const crew = state.you.role === 'crew';
  el.flipFront.classList.toggle('is-impostor', !crew);
  el.flipFront.classList.toggle('is-crew', crew);
  el.revealIcon.textContent = crew ? '🛡️' : '🗡️';
  el.revealRole.textContent = crew ? 'CREW' : 'IMPOSTOR';
  el.revealWordBox.hidden = !crew;
  el.revealWord.textContent = crew ? (state.you.word || '—') : '';
  el.revealHint.textContent = crew
    ? 'Give clever hints without saying the word out loud. Find the liar.'
    : 'You do NOT know the secret word. Listen, blend in, and avoid suspicion.';

  state.revealedFlipped = !animate;
  el.flipCard.classList.toggle('flipped', state.revealedFlipped);
  el.flipBtn.classList.toggle('hidden', state.revealedFlipped);
  el.enterGameBtn.classList.toggle('hidden', !state.revealedFlipped);
  el.revealOverlay.hidden = false;
}

function ghostLeave(player) {
  const cards = [...document.querySelectorAll('[data-player], [data-list-player]')];
  const source = cards.find((node) => node.dataset.player === player.id || node.dataset.listPlayer === player.id);
  if (!source) return;
  const rect = source.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'ghost-card player-card';
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  ghost.innerHTML = source.innerHTML;
  el.ghostLayer.appendChild(ghost);
  setTimeout(() => ghost.remove(), 750);
}

function showResult(data) {
  if (data.tie) {
    el.resultCard.className = 'result-card glass tie';
    el.resultTag.textContent = 'VOTE RESULT';
    el.resultTitle.textContent = 'NO ELIMINATION';
    el.resultAvatar.innerHTML = '';
    el.resultText.textContent = 'The votes were tied — nobody leaves this round.';
    el.resultDetails.innerHTML = Object.entries(data.counts || {}).map(([id, count]) => {
      const p = state.room?.players.find((entry) => entry.id === id);
      return `<span>${esc(p?.name || 'Player')}: ${count}</span>`;
    }).join('');
  } else {
    const impostor = data.role === 'impostor';
    el.resultCard.className = 'result-card glass elimination';
    el.resultTag.textContent = 'ELIMINATED';
    el.resultTitle.textContent = impostor ? 'THE IMPOSTOR IS EXPOSED' : 'AN INNOCENT WAS VOTED OUT';
    el.resultAvatar.innerHTML = `<span class="avatar">${avatarSVG(data.avatar)}</span>`;
    el.resultText.textContent = `${data.name} received ${data.votes} vote${data.votes === 1 ? '' : 's'} and was ${impostor ? 'an impostor' : 'a crew member'}.`;
    el.resultDetails.innerHTML = `<span>${esc(data.name)}</span>
      <span class="role-badge ${impostor ? 'impostor' : 'crew'}">${impostor ? 'IMPOSTOR' : 'CREW'}</span>`;
  }
  el.resultOverlay.hidden = false;
}

function showVictory(winner) {
  const won = state.you?.role === winner;
  el.victoryCard.className = `victory-card ${won ? 'win' : 'lose'}`;
  el.victoryIcon.textContent = won ? '★' : '☠';
  el.victoryEyebrow.textContent = won ? 'ROUND COMPLETE · VICTORY' : 'ROUND COMPLETE · DEFEAT';
  el.victoryTitle.textContent = winner === 'crew' ? 'CREW WINS' : 'IMPOSTORS WIN';
  el.victoryText.textContent = won
    ? 'Your side survives another party. Well played.'
    : 'Your side lost this round. Study the reveals, then go again.';
  el.victoryRoles.innerHTML = (state.room?.players || []).map((p) => `<div class="final-row">
    <span class="avatar">${avatarSVG(p.avatar)}</span>
    <strong>${esc(p.name)}${p.id === state.you?.id ? ' (you)' : ''}</strong>
    <span class="role-badge ${p.role === 'impostor' ? 'impostor' : 'crew'}">${p.role === 'impostor' ? 'IMPOSTOR' : 'CREW'}</span>
  </div>`).join('');
  el.playAgainBtn.classList.toggle('hidden', !state.you?.isHost);
  el.victoryOverlay.hidden = false;
}

// --------------------------- socket event handling ------------------------
function handleSync(payload) {
  const wasLobby = state.room?.phase === 'lobby';
  state.room = payload.room;
  state.you = payload.you;
  saveSession();

  if (state.room.phase === 'lobby') {
    el.revealOverlay.hidden = true;
    el.resultOverlay.hidden = true;
    el.victoryOverlay.hidden = true;
    showScreen('lobby');
    renderLobby();
  } else {
    if (wasLobby) {
      state.messages = [];
      renderChat();
    }
    el.victoryOverlay.hidden = state.room.phase !== 'ended' ? true : el.victoryOverlay.hidden;
    showScreen('game');
    renderGame();

    if (state.room.phase === 'discussion' && state.room.round !== state.lastRevealedRound && state.you.role) {
      state.lastRevealedRound = state.room.round;
      openReveal(true);
    }
  }
  updateTopbar();
}

function handleEvent(event) {
  switch (event.type) {
    case 'player-joined':
      sound.play('join');
      state.pendingJoin = event.id;
      toast(`${event.name} joined the party`);
      break;
    case 'player-left':
      sound.play('leave');
      ghostLeave(event);
      toast(`${event.name} left the room`);
      break;
    case 'player-rejoined':
      sound.play('join');
      state.pendingJoin = event.id;
      toast(`${event.name} reconnected`);
      break;
    case 'round-started':
      sound.play('start');
      toast(`Round ${event.round} started — roles are private`);
      break;
    case 'vote-started':
      sound.play('click');
      toast('Voting is open — choose one player');
      break;
    case 'vote-cast':
      if (event.voterId !== state.you?.id) {
        sound.play('vote');
        toast(`${event.voterName} submitted a vote`);
      }
      break;
    case 'vote-result':
      sound.play('click');
      showResult({ tie: true, counts: event.counts });
      break;
    case 'eliminated':
      sound.play('elimination');
      showResult(event);
      break;
    case 'game-over': {
      const won = state.you?.role === event.winner;
      sound.play(won ? 'victory' : 'defeat');
      setTimeout(() => {
        el.resultOverlay.hidden = true;
        showVictory(event.winner);
      }, 1100);
      break;
    }
    default:
      break;
  }
}

function handleChat(message) {
  const own = message.id === state.you?.id;
  state.messages.push({ ...message, own });
  if (state.messages.length > 150) state.messages.shift();
  renderChat();
  if (!own) sound.play('chat');
}

function resumeSession() {
  const saved = readJSON(SESSION_KEY);
  const session = state.room && state.you
    ? { code: state.room.code, id: state.you.id, token: state.you.token }
    : saved;
  if (!session?.code || !session?.id || !session?.token) return;
  ask('room:resume', session).then((result) => {
    if (result.ok) {
      toast('Session restored — welcome back!');
      return;
    }
    clearSession();
    state.room = null;
    state.you = null;
    state.messages = [];
    state.seenPlayers.clear();
    el.revealOverlay.hidden = true;
    el.resultOverlay.hidden = true;
    el.victoryOverlay.hidden = true;
    showScreen('menu');
    renderChat();
    updateTopbar();
    if (!/no longer active|not found/i.test(result.error || '')) toast(result.error);
  });
}

// --------------------------------- wiring ---------------------------------
function bindSocket() {
  state.socket.on('connect', () => {
    updateTopbar();
    resumeSession();
  });
  state.socket.on('disconnect', () => {
    updateTopbar();
    toast('Connection lost — reconnecting…');
  });
  state.socket.on('connect_error', () => {
    updateTopbar();
    toast('Cannot reach the server. Trying again…');
  });
  state.socket.on('sync', handleSync);
  state.socket.on('event', handleEvent);
  state.socket.on('chat', handleChat);
  state.socket.on('session-taken', (data) => {
    clearSession();
    state.room = null;
    state.you = null;
    state.messages = [];
    state.seenPlayers.clear();
    el.revealOverlay.hidden = true;
    el.resultOverlay.hidden = true;
    el.victoryOverlay.hidden = true;
    showScreen('menu');
    renderChat();
    updateTopbar();
    toast(data?.message || 'This session was opened on another device.');
  });
}

async function leaveRoom() {
  await runAction(async () => {
    sound.play('click');
    const result = await ask('room:leave');
    if (!result.ok) fail(result);
  });
  clearSession();
  state.room = null;
  state.you = null;
  state.messages = [];
  state.seenPlayers.clear();
  state.selectedTarget = null;
  state.lastRevealedRound = -1;
  el.revealOverlay.hidden = true;
  el.resultOverlay.hidden = true;
  el.victoryOverlay.hidden = true;
  el.playersPanel.classList.remove('open');
  el.chatPanel.classList.remove('open');
  renderChat();
  showScreen('menu');
  updateTopbar();
}

function bindUI() {
  el.avatarPicker.addEventListener('click', (event) => {
    const button = event.target.closest('[data-avatar]');
    if (!button) return;
    state.avatar = Number(button.dataset.avatar);
    savePrefs();
    renderAvatarPicker();
    sound.play('click');
  });

  el.createBtn.addEventListener('click', () => runAction(async () => {
    sound.play('click');
    const name = el.nameInput.value.trim();
    if (!name) {
      toast('Enter your name first.');
      el.nameInput.focus();
      return;
    }
    state.name = name;
    savePrefs();
    const result = await ask('room:create', { name, avatar: state.avatar });
    if (!result.ok) return fail(result);
    state.seenPlayers.clear();
    state.messages = [];
    renderChat();
    toast('Room created — share the code with friends!');
  }));

  el.joinBtn.addEventListener('click', () => runAction(async () => {
    sound.play('click');
    const name = el.nameInput.value.trim();
    const code = el.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    el.codeInput.value = code;
    if (!name) {
      toast('Enter your name first.');
      el.nameInput.focus();
      return;
    }
    if (code.length !== 6) {
      toast('Enter the 6-character room code.');
      el.codeInput.focus();
      return;
    }
    state.name = name;
    savePrefs();
    const result = await ask('room:join', { name, avatar: state.avatar, code });
    if (!result.ok) return fail(result);
    state.seenPlayers.clear();
    state.messages = [];
    renderChat();
    toast(`Joined room ${result.code}`);
  }));

  el.codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') el.joinBtn.click();
  });

  el.startBtn.addEventListener('click', () => runAction(async () => {
    sound.play('click');
    const result = await ask('room:start');
    if (!result.ok) fail(result);
  }));

  el.leaveLobbyBtn.addEventListener('click', leaveRoom);
  el.copyCodeBtn.addEventListener('click', () => copyCode(state.room?.code));
  el.copyChip.addEventListener('click', () => copyCode(state.room?.code));

  el.soundBtn.addEventListener('click', () => {
    const enabled = sound.toggle();
    updateTopbar();
    if (enabled) sound.play('click');
  });

  el.flipBtn.addEventListener('click', () => {
    sound.play(state.you?.role === 'impostor' ? 'impostor' : 'reveal');
    state.revealedFlipped = true;
    el.flipCard.classList.add('flipped');
    el.flipBtn.classList.add('hidden');
    el.enterGameBtn.classList.remove('hidden');
  });

  el.enterGameBtn.addEventListener('click', () => {
    sound.play('click');
    el.revealOverlay.hidden = true;
  });

  el.resultClose.addEventListener('click', () => {
    sound.play('click');
    el.resultOverlay.hidden = true;
  });

  el.playAgainBtn.addEventListener('click', () => runAction(async () => {
    sound.play('click');
    el.victoryOverlay.hidden = true;
    const result = await ask('game:next-round');
    if (!result.ok) fail(result);
  }));

  el.victoryCloseBtn.addEventListener('click', () => {
    sound.play('click');
    el.victoryOverlay.hidden = true;
  });

  el.stageContent.addEventListener('click', (event) => {
    el.playersPanel.classList.remove('open');
    el.chatPanel.classList.remove('open');
    const candidate = event.target.closest('[data-vote-id]');
    if (candidate) {
      sound.play('click');
      state.selectedTarget = candidate.dataset.voteId;
      renderGame();
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    sound.play('click');

    if (action === 'view-role') {
      openReveal(false);
    } else if (action === 'start-vote') {
      runAction(async () => {
        const result = await ask('vote:start');
        if (!result.ok) fail(result);
      });
    } else if (action === 'confirm-vote') {
      if (!state.selectedTarget) {
        toast('Select a player first.');
        return;
      }
      runAction(async () => {
        const targetId = state.selectedTarget;
        const result = await ask('vote:cast', { targetId });
        if (!result.ok) return fail(result);
        state.selectedTarget = null;
        sound.play('vote');
      });
    } else if (action === 'next-round') {
      runAction(async () => {
        const result = await ask('game:next-round');
        if (!result.ok) fail(result);
      });
    }
  });

  el.chatForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = el.chatInput.value.trim();
    if (!text) return;
    runAction(async () => {
      const result = await ask('chat:send', { text });
      if (!result.ok) return fail(result);
      el.chatInput.value = '';
      sound.play('click');
    });
  });

  el.playersToggle.addEventListener('click', () => {
    sound.play('click');
    el.chatPanel.classList.remove('open');
    el.playersPanel.classList.toggle('open');
  });
  el.chatToggle.addEventListener('click', () => {
    sound.play('click');
    el.playersPanel.classList.remove('open');
    el.chatPanel.classList.toggle('open');
  });
  el.roleButton.addEventListener('click', () => {
    sound.play('click');
    if (state.you?.role) openReveal(false);
    else toast('Your role is revealed when the round starts.');
  });
}

function init() {
  el.nameInput.value = state.name;
  el.avatar = Math.min(Math.max(state.avatar, 0), AVATAR_COUNT - 1);
  renderAvatarPicker();
  renderChat();
  updateTopbar();
  bindUI();
  bindSocket();

  for (const eventName of ['pointerdown', 'keydown']) {
    document.addEventListener(eventName, () => sound.unlock(), { once: true, passive: true });
  }
  if (state.socket.connected) resumeSession();
}

init();
