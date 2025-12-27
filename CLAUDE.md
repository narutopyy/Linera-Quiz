# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a decentralized real-time quiz application built on the Linera blockchain platform. The project implements
cross-chain messaging where players on different microchains can join the same quiz, submit answers, and compete in
real-time with synchronized leaderboards and achievements.

## Build and Development Commands

### Building the Project

```bash
# Build for WebAssembly target (required for Linera contracts)
cargo build --release --target wasm32-unknown-unknown

# Check code without building
cargo check

# Run clippy for linting
cargo clippy --target wasm32-unknown-unknown

# Format code
cargo fmt
```

### Testing and Deployment

```bash
# Run production deployment with faucet-based multi-chain setup
./deploy-production.sh

# This script:
# 1. Starts Linera network with faucet
# 2. Creates multiple chains in ONE wallet (critical for same app ID)
# 3. Deploys quiz app ONCE (all chains share same app ID)
# 4. Starts GraphQL service on port 8081
# 5. Starts frontend on port 5173
```

### Frontend Development

```bash
cd frontend
npm install
npm run dev  # Development server on http://localhost:5173
npm run build  # Production build
```

## Architecture

### Multi-Chain Design

Unlike traditional blockchain apps, this uses Linera's microchain architecture:

1. **Host Chain**: Creates quiz, manages questions, validates answers, maintains leaderboard
2. **Player Chains**: Individual players join from their own chains via cross-chain messages
3. **Shared App ID**: ALL chains use the SAME application ID (critical for cross-chain messaging)

### Key Architectural Pattern (CRITICAL)

**Deployment Pattern** - This is the most important concept:

```bash
# WRONG (creates different app IDs per chain):
linera project publish-and-create . quiz CHAIN_1  # App ID: abc123...
linera project publish-and-create . quiz CHAIN_2  # App ID: xyz789... (DIFFERENT!)

# CORRECT (all chains share same app ID):
linera --with-wallet 1 wallet init --faucet http://localhost:8080
HOST=$(linera --with-wallet 1 wallet request-chain --faucet ...)
PLAYER=$(linera --with-wallet 1 wallet request-chain --faucet ...)
APP_ID=$(linera --with-wallet 1 project publish-and-create . quiz)
# Now ALL chains in wallet 1 have APP_ID!
```

**Why This Matters**: Cross-chain messages only work between chains with the SAME application ID.

### Contract and Service Pattern

The application follows Linera's standard architecture:

- **Contract** (`quiz/src/contract.rs`): Executes operations that modify blockchain state
    - Processes `Operation` types (CreateQuiz, JoinQuiz, SubmitAnswer, etc.)
    - Sends and receives cross-chain messages
    - Emits events for state changes

- **Service** (`quiz/src/service.rs`): Read-only GraphQL query interface
    - Provides queries for frontend applications
    - Does not modify state
    - Returns current quiz state, leaderboard, achievements, etc.

- **State** (`quiz/src/state.rs`): Blockchain state management
    - Uses Linera SDK Views (RegisterView, MapView, CollectionView)
    - Persists quiz state, players, scores, global stats, achievements

## Cross-Chain Message Flow

### Player Joining a Quiz

1. **Player Chain**: `JoinQuiz` operation → sends `JoinRequest` message to host
2. **Host Chain**: Receives `JoinRequest` → validates name uniqueness → subscribes to player
3. **Host Chain**: Sends `WelcomePlayer` message → emits `PlayerJoined` event
4. **Player Chain**: Subscribes to host's event stream for real-time updates

### Answer Submission Flow

1. **Player Chain**: `SubmitAnswer` operation → sends `AnswerSubmission` message to host
2. **Host Chain**: Receives answer → validates timestamp → calculates points based on order
3. **Host Chain**: Updates player score → emits `AnswerReceived` event
4. **All Subscribed Chains**: Receive event via stream, update UI in real-time

### Event Streaming

