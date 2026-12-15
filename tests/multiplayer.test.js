import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { startServer } from '../server/index.js';

let serverContext;
let baseUrl;

before(async () => {
  serverContext = await startServer(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${serverContext.port}`;
});

after(async () => {
  if (serverContext) {
    await new Promise((resolve) => serverContext.io.close(resolve));
    await new Promise((resolve) => serverContext.httpServer.close(resolve));
  }
});

function waitFor(predicate, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      let value;
      try { value = predicate(); } catch (error) { clearInterval(timer); reject(error); return; }
      if (value) { clearInterval(timer); resolve(value); return; }
      if (Date.now() - started > timeout) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for server state'));
      }
    };
    const timer = setInterval(check, 10);
    check();
  });
}

async function connect() {
  const socket = io(baseUrl, { transports: ['websocket'], reconnection: false, forceNew: true });
  const client = { socket, sync: null, events: [], chats: [] };
  socket.on('sync', (payload) => { client.sync = payload; });
  socket.on('event', (event) => { client.events.push(event); });
  socket.on('chat', (message) => { client.chats.push(message); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Client connection timed out')), 5000);
    socket.once('connect', () => { clearTimeout(timer); resolve(); });
    socket.once('connect_error', (error) => { clearTimeout(timer); reject(error); });
  });
  return client;
}

function ask(client, event, payload = {}) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'ack timeout' }), 5000);
    client.socket.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response || { ok: false, error: 'no response' });
    });
  });
}

function hasEvent(client, type) {
  return client.events.find((event) => event.type === type);
}

async function makeRoom(t, count) {
  const clients = [];
  for (let i = 0; i < count; i += 1) {
    const client = await connect();
    clients.push(client);
    t.after(() => client.socket.close());
  }
  const created = await ask(clients[0], 'room:create', { name: 'Host', avatar: 0 });
  assert.equal(created.ok, true, created.error);
  assert.match(created.code, /^[A-Z2-9]{6}$/);
  for (let i = 1; i < count; i += 1) {
    const joined = await ask(clients[i], 'room:join', {
      code: created.code, name: `Guest${i}`, avatar: i
    });
    assert.equal(joined.ok, true, joined.error);
  }
  await waitFor(() => clients.every((client) => client.sync?.room.players.length === count));
  return { clients, code: created.code };
}

async function startRound(clients) {
  const result = await ask(clients[0], 'room:start');
  assert.equal(result.ok, true, result.error);
  await waitFor(() => clients.every((client) => client.sync?.room.phase === 'discussion'));
}

async function startVote(clients) {
  const result = await ask(clients[0], 'vote:start');
  assert.equal(result.ok, true, result.error);
  await waitFor(() => clients.every((client) => client.sync?.room.phase === 'voting'));
}

test('room creation, joining, unique avatars, host badge and role privacy', async (t) => {
  const { clients } = await makeRoom(t, 3);
  for (const client of clients) {
    assert.equal(client.sync.you.role, null);
    assert.equal(client.sync.you.word, null);
    assert.equal(client.sync.room.hostId, clients[0].sync.you.id);
    assert.equal(client.sync.room.players.find((p) => p.isHost).id, clients[0].sync.you.id);
  }
  const avatars = clients[0].sync.room.players.map((p) => p.avatar);
  assert.equal(new Set(avatars).size, 3);

  const denied = await ask(clients[1], 'room:start');
  assert.equal(denied.ok, false);
  assert.match(denied.error, /only the host/i);

  const tooFew = await ask(clients[0], 'room:start');
  assert.equal(tooFew.ok, true); // 3 connected players is the minimum.
  await waitFor(() => clients.every((c) => c.sync?.room.phase === 'discussion'));

  const late = await connect();
  t.after(() => late.socket.close());
  const lateJoin = await ask(late, 'room:join', { code: clients[0].sync.room.code, name: 'Late' });
  assert.equal(lateJoin.ok, false);
  assert.match(lateJoin.error, /in progress/i);

  // Public snapshots never contain another player's role or the secret word.
  for (const client of clients) {
    assert.equal(client.sync.you.word === null, client.sync.you.role === 'impostor');
    for (const player of client.sync.room.players) {
      assert.equal('role' in player, false);
      assert.equal('word' in player, false);
    }
  }
});

test('one impostor for 3 players, two for 7, private words', async (t) => {
  const small = await makeRoom(t, 3);
  await startRound(small.clients);
  for (const client of small.clients) {
    assert.equal(client.sync.you.alive, true);
    assert.equal(client.sync.you.connected, true);
  }
  const impostors = small.clients.filter((c) => c.sync.you.role === 'impostor');
  const crew = small.clients.filter((c) => c.sync.you.role === 'crew');
  assert.equal(impostors.length, 1);
  assert.equal(crew.length, 2);
  assert.equal(impostors[0].sync.you.word, null);
  assert.equal(new Set(crew.map((c) => c.sync.you.word)).size, 1);
  assert.ok(crew[0].sync.you.word);

  const big = await makeRoom(t, 7);
  await startRound(big.clients);
  assert.equal(big.clients.filter((c) => c.sync.you.role === 'impostor').length, 2);
  assert.equal(big.clients[0].sync.room.impostorCount, 2);
});

test('voting: self-vote and duplicate rejected, tie, elimination and next round', async (t) => {
  const { clients } = await makeRoom(t, 3);
  await startRound(clients);
  const impostor = clients.find((c) => c.sync.you.role === 'impostor');
  const crew = clients.filter((c) => c !== impostor);
  const impId = impostor.sync.you.id;

  const nonHostVote = await ask(clients[1], 'vote:start');
  assert.equal(nonHostVote.ok, false);
  await startVote(clients);

  const selfVote = await ask(clients[0], 'vote:cast', { targetId: clients[0].sync.you.id });
  assert.equal(selfVote.ok, false);
  const unknownVote = await ask(clients[0], 'vote:cast', { targetId: 'nobody' });
  assert.equal(unknownVote.ok, false);
  const valid = await ask(clients[0], 'vote:cast', { targetId: clients[1].sync.you.id });
  assert.equal(valid.ok, true);
  const duplicate = await ask(clients[0], 'vote:cast', { targetId: clients[2].sync.you.id });
  assert.equal(duplicate.ok, false);
  await waitFor(() => clients[0].sync.room.players.find((p) => p.id === clients[0].sync.you.id).hasVoted);

  // Complete a 1-1-1 tie.
  await ask(clients[1], 'vote:cast', { targetId: clients[2].sync.you.id });
  await ask(clients[2], 'vote:cast', { targetId: clients[0].sync.you.id });
  await waitFor(() => clients.every((c) => hasEvent(c, 'vote-result')));
  assert.equal(hasEvent(clients[0], 'vote-result').tie, true);
  assert.equal(clients[0].sync.room.players.filter((p) => !p.alive).length, 0);
  assert.equal(clients[0].sync.room.phase, 'discussion');

  // Crew votes out the impostor -> crew wins.
  await startVote(clients);
  for (const client of clients) {
    const targetId = client === impostor ? crew[0].sync.you.id : impId;
    const result = await ask(client, 'vote:cast', { targetId });
    assert.equal(result.ok, true, result.error);
  }
  await waitFor(() => clients.every((c) => hasEvent(c, 'game-over')));
  const elimination = hasEvent(clients[0], 'eliminated');
  assert.equal(elimination.playerId, impId);
  assert.equal(elimination.role, 'impostor');
  assert.equal(hasEvent(clients[0], 'game-over').winner, 'crew');
  assert.equal(clients[0].sync.room.phase, 'ended');
  assert.equal(clients[0].sync.room.winner, 'crew');
  assert.equal(clients[0].sync.room.players.find((p) => p.id === impId).role, 'impostor');

  const lateVote = await ask(clients[1], 'vote:cast', { targetId: clients[0].sync.you.id });
  assert.equal(lateVote.ok, false);
  const deniedAgain = await ask(clients[1], 'game:next-round');
  assert.equal(deniedAgain.ok, false);
  const again = await ask(clients[0], 'game:next-round');
  assert.equal(again.ok, true, again.error);
  await waitFor(() => clients.every((c) => c.sync?.room.phase === 'discussion' && c.sync.room.round === 2));
  assert.equal(clients[0].sync.room.players.filter((p) => !p.alive).length, 0);
  assert.equal(clients.filter((c) => c.sync.you.role === 'impostor').length, 1);
});

test('impostors win when living impostors reach living crew', async (t) => {
  const { clients } = await makeRoom(t, 3);
  await startRound(clients);
  const impostor = clients.find((c) => c.sync.you.role === 'impostor');
  const crew = clients.filter((c) => c !== impostor);
  const target = crew[0];
  await startVote(clients);

  for (const client of clients) {
    const targetId = client === target ? impostor.sync.you.id : target.sync.you.id;
    const result = await ask(client, 'vote:cast', { targetId });
    assert.equal(result.ok, true, result.error);
  }
  await waitFor(() => clients.every((c) => hasEvent(c, 'game-over')));
  assert.equal(hasEvent(clients[0], 'game-over').winner, 'impostor');
  assert.equal(clients[0].sync.room.winner, 'impostor');
  assert.equal(hasEvent(clients[0], 'eliminated').role, 'crew');
});

test('chat broadcast, host handover on disconnect, and session resume', async (t) => {
  const { clients } = await makeRoom(t, 3);
  const hostId = clients[0].sync.you.id;
  const hostSession = {
    code: clients[0].sync.room.code,
    id: hostId,
    token: clients[0].sync.you.token
  };

  const sent = await ask(clients[1], 'chat:send', { text: 'Hello party!' });
  assert.equal(sent.ok, true, sent.error);
  await waitFor(() => clients.every((c) => c.chats.length === 1));
  assert.equal(clients[0].chats[0].text, 'Hello party!');
  assert.equal(clients[0].chats[0].name, 'Guest1');

  clients[0].socket.close();
  await waitFor(() => clients[1].sync?.room.hostId === clients[1].sync.you.id);
  assert.equal(clients[1].sync.room.players.find((p) => p.id === hostId).connected, false);
  assert.ok(hasEvent(clients[1], 'player-left').reconnectable);

  const resumed = await connect();
  t.after(() => resumed.socket.close());
  const resumeResult = await ask(resumed, 'room:resume', hostSession);
  assert.equal(resumeResult.ok, true, resumeResult.error);
  assert.equal(resumed.sync.you.id, hostId);
  await waitFor(() => clients[1].sync.room.players.find((p) => p.id === hostId).connected === true);

  const left = await ask(clients[2], 'room:leave');
  assert.equal(left.ok, true);
  await waitFor(() => clients[1].sync.room.players.length === 2);
  assert.equal(clients[1].sync.room.players.some((p) => !p.connected), false);
});
