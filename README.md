# Quiz Arena

**Real-time cross-chain multiplayer trivia platform on Linera microchains**

[![Linera SDK](https://img.shields.io/badge/Linera-SDK%200.15.4-blue)](https://linera.io)
[![Rust](https://img.shields.io/badge/Rust-1.86-orange)](https://www.rust-lang.org)
[![React](https://img.shields.io/badge/React-18-61dafb)](https://react.dev)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

---

## 🎯 Overview

Quiz Arena is a **decentralized real-time multiplayer trivia game** demonstrating Linera's microchain architecture with true cross-chain messaging. Players on **different microchains** compete in synchronized quiz rounds where faster answers earn more points, with all game logic and state managed on-chain.

### 🌟 Key Innovations

**1. True Cross-Chain Gameplay**
- Host creates quiz on their microchain
- Players join from **different microchains** via cross-chain messages
- Real-time synchronization using Linera's event streaming
- All chains share the **same Application ID** for seamless interoperability

**2. Persistent Global Leaderboard**
- Tracks lifetime statistics across **all quizzes and all chains**
- Survives quiz resets - your achievements are permanent
- Decentralized storage: stats distributed across participant chains
- Fair pruning mechanism (top 200 players) following MicroCard pattern

**3. Achievement System**
- 19 unlockable achievements across 6 categories:
  - 🏆 Wins (Perfect Quiz, Quiz Master, Quiz Legend)
  - 🎯 Participation (First Steps, Regular Player, Quiz Veteran, Quiz Addict)
  - 📊 Accuracy (Sharp Shooter, Precision Player, Perfect Accuracy)
  - ⚡ Speed (Speed Demon, Lightning Fast, Instant Answer)
  - 🔥 Streaks (On Fire, Unstoppable, Legendary Streak)
  - 🎨 Hosting (Host Debut, Popular Host, Master Host)
- Daily check-in system with blockchain-verified timestamps

**4. Speed-Based Scoring**
- Faster correct answers = More points (100-1000 range)
- First correct answer: 1000 points
- Subsequent answers: 900, 800, 700... (min 100)
- Prevents duplicate submissions with per-question tracking

---

## 🚀 Quick Start

### Prerequisites
- Rust 1.86+ with `wasm32-unknown-unknown` target
- Node.js 18+
- Linera CLI 0.15.4

### One-Command Deployment

```bash
./deploy-production.sh
```

This script:
1. ✅ Builds WASM contracts
2. ✅ Starts Linera network with faucet
3. ✅ Creates Host + Player chains in **same wallet** (critical for shared App ID)
4. ✅ Deploys Quiz application **once** (both chains get same App ID)
5. ✅ Starts GraphQL service on port 8081
6. ✅ Starts React frontend on port 5173

**After deployment:**
```
Frontend:  http://localhost:5173
GraphQL:   http://localhost:8081
Faucet:    http://localhost:8080

App ID:    [Displayed in deployment output]
Host:      [Chain ID from deployment]
Player:    [Chain ID from deployment]
```

### Testing True Cross-Chain Interaction

Open **two browser tabs** to simulate different chains:

**Tab 1 (Host Chain):**
```javascript
localStorage.clear()
location.reload()
// Uses default host chain
```

**Tab 2 (Player Chain):**
```javascript
localStorage.setItem('chainId', 'PLAYER_CHAIN_ID_FROM_DEPLOYMENT')
location.reload()
// Uses player chain - different microchain, same app!
```

Both tabs connect to **different chains** but can interact in the same quiz via cross-chain messages!

---

## 🏗️ Architecture

### Multi-Chain Design

```
                    ┌─────────────────────────┐
                    │   HOST MICROCHAIN       │
                    │                         │
                    │  Quiz Contract          │
                    │  - Creates quiz         │
                    │  - Validates answers    │
                    │  - Manages leaderboard  │
                    │  - Streams events       │
                    └────────┬────────────────┘
                             │
            Cross-Chain Messages with Tracking
            (JoinRequest, AnswerSubmission, etc.)
                             │
         ┌───────────────────┼───────────────────┐
         │                   │                   │
         ▼                   ▼                   ▼
    ┌─────────┐        ┌─────────┐        ┌─────────┐
    │ PLAYER  │        │ PLAYER  │        │ PLAYER  │
    │ CHAIN A │        │ CHAIN B │        │ CHAIN C │
    │         │        │         │        │         │
    │ Submits │        │ Submits │        │ Submits │
    │ Answers │        │ Answers │        │ Answers │
    │         │        │         │        │         │
    │ Receives│        │ Receives│        │ Receives│
    │ Events  │        │ Events  │        │ Events  │
    └─────────┘        └─────────┘        └─────────┘
         │                   │                   │
         └───────────────────┴───────────────────┘
                             │
                    All chains share
                    SAME Application ID
```

### Cross-Chain Message Flow

**1. Player Joining:**
```
Player Chain → JoinRequest → Host Chain
Host Chain → WelcomePlayer (with questions) → Player Chain
Player Chain subscribes to host's event stream
```

**2. Answer Submission:**
```
Player Chain → AnswerSubmission → Host Chain
Host Chain validates → Updates score → Emits AnswerReceived event
All subscribed chains receive event in real-time
```

**3. Event Streaming:**
```
Host broadcasts via QUIZ_STREAM:
- QuizStarted, QuestionStarted, AnswerReceived
- QuestionEnded, QuizFinished, AchievementUnlocked
- PlayerJoined, PlayerLeft

Players subscribe using:
runtime.subscribe_to_events(host_chain, app_id, stream_name)
```

---

## 🎮 Features

### Smart Contract (`quiz/src/contract.rs`)

| Feature | Implementation |
|---------|---------------|
| State Management | `RootView` with `RegisterView`, `MapView`, `CollectionView` |
| Cross-chain Messages | `Message` enum with `.with_tracking()` for reliable delivery |
| Event Streaming | `QuizEvent` broadcast via `QUIZ_STREAM` |
| Scoring Algorithm | Order-based: 1000, 900, 800... (min 100 points) |
| Global Leaderboard | Persistent lifetime stats with top-200 pruning |
| Achievements | 19 unlockable achievements with blockchain-verified dates |
| Duplicate Prevention | Per-question submission tracking via `MapView<(String, u32), bool>` |

### Frontend (`frontend/src/App.tsx`)

| Feature | Technology |
|---------|------------|
| Framework | React 18 + TypeScript |
| Build Tool | Vite |
| Blockchain Client | GraphQL queries with 1.5-2s polling |
| State Management | React hooks (useState, useCallback, useEffect) |
| Real-time Updates | Event-driven UI updates via polling |
| Chain Selection | localStorage-based chain switching for multi-chain demo |

### Game Mechanics

- **Question Timer**: 15 seconds per question
- **Scoring**: 1000 points (first) → 900 (second) → 800 (third)... → 100 (min)
- **Live Activity Feed**: Real-time blockchain events showing player answers
- **Global Leaderboard**: Persistent stats (quizzes played/won, accuracy, highest score)
- **Achievements**: 19 blockchain-verified achievements
- **Cross-Chain Join**: Join quizzes from any microchain with same App ID

---

## 📁 Project Structure

```
linera-quiz-arena/
├── quiz/                       # Linera Smart Contract (Rust)
│   ├── src/
│   │   ├── lib.rs             # ABI: Operation, Message, QuizEvent enums
│   │   ├── state.rs           # RootView state (quiz, players, leaderboard)
│   │   ├── contract.rs        # Game logic, cross-chain handlers
│   │   └── service.rs         # GraphQL query interface
│   └── Cargo.toml
├── frontend/                   # React UI
│   ├── src/
│   │   ├── App.tsx            # Main quiz component
│   │   └── index.css          # Cyberpunk dark theme
│   ├── package.json
│   └── .env.example           # Chain ID and GraphQL endpoint config
├── deploy-production.sh        # Automated deployment script
├── QUICKSTART.md              # Quick deployment guide
├── DEPLOYMENT.md              # Detailed deployment documentation
├── TESTING.md                 # Testing instructions
├── CLAUDE.md                  # Developer documentation
└── rust-toolchain.toml        # Rust 1.86.0 pinned
```

---

## 🔧 GraphQL API

### Queries

```graphql
# Get quiz state
query {
  quizState
  leaderboard
  currentQuestion
  myCurrentQuestion
  activityFeed
  globalLeaderboard(limit: 50)
  myAchievements
  myGlobalStats
}
```

### Mutations (Operations)

```graphql
# Create quiz (host)
mutation {
  createQuiz(
    title: "Blockchain Trivia"
    questions: [
      {
        text: "What is Linera's consensus mechanism?"
        options: ["PoW", "PoS", "HotStuff", "PoA"]
        correctIndex: 2
      }
    ]
  )
}

# Join quiz (player on different chain)
mutation {
  joinQuiz(
    hostChain: "e476187e7a000b063cb9877d97a76f5ab07c658446a30032364ced185a78cbe2"
    playerName: "Alice"
  )
}

# Submit answer
mutation {
  submitAnswer(
    answerIndex: 2
    playerName: "Alice"
  )
}

# Advance to next question (host)
mutation {
  nextQuestion
}
```

---

## 🛠️ Development

### Build Commands

```bash
# Build WASM contracts
cargo build --release --target wasm32-unknown-unknown

# Run linter
cargo clippy --target wasm32-unknown-unknown

# Format code
cargo fmt

# Build frontend
cd frontend && npm install && npm run build
```

### Testing Local Deployment

```bash
# Clean deployment
./deploy-production.sh

# Wait for: "✅ QUIZ ARENA - TRUE CROSS-CHAIN!"
# Open http://localhost:5173

# Test cross-chain in two tabs using instructions above
```

---

## 🎯 Linera Features Demonstrated

| Feature | Usage in Quiz Arena |
|---------|---------------------|
| **Microchains** | Each player operates on their own chain |
| **Cross-Chain Messages** | JoinRequest, AnswerSubmission, WelcomePlayer |
| **Message Tracking** | `.with_tracking()` ensures reliable delivery |
| **Event Streaming** | Real-time quiz updates broadcast to all players |
| **Subscriptions** | Players subscribe to host's event stream |
| **GraphQL Service** | Frontend queries blockchain state |
| **Sub-second Finality** | Instant answer validation and score updates |
| **Shared App ID** | All chains use same application ID for interop |

---

## 🐛 Bug Fixes Applied (25 Total)

This project went through extensive auditing and bug fixing:

**Critical Fixes:**
- ✅ BUG #23: Cross-chain question sync (questions now sent via WelcomePlayer)
- ✅ BUG #22: Frontend memory leak (consolidated polling intervals)
- ✅ BUG #21: Same-chain answer tracking (added to current_answers MapView)
- ✅ BUG #20: Leaderboard unbounded growth (pruned to top 200)
- ✅ BUG #19: Input validation missing (added QuestionInput::validate())
- ✅ BUG #18: Player name collision (check uniqueness before insertion)
- ✅ BUG #17: Empty quiz validation (prevent starting quiz with 0 questions)
- ✅ BUG #16: Subscription leak (cleanup on EndQuiz/NextQuestion)
- ✅ BUG #15: answers_total semantic confusion (consistent increment)
- ✅ BUG #14: Race condition in duplicate check (per-question tracking)

See [CLAUDE.md](./CLAUDE.md) for complete bug fix documentation.

---

## 📊 Technical Highlights

### State Management
- **RootView Pattern**: Persistent blockchain state using Linera SDK Views
- **MapView**: Key-value storage for players, scores, achievements
- **RegisterView**: Single-value storage for quiz metadata
- **CollectionView**: Nested maps for complex data structures

### Scoring Algorithm
```rust
fn calculate_points(order: u32) -> u32 {
    1000u32.saturating_sub(order * 100).max(100)
}
// First correct: 1000 points
// Second correct: 900 points
// Third correct: 800 points
// ...
// Minimum: 100 points
```

### Global Leaderboard Pruning
```rust
const MAX_GLOBAL_LEADERBOARD_SIZE: usize = 200;

// After each quiz, prune to top 200 by highest score
fn prune_global_leaderboard() {
    let mut entries: Vec<_> = self.global_leaderboard.indices().await?.collect();
    entries.sort_by_key(|chain_id| {
        Reverse(self.global_leaderboard.get(chain_id).await?.highest_score)
    });

    for chain_id in entries.into_iter().skip(MAX_GLOBAL_LEADERBOARD_SIZE) {
        self.global_leaderboard.remove(&chain_id)?;
    }
}
```

---

## 📚 Documentation

- [QUICKSTART.md](./QUICKSTART.md) - Fast deployment guide
- [DEPLOYMENT.md](./DEPLOYMENT.md) - Detailed deployment steps
- [TESTING.md](./TESTING.md) - Testing cross-chain functionality
- [CLAUDE.md](./CLAUDE.md) - Developer documentation and bug fixes

---

## 🎮 How to Play

### Creating a Quiz (Host)

1. Open http://localhost:5173
2. Click "Create Quiz"
3. Choose from pre-made quizzes or create custom questions
4. Click "Start Quiz" when players have joined
5. Advance through questions using "Next Question"
6. View final leaderboard and winner

### Joining a Quiz (Player)

1. Open http://localhost:5173 in a **new tab**
2. Set your chain ID in browser console:
   ```javascript
   localStorage.setItem('chainId', 'YOUR_PLAYER_CHAIN_ID')
   location.reload()
   ```
3. Enter your name and host's chain ID
4. Click "Join Quiz"
5. Answer questions as they appear
6. Faster answers = More points!

### Viewing Achievements

- Click "View Achievements" in the UI
- See unlocked achievements with blockchain-verified dates
- Track progress toward locked achievements
- Global leaderboard shows lifetime stats

---

## 🏆 Built for Linera WaveHack Buildathon

**Key Features for Judges:**
- ✅ True cross-chain architecture (not simulated)
- ✅ Real-time event streaming between chains
- ✅ Persistent global state across all quizzes
- ✅ 19 blockchain-verified achievements
- ✅ Production-ready deployment script
- ✅ Comprehensive bug fixes (25 issues resolved)
- ✅ Clean, documented codebase
- ✅ Professional UI with cyberpunk dark theme

**Innovation Highlights:**
- Order-based scoring for fair competition
- Persistent lifetime leaderboard (survives quiz resets)
- Achievement system with daily check-ins
- Duplicate submission prevention
- Automatic leaderboard pruning (MicroCard pattern)
- Memory-safe frontend (no polling leaks)

---

## 📝 License

MIT

---

**Quiz Arena** - *Real-time cross-chain trivia on Linera microchains*

Built with ❤️ for the Linera ecosystem