Host chain broadcasts events via `QUIZ_STREAM` (defined in `contract.rs:25`):
- `QuizStarted` - Quiz begins
- `QuestionStarted` - New question presented
- `AnswerReceived` - Someone answered (live activity feed)
- `QuestionEnded` - Show correct answer and current leaderboard
- `QuizFinished` - Final results
- `AchievementUnlocked` - Player unlocked achievement
- `PlayerJoined` / `PlayerLeft` - Lobby updates

Players subscribe to this stream using:
```rust
self.runtime.subscribe_to_events(host_chain, app_id, stream_name);
```

## Key State Management

### Quiz State (`quiz/src/state.rs`)

- **Quiz Configuration**:
    - `title`: Quiz title
    - `questions`: List of questions with options and correct answers
    - `status`: Current quiz status (WaitingForPlayers, InProgress, ShowingResults, Finished)
    - `current_question`: Index of current question
    - `host_chain`: Chain ID of quiz host

- **Player Management**:
    - `players`: MapView<ChainId, PlayerInfo> - Cross-chain player tracking
    - `players_list`: RegisterView<Vec<PlayerInfo>> - Simple list for same-chain demo
    - `current_answers`: MapView<ChainId, Answer> - Tracks who answered current question
    - `answered_questions`: MapView<(String, u32), bool> - Prevents duplicate submissions

- **Global Leaderboard**:
    - `global_leaderboard`: MapView<ChainId, GlobalPlayerStats> - Persistent lifetime stats
    - Tracks: total quizzes played/won, accuracy, highest score, win rate
    - Limited to 200 entries (pruned after each quiz)

- **Achievement System**:
    - `achievements`: MapView<ChainId, PlayerAchievements> - Per-player achievement tracking
    - 19 achievements across 6 categories: Wins, Participation, Accuracy, Speed, Streaks, Hosting
    - Daily check-in tracking with timezone tolerance

### Scoring Algorithm

Points are calculated based on answer order (first correct gets most points):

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

## Important Constants and Configuration

- `MAX_GLOBAL_LEADERBOARD_SIZE = 200`: Maximum entries in global leaderboard (follows MicroCard pattern)
- `QUIZ_STREAM = b"quiz_events"`: Event stream name for cross-chain broadcasts
- Rust toolchain: `1.86.0` (see `rust-toolchain.toml`)
- Linera SDK version: `0.15.4` (see `Cargo.toml`)

## WebAssembly Compilation

All contract and service binaries compile to `wasm32-unknown-unknown`:

- Use `#![cfg_attr(target_arch = "wasm32", no_main)]` in contract/service files
- Custom random number generation required (no std::random in WASM)
- No standard library threading or file I/O available
- All async operations use Linera SDK's runtime

## GraphQL Integration

Both operations and queries use GraphQL via async-graphql:

- Operations: `#[derive(GraphQLMutationRoot)]` on `Operation` enum
- Queries: `#[derive(GraphQLQueryRoot)]` on service queries
- Frontend connects to GraphQL service on port 8081

Example queries:
```graphql
query {
  quizState
  leaderboard
  globalLeaderboard(limit: 50)
  myAchievements
  activityFeed
}
```

Example mutations:
```graphql
mutation {
  createQuiz(title: "Math Quiz", questions: [...])
  joinQuiz(hostChain: "e476...", playerName: "Alice")
  submitAnswer(answerIndex: 2, playerName: "Alice")
  nextQuestion
}
```

## Critical Bug Fixes Applied

### BUG #1: PlayerLeaving Sync
**Issue**: Players removed from `players` MapView but not from `players_list`
**Fix**: Added `players.retain()` in `PlayerLeaving` message handler (contract.rs:1140)

### BUG #2: Cross-Chain Answer Missing Player Name
**Issue**: AnswerSubmission message didn't include player_name
**Fix**: Added `player_name: String` field to AnswerSubmission (lib.rs:312, contract.rs:892)

### BUG #3: Race Condition in Duplicate Check
**Issue**: Using `answers_total` allowed simultaneous submissions
**Fix**: Added `answered_questions: MapView<(String, u32), bool>` for per-question tracking (contract.rs:804)

