import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  assignRoles,
  cleanChat,
  cleanName,
  evaluateWin,
  generateRoomCode,
  impostorCountFor,
  isValidCode,
  MAX_AVATARS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  normalizeCode,
  randomWord,
  tallyVotes
} from './gameLogic.js';

/**
 * Server-authoritative game state. The browser never decides roles, votes,
 * eliminations or winners — it only renders snapshots sent by this class.
 */
export class GameServer {
  constructor() {
    this.rooms = new Map();
    this.sockets = new Map();
    this.io = null;
  }

  attach(io) {
    this.io = io;
    const handlers = {
      'room:create': (socket, payload) => this.createRoom(socket, payload),
      'room:join': (socket, payload) => this.joinRoom(socket, payload),
      'room:resume': (socket, payload) => this.resumeRoom(socket, payload),
      'room:leave': (socket) => this.leaveRoom(socket),
      'room:start': (socket) => this.startGame(socket),
      'vote:start': (socket) => this.startVote(socket),
      'vote:cast': (socket, payload) => this.castVote(socket, payload),
      'chat:send': (socket, payload) => this.sendChat(socket, payload),
      'game:next-round': (socket) => this.nextRound(socket)
    };

    io.on('connection', (socket) => {
      for (const [event, handler] of Object.entries(handlers)) {
        socket.on(event, (payload, ack) => {
          const reply = (result) => {
            if (typeof ack === 'function') ack(result);
          };
          try {
            reply({ ok: true, ...handler(socket, payload ?? {}) });
          } catch (error) {
            reply({ ok: false, error: error.message || 'Action could not be completed.' });
          }
        });
      }
      socket.on('disconnect', () => this.onSocketExit(socket, { remove: false }));
    });
  }

  // ---------- helpers -----------------------------------------------------

  requireSeat(socket) {
    const seat = this.sockets.get(socket.id);
    if (!seat) throw new Error('You are not in a room.');
    const room = this.rooms.get(seat.roomCode);
    if (!room) throw new Error('This room no longer exists.');
    const player = room.players.get(seat.playerId);
    if (!player) throw new Error('Your seat no longer exists.');
    return { room, player };
  }

  chooseAvatar(room, requested) {
    const used = new Set([...room.players.values()].map((p) => p.avatar));
    const value = Number(requested);
    if (Number.isInteger(value) && value >= 0 && value < MAX_AVATARS && !used.has(value)) {
      return value;
    }
    for (let i = 0; i < MAX_AVATARS; i += 1) {
      if (!used.has(i)) return i;
    }
    return randomInt(MAX_AVATARS);
  }

