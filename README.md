# Holland Pub

A real-time multiplayer card game for 2–8 players. It runs as a native mobile app, has a web version, and talks to its own Node.js game server.

The game is a shedding game in the Palace / Shithead family, with its own "magic" cards and house rules. Each player has a hand, face-up and face-down cards, and tries to get rid of all of them first. A player who can't beat the top card has to pick up the whole pile.

**Status:** in closed testing on Google Play, with a web version for iPhone users until the App Store release. Production runs on a self-managed VPS.

---

## Highlights

- **Server-authoritative real-time play** over Socket.io. The server holds the only true game state. Each player gets their own view of it: opponents' hands and face-down cards are sent only as counts, so a modified client can't see hidden cards.
- **One rules engine shared by client and server.** Card rules, validation, room settings and socket event types live in a shared TypeScript package (`packages/shared`). The app uses it for instant feedback (which cards fit, auto pick-up); the server uses the same code to validate every move.
- **Bots that play by the same rules.** A bot's move goes through exactly the same checks and code paths as a human's, so a bot can't break a rule.
- **Games survive restarts.** Running rooms, games and chats are snapshotted to MySQL every second and restored on start-up. The apps reconnect and players get their seats back.
- **Built for real phones.** Turn timers (also for the swap phase), handling of players whose app went to the background, push notifications when it's your turn, haptics, sounds, portrait and landscape table layouts for up to 8 seats, and over-the-air updates.
- **7 languages:** English, Hungarian, German, Spanish, French, Ukrainian and Chinese, with proper plural rules. The server's messages and emails are translated too.
- **Production operations:** Docker Compose behind Caddy (automatic HTTPS), nightly encrypted off-site database backups with a tested restore, uptime and backup heartbeats, crash reporting, a minimum-app-version gate, CI on every push.

## Features

**Gameplay**
- Rooms for 2–8 players, public or private (invite only), with bots to fill empty seats.
- Owner-configurable house rules: turn timer, number of decks, "6 reverses the order", the 9 (Gotcha) on magic cards, automatic or tap-to-pick-up, what to do with players who are away, card backs and more. Most can be changed before the game starts, the table size included.
- A swap phase before play, multi-card lays, add-ons out of turn, Ace "calls", burning the pile, blind (face-down) plays.
- Animated table with drag-and-drop cards, a day/night theme, emotes on avatars, and a short pause with a banner when someone picks up the pile, so everyone sees what didn't fit.

**Social**
- Accounts or guest play, 20 hand-drawn avatars, a leaderboard.
- Friends, direct messages and table chat, with chat rules, reporting, muting and blocking, plus a moderation tool (warnings, suspensions, bans).
- Password reset by email, account deletion from the app.

## Tech stack

| Area | Technologies |
|---|---|
| Mobile app | React Native 0.88, Expo SDK 58 (Expo Router, EAS Build and EAS Update), TypeScript, Redux Toolkit, NativeWind (Tailwind CSS), Reanimated, Gesture Handler, react-native-svg, i18next |
| Backend | Node.js, Express 5, Socket.io 4, Sequelize, MySQL 8, JWT (access and refresh tokens), bcrypt, Nodemailer |
| Shared | TypeScript package: types, card rules, validation, socket event contracts, REST client |
| Testing | Jest and React Native Testing Library (app), Node's built-in test runner (backend unit and end-to-end), Vitest (shared rules) |
| Ops | Docker, Docker Compose, Caddy, GitHub Actions, Dependabot, Sentry, Backblaze B2 with `age` encryption, Better Stack |

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        A[Android app<br/>Expo / React Native]
        W[Web version<br/>same codebase via react-native-web]
    end
    subgraph Server [VPS - Docker Compose]
        C[Caddy<br/>HTTPS, static web]
        B[Node.js backend<br/>Express REST + Socket.io]
        D[(MySQL)]
    end
    S[[packages/shared<br/>rules, types, events]]
    A -- REST + WebSocket --> C
    W -- REST + WebSocket --> C
    C --> B
    B --> D
    S -.-> A
    S -.-> W
    S -.-> B
