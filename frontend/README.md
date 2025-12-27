# Quiz Arena Frontend

React frontend for Quiz Arena - a real-time multiplayer quiz game on Linera.

## Tech Stack

- React 18 + TypeScript
- Vite (build tool)
- Web Audio API (sound effects)
- Canvas API (confetti)
- BroadcastChannel (cross-tab sync)

## Quick Start

```bash
# Install dependencies
npm install

# Run development server
npm run dev
```

Open http://localhost:5173

## Project Structure

```
src/
├── App.tsx       # Main application component
├── linera.ts     # Linera GraphQL client
├── sync.ts       # Cross-tab synchronization
├── sounds.ts     # Sound effects (Web Audio)
├── confetti.ts   # Celebration effects (Canvas)
├── main.tsx      # Entry point
└── index.css     # Styles
```

## Environment Variables

When running with the full Linera stack, these are auto-generated:

```
VITE_NETWORK_MODE=local
VITE_SERVICE_URL=http://localhost:9001
VITE_FAUCET_URL=http://localhost:8080
VITE_HOST_CHAIN_ID=<chain-id>
VITE_PLAYER_CHAIN_ID=<chain-id>
VITE_QUIZ_APP_ID=<app-id>
```

## Features

### Game Modes

- **Demo Mode**: Works without blockchain (auto-enabled when config missing)
- **Live Mode**: Full blockchain integration via GraphQL

### Components

- Home screen with Create/Join options
- Quiz creator with question builder
- Lobby with game PIN display
- Question view with timer
- Leaderboard sidebar
- Activity feed
- Results screen with podium

### Audio

Sound effects for:
- Countdown
- Correct/wrong answers
- Streaks
- Game end

### Sync

Cross-tab synchronization using:
- BroadcastChannel (same browser)
- LocalStorage polling (incognito mode)
- Linera GraphQL (cross-browser with blockchain)

## Build

```bash
# Production build
npm run build

# Preview production build
npm run preview
```

## License

MIT