  publicState(room) {
    return {
      code: room.code,
      phase: room.phase,
      round: room.round,
      hostId: room.hostId,
      impostorCount: room.impostorCount,
      winner: room.winner,
      lastResult: room.lastResult,
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        connected: p.connected,
        alive: p.alive,
        hasVoted: Boolean(p.vote),
        isHost: p.id === room.hostId,
        // Roles are only public after the game has finished.
        ...(room.phase === 'ended' ? { role: p.role } : {})
      }))
    };
  }

  privateState(room, player) {
    return {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      token: player.token,
      isHost: player.id === room.hostId,
      alive: player.alive,
      connected: player.connected,
      role: room.phase === 'lobby' ? null : player.role,
      word: room.phase === 'lobby' || player.role !== 'crew' ? null : room.word
    };
  }

  sendSync(room) {
    if (!this.io) return;
    const publicRoom = this.publicState(room);
    for (const player of room.players.values()) {
      if (!player.connected || !player.socketId) continue;
      this.io.to(player.socketId).emit('sync', {
        room: publicRoom,
        you: this.privateState(room, player)
      });
    }
  }

  broadcastEvent(room, data) {
    if (this.io) this.io.to(room.code).emit('event', data);
  }

  reassignHost(room) {
    const connected = [...room.players.values()]
      .filter((p) => p.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    room.hostId = connected[0]?.id ?? [...room.players.keys()][0] ?? null;
  }

  pruneDisconnected(room) {
    for (const [id, player] of [...room.players]) {
      if (!player.connected) room.players.delete(id);
    }
    if (!room.players.has(room.hostId)) this.reassignHost(room);
  }

  clearVotes(room) {
    for (const player of room.players.values()) player.vote = null;
  }

  checkWin(room) {
    if (room.phase !== 'discussion' && room.phase !== 'voting') return;
    const winner = evaluateWin([...room.players.values()].filter((p) => p.connected));
    if (!winner) return;
    room.phase = 'ended';
    room.winner = winner;
    this.broadcastEvent(room, { type: 'game-over', winner });
  }

  maybeResolveVote(room) {
    if (room.phase !== 'voting') return;
    const eligible = [...room.players.values()].filter((p) => p.connected && p.alive);
    if (!eligible.length || !eligible.every((p) => p.vote)) return;

    const votes = new Map(eligible.map((p) => [p.id, p.vote]));
    const result = tallyVotes(votes, eligible.map((p) => p.id));
    this.clearVotes(room);

    if (result.tie || !result.eliminatedId) {
      room.lastResult = { tie: true, eliminatedId: null, role: null, counts: result.counts, round: room.round };
      room.phase = 'discussion';
      this.broadcastEvent(room, { type: 'vote-result', tie: true, counts: result.counts });
      this.sendSync(room);
      return;
    }

    const eliminated = room.players.get(result.eliminatedId);
    eliminated.alive = false;
    room.lastResult = {
      tie: false,
      eliminatedId: eliminated.id,
      name: eliminated.name,
      avatar: eliminated.avatar,
      role: eliminated.role,
      votes: result.counts[eliminated.id],
      counts: result.counts,
      round: room.round
    };
    this.broadcastEvent(room, {
      type: 'eliminated',
      playerId: eliminated.id,
      name: eliminated.name,
      avatar: eliminated.avatar,
      role: eliminated.role,
      word: room.word,
      votes: result.counts[eliminated.id]
    });

    this.checkWin(room);
    this.sendSync(room);
  }

  beginRound(room, round) {
    const ids = [...room.players.keys()];
    room.impostorCount = impostorCountFor(ids.length);
    room.word = randomWord();
    const { roles } = assignRoles(ids, { impostors: room.impostorCount, word: room.word });
    for (const player of room.players.values()) {
      player.role = roles[player.id];
      player.alive = true;
      player.vote = null;
    }
    room.round = round;
    room.phase = 'discussion';
    room.winner = null;
    room.lastResult = null;
    this.broadcastEvent(room, {
      type: 'round-started',
      round: room.round,
      impostorCount: room.impostorCount
    });
    this.sendSync(room);
  }

  /** Detach a socket from its current room. Used by leave, disconnect and resume. */
  onSocketExit(socket, { remove = false } = {}) {
    const seat = this.sockets.get(socket.id);
    if (!seat) return;
    this.sockets.delete(socket.id);
    socket.leave(seat.roomCode);

    const room = this.rooms.get(seat.roomCode);
    if (!room) return;
    const player = room.players.get(seat.playerId);
    if (!player) return;

    if (remove) room.players.delete(player.id);
    else {
      player.connected = false;
      player.socketId = null;
    }

    if (room.hostId === player.id || !room.players.has(room.hostId)) this.reassignHost(room);
    if (room.phase === 'voting') {
      player.vote = null;
      this.maybeResolveVote(room);
    }
    this.checkWin(room);
    this.broadcastEvent(room, {
      type: 'player-left',
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      reconnectable: !remove
    });
    this.sendSync(room);

    // Keep disconnected seats in memory so a player can reclaim them after a
    // network drop. A room is only destroyed when someone leaves on purpose.
    if (remove && ![...room.players.values()].some((p) => p.connected)) {
      this.rooms.delete(room.code);
    }
  }

  // ---------- client actions ---------------------------------------------

  createRoom(socket, payload) {
    this.onSocketExit(socket, { remove: true });
    // Bound memory on long-running hosts without any gameplay timers: when
    // there are many rooms, recycle the oldest ones with nobody connected.
    if (this.rooms.size >= 100) {
      const stale = [...this.rooms.values()]
        .filter((room) => ![...room.players.values()].some((p) => p.connected))
        .sort((a, b) => a.createdAt - b.createdAt);
      for (const room of stale.slice(0, this.rooms.size - 80)) this.rooms.delete(room.code);
    }
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const room = {
      code,
      hostId: null,
      phase: 'lobby',
      round: 0,
      players: new Map(),
      word: null,
      impostorCount: 1,
      winner: null,
      lastResult: null,
      createdAt: Date.now()
    };
    const player = {
      id: randomUUID(),
      token: randomBytes(24).toString('hex'),
      name: cleanName(payload.name),
      avatar: this.chooseAvatar(room, payload.avatar),
      socketId: socket.id,
      connected: true,
      joinedAt: Date.now(),
      alive: true,
      role: null,
      vote: null,
      lastChatAt: 0
    };
    room.players.set(player.id, player);
    room.hostId = player.id;
    this.rooms.set(code, room);
    this.sockets.set(socket.id, { roomCode: code, playerId: player.id });
    socket.join(code);
    this.sendSync(room);
    return { code };
  }

  joinRoom(socket, payload) {
    const code = normalizeCode(payload.code);
    if (!isValidCode(code)) throw new Error('Enter a valid 6-character room code.');
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room not found. Check the code and try again.');
    if (room.phase !== 'lobby') throw new Error('A game is already in progress in that room.');
    if (room.players.size >= MAX_PLAYERS) throw new Error(`This room is full (${MAX_PLAYERS} players maximum).`);

    this.onSocketExit(socket, { remove: true });
    const player = {
      id: randomUUID(),
      token: randomBytes(24).toString('hex'),
      name: cleanName(payload.name),
      avatar: this.chooseAvatar(room, payload.avatar),
      socketId: socket.id,
      connected: true,
      joinedAt: Date.now(),
      alive: true,
      role: null,
      vote: null,
      lastChatAt: 0
    };
    room.players.set(player.id, player);
    this.sockets.set(socket.id, { roomCode: code, playerId: player.id });
    socket.join(code);
    this.broadcastEvent(room, {
      type: 'player-joined',
      id: player.id,
      name: player.name,
      avatar: player.avatar
    });
    this.sendSync(room);
    return { code };
  }

  resumeRoom(socket, payload) {
    const code = normalizeCode(payload.code);
    const room = this.rooms.get(code);
    if (!room) throw new Error('That room is no longer active.');
    const player = room.players.get(String(payload.id ?? ''));
    if (!player) throw new Error('Your seat is no longer in this room.');
    if (player.token !== String(payload.token ?? '')) throw new Error('Session could not be verified.');

    this.onSocketExit(socket, { remove: true });

    if (player.socketId && player.socketId !== socket.id) {
      const oldSocket = this.io.sockets.sockets.get(player.socketId);
      if (oldSocket) {
        this.sockets.delete(oldSocket.id);
        oldSocket.leave(code);
        oldSocket.emit('session-taken', { message: 'Your session was resumed on another device.' });
      }
    }

    player.socketId = socket.id;
    player.connected = true;
    this.sockets.set(socket.id, { roomCode: code, playerId: player.id });
    socket.join(code);
    if (room.phase === 'voting') this.maybeResolveVote(room);
    this.broadcastEvent(room, {
      type: 'player-rejoined',
      id: player.id,
      name: player.name,
      avatar: player.avatar
    });
    this.sendSync(room);
    return { code };
  }

  leaveRoom(socket) {
    this.onSocketExit(socket, { remove: true });
    return {};
  }

  startGame(socket) {
    const { room, player } = this.requireSeat(socket);
    if (player.id !== room.hostId) throw new Error('Only the host can start the game.');
    if (room.phase !== 'lobby') throw new Error('A round is already in progress.');
    this.pruneDisconnected(room);
    if (room.players.size < MIN_PLAYERS) {
      throw new Error(`You need at least ${MIN_PLAYERS} connected players to start.`);
    }
    this.beginRound(room, room.round + 1);
    return {};
  }

  startVote(socket) {
    const { room, player } = this.requireSeat(socket);
    if (room.phase !== 'discussion') throw new Error('Voting cannot start right now.');
    if (player.id !== room.hostId) throw new Error('Only the host can start voting.');
    this.clearVotes(room);
    room.lastResult = null;
    room.phase = 'voting';
    this.broadcastEvent(room, { type: 'vote-started' });
    this.sendSync(room);
    return {};
  }

  castVote(socket, payload) {
    const { room, player } = this.requireSeat(socket);
    if (room.phase !== 'voting') throw new Error('Voting is not open.');
    if (!player.alive || !player.connected) throw new Error('You cannot vote in this round.');
    if (player.vote) throw new Error('You have already voted.');
    const targetId = String(payload.targetId ?? '');
    const target = room.players.get(targetId);
    if (!target || !target.alive) throw new Error('That player cannot be voted for.');
    if (targetId === player.id) throw new Error('You cannot vote for yourself.');

    player.vote = targetId;
    this.broadcastEvent(room, {
      type: 'vote-cast',
      voterId: player.id,
      voterName: player.name,
      avatar: player.avatar
    });
    this.sendSync(room);
    this.maybeResolveVote(room);
    return {};
  }

  sendChat(socket, payload) {
    const { room, player } = this.requireSeat(socket);
    const text = cleanChat(payload.text);
    if (!text) throw new Error('Write a message first.');
    const now = Date.now();
    if (now - player.lastChatAt < 350) throw new Error('Slow down a little before sending another message.');
    player.lastChatAt = now;
    this.io.to(room.code).emit('chat', {
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      text,
      at: now
    });
    return {};
  }

  nextRound(socket) {
    const { room, player } = this.requireSeat(socket);
    if (room.phase !== 'ended') throw new Error('The current round has not ended.');
    if (player.id !== room.hostId) throw new Error('Only the host can start another round.');
    this.pruneDisconnected(room);
    if (room.players.size < MIN_PLAYERS) {
      throw new Error(`You need at least ${MIN_PLAYERS} connected players for another round.`);
    }
    this.beginRound(room, room.round + 1);
    return {};
  }
}