```

- **REST** handles accounts, sign-in, avatars, the leaderboard and friends. **Socket.io** carries everything live: rooms, moves, chat, emotes and presence.
- Each socket connection is authenticated with a JWT, and every game event checks that the sender really is the player it claims to be.
- Socket handlers are wrapped so a malformed payload can't crash the server, and floods from a single connection are rate-limited.
- The app mirrors every server event into a Redux store (`GameSync`). Screens render from the store, and actions go back as socket events.

## Repository layout

| Path | Contents |
|---|---|
| [`mobile/`](mobile) | The Expo app: screens (`src/app`, file-based routing), components, hooks, Redux store, translations, tests |
| [`backend/`](backend) | Express + Socket.io server: game engine (`game.js`), rooms, bots, persistence, chat and moderation, push notifications, REST controllers, Sequelize models |
| [`packages/shared/`](packages/shared) | The TypeScript package used by both sides |
| [`deploy/`](deploy) | Production setup: Compose file, Caddyfile, server setup, backup and restore scripts |
| [`.github/`](.github) | CI workflow and Dependabot |

## Testing

About 450 automated tests run across the three packages, plus an end-to-end suite:

- **App:** game logic, hooks and components with Jest and React Native Testing Library.
- **Backend unit tests:** rules, turn timers, room settings, bots, moderation and more. No database is needed.
- **Backend end-to-end tests:** start the real server against a real MySQL. They cover REST auth, guest tokens, socket authentication, a full multiplayer game flow (rooms, reconnect and re-sync, valid and invalid moves, impersonation attempts, owner-only actions, chat), and a complete game played by two bots until one wins.
- **Shared:** the card rules and validation.

GitHub Actions runs the shared, backend unit and end-to-end tests (against a throwaway MySQL service) and `npm audit` on every push that touches them. A manual test matrix for things automation can't cover is in [`mobile/TESTING.md`](mobile/TESTING.md).

## Running locally

You need Node.js 24 and Docker.

```sh
cp backend/.env.example backend/.env     # fill in DB credentials and a JWT secret
docker compose up db                     # MySQL on localhost:3307
cd backend && npm install && npm start   # API + sockets on :3030 (builds packages/shared first)
cd mobile && npm install && npm start    # Expo dev server
```

[`mobile/README.md`](mobile/README.md) explains the app setup (pointing it at your backend, emulators, builds). [`DEPLOY.md`](DEPLOY.md) and [`deploy/SERVER.md`](deploy/SERVER.md) cover configuration and production.

Secrets come only from environment variables. `.env` files are never committed and never copied into the Docker image.

## How it was built

I built Holland Pub working closely with an AI coding assistant ([Claude Code](https://claude.com/claude-code)), which is why many commits carry a `Co-Authored-By: Claude` line. The workflow:

- **Design first.** I designed the app myself: the game and its rules, the features, the screens and how they should feel. Before each larger piece of work, I talked the plan through with the assistant until it was concrete.
- **Planning the execution together.** For each feature we decided how to carry it out: as independent tasks for parallel sub-agents, or as a chain of tasks that build on each other. Large changes, like the port from the web app to React Native, were planned in written phases before any code was written.
- **Clear pillars.** We fixed early what must never be compromised: the server is the single source of truth for the game, secrets stay out of the code and the repository, every change comes with tests, and all user-facing text is translated. These rules guided every task.
- **I stay the one who decides.** I review the changes, test them on real devices and with a group of closed-beta testers, give feedback, and decide what ships. Deployment, the production server and the store releases are mine to run.

## Background

The project started as a React web app and was rebuilt as a React Native / Expo app. The web version is now built from the same codebase.

The card artwork has its own license, described in [`mobile/assets/cards/LICENSE.md`](mobile/assets/cards/LICENSE.md). The animal avatars are original drawings made for this project.

## License

© 2026. All rights reserved. The code is shared for viewing only.