### BUG #4: Semantic answers_total Confusion
**Issue**: Same-chain set `answers_total = current_idx + 1`, cross-chain used `+= 1`
**Fix**: Changed same-chain to increment by 1 for consistency (contract.rs:820)

### BUG #5: Subscription Leak
**Issue**: No cleanup of event subscriptions after quiz ends
**Fix**: Added `unsubscribe_from_events` in EndQuiz and NextQuestion (contract.rs:538-548)

### BUG #6: Empty Quiz Validation
**Issue**: Could start quiz with empty questions
**Fix**: Added validation in CreateQuiz and StartQuiz operations (contract.rs:371-430)

### BUG #7: Player Name Collision
**Issue**: Partial insertion when name already taken
**Fix**: Check uniqueness FIRST before any storage modification (contract.rs:690, 969)

### BUG #8: Input Validation Missing
**Issue**: No validation of QuestionInput before creating quiz
**Fix**: Added `QuestionInput::validate()` method (lib.rs:156-201, contract.rs:372-377)

### BUG #9: Leaderboard Unbounded Growth
**Issue**: Global leaderboard grew without limit
**Fix**: Prune to MAX_GLOBAL_LEADERBOARD_SIZE after updates (contract.rs:191-234)

### BUG #10: Frontend Memory Leak
**Issue**: Multiple polling intervals created without cleanup
**Fix**: Consolidated to single pollingRef with proper cleanup (frontend/src/App.tsx:1083-1256)

### BUG #11: Same-Chain Answer Tracking
**Issue**: Same-chain answers not added to current_answers MapView
**Fix**: Insert answer before scoring to maintain consistency (contract.rs:762-767)

## Common Development Patterns

### Adding a New Operation

1. Add to `Operation` enum in `lib.rs`
2. Implement handler in `contract.rs` `execute_operation` match
3. Add corresponding GraphQL mutation if needed
4. Test with both same-chain and cross-chain scenarios

### Adding a New Event

1. Add to `QuizEvent` enum in `lib.rs`
2. Emit event in contract using `self.runtime.emit(stream_name, &event)`
3. Handle in `process_streams` method for subscribers
4. Update frontend to listen for new event type

### Adding State Fields

1. Add field to appropriate struct in `state.rs`
2. Initialize in `instantiate` method in `contract.rs`
3. Use View types: RegisterView (single value), MapView (key-value), CollectionView (nested maps)
4. Remember to call `.save()` in `store` method

## Testing Cross-Chain Functionality

Use two browser tabs to simulate cross-chain interaction:

**Tab 1 (Host)**:
```javascript
localStorage.clear()
location.reload()
// Uses default chain from .env
```

**Tab 2 (Player)**:
```javascript
localStorage.setItem('chainId', 'PLAYER_CHAIN_ID_HERE')
location.reload()
// Uses player chain from localStorage
```

Both tabs connect to same GraphQL service but represent different chains.

## Troubleshooting

### Cross-Chain Messages Not Delivering
- Verify SAME app ID on both chains (`linera wallet show`)
- Check subscriptions are active (look for eprintln logs)
- Ensure `.with_tracking()` is used on messages
- Verify faucet-based deployment was used

### State Not Persisting
- Ensure all state changes are within contract operations
- Call `.save()` in `store` method
- Don't modify state in service (read-only)

### GraphQL Errors
- Check service is running on correct port (8081)
- Verify schema matches operations/queries
- Use browser DevTools Network tab to inspect requests

## Reference Projects

This project references patterns from:
- **MicroCard** (Blackjack): Multi-tier chain architecture, bankroll system, leaderboard limits
- **DeadKeys** (Zombie Typing): Hub-based leaderboard, quest/achievement system, daily streaks
- **Linera Skribble**: Room management, archived games, blob storage patterns

## Additional Resources

- Linera Documentation: https://linera.dev
- Linera SDK Docs: https://docs.rs/linera-sdk
- Example Projects: https://github.com/linera-io/linera-protocol/tree/main/examples
