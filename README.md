# IMPOSTOR PARTY

A complete, real-time online social deduction game for **3–10 players**. Built with vanilla HTML/CSS/JavaScript on the frontend and **Node.js + Express + Socket.IO** on the backend. There are no simulated players and no placeholder buttons — everyone connects to the same server.

## Run it locally

```bash
cd impostor-party
npm install
npm start
```

Open <http://localhost:3000>. To play with friends on other devices, either run the server on a machine reachable from your network (`HOST=0.0.0.0`, the default) and visit `http://<your-ip>:3000`, or deploy it to a public HTTPS host (recommended).

Environment variables:
- `PORT` — listening port (default `3000`; hosting platforms set this automatically)
- `HOST` — bind address (default `0.0.0.0`)

## Play over the internet

1. Deploy the folder to any Node host that supports WebSockets. Included configs:
   - **Render**: `render.yaml` blueprint (includes `/health` check)
   - **Docker**: `docker build -t impostor-party . && docker run -p 3000:3000 impostor-party`
   - **Railway / Fly.io / any VPS**: `npm install` then `npm start` (see `Procfile`)
2. Open the deployed HTTPS URL.
3. One player creates a room and shares the **six-character code**.
4. Everyone else enters their name and the code. Host presses **START GAME**.

## How the game works

- The server generates a collision-free 6-character room code and assigns every player a unique animated SVG avatar.
- On start, the server privately assigns **1 impostor** (3–6 players) or **2 impostors** (7–10 players). Crew members receive the same secret word; impostors receive none.
- Roles are sent **only** to the owning socket. Public room snapshots contain names, avatars, connection/alive state and vote-submitted flags — never roles or words.
- Everyone chats during discussion. The host starts voting.
- Each living player votes once for another living player. Self-votes, duplicate votes, invalid targets and votes outside the voting phase are rejected server-side. Public progress shows only *who has voted*, not *who they voted for*.
- When all eligible players have voted, the server tallies: a tie means no elimination; otherwise the top vote-getter is eliminated and their role is revealed to everyone.
- Crew wins when all impostors are eliminated. Impostors win when living impostors >= living crew. The host can start another round.
- There is **no countdown timer** in the game.

## Disconnections

If a player loses connection, their seat is kept and the host passes to the longest-connected remaining player. On reconnect, the browser automatically sends the saved `{code, id, token}` session and reclaims the seat. Votes from disconnected players are discarded and voting can still resolve. Explicitly leaving removes the seat permanently.

## Real-time events

Client → server: `room:create`, `room:join`, `room:resume`, `room:leave`, `room:start`, `vote:start`, `vote:cast`, `chat:send`, `game:next-round` (all with acknowledgement callbacks).

Server → client: `sync` (sanitized public room + private `you`), `event` (join/leave/round/vote/elimination/game-over animations), `chat`, `session-taken`.

## Project structure

```
server/
  index.js       Express app, Socket.IO wiring, HTTP bootstrap
  game.js        Server-authoritative rooms, validation, voting, win logic
  gameLogic.js   Pure helpers: codes, words, roles, tally, win evaluation
public/
  index.html     All game screens and overlays
  css/style.css  Dark futuristic responsive theme + animations
  js/app.js      Client state, rendering, actions, private reveal UI
  js/avatars.js  12 unique deterministic SVG characters
  js/audio.js    Procedural Web Audio sound effects
tests/
  logic.test.js       Pure game logic tests
  multiplayer.test.js Real Socket.IO integration tests
Dockerfile, Procfile, render.yaml  Deployment configuration
```

## Tests

```bash
npm test
```

The suite covers code generation, role assignment/privacy, 3- and 7-player impostor counts, vote validation and duplicates, ties, crew/impostor victories, chat broadcast, host handover and session resume. It starts a real server on an ephemeral port and uses real Socket.IO clients.

## Sound

All effects are synthesized with the Web Audio API, so there are no asset downloads and they work on desktop and mobile browsers. AudioContext is unlocked on the first user gesture. The **SOUND ON/OFF** button is always visible in the header and the preference is saved locally.
