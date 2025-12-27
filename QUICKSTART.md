# Quick Start Guide

Get Quiz Arena running in under 5 minutes.

## One-Command Setup (Docker)

```bash
docker compose up --build
```

Wait for "DEPLOYMENT COMPLETE" message, then open http://localhost:5173

## Playing the Game

### As Quiz Host

1. Click **Create Quiz**
2. Either:
   - Use sample Linera questions (click the button)
   - Create your own questions
3. Click **Create Quiz** to start
4. Share the **6-digit Game PIN** with players
5. Click **Start Game** when players have joined

### As Player

1. Click **Join Quiz**
2. Enter the **6-digit Game PIN**
3. Enter your name and pick an avatar
4. Click **Join Game**
5. Wait for host to start

### During the Game

- **15 seconds** per question
- **Faster answers = More points** (100-500 range)
- **Streak bonuses** for consecutive correct answers
- Watch the **live leaderboard** on the right

## Multiplayer Setup

### Same Browser (Demo Mode)

1. Open http://localhost:5173 in Tab 1
2. Create a quiz (become host)
3. Open http://localhost:5173 in Tab 2 (or Incognito)
4. Join using the Game PIN
5. Play!

**Note**: Both tabs must be in the same browser mode (both regular OR both incognito)

### Cross-Browser (Linera Mode)

When running with Docker, the game uses real Linera blockchain:

1. Host creates quiz on their chain
2. Players join via cross-chain messages
3. Answers are verified with blockchain timestamps
4. Leaderboard syncs across all players

## For Judges: Testing the Submission

### Quick Test (5 minutes)

```bash
# 1. Start everything (first build takes 20-30 min)
docker compose up --build

# 2. Wait for this message in logs:
#    "🎉 QUIZ ARENA DEPLOYMENT COMPLETE 🎉"

# 3. Open browser to http://localhost:5173

# 4. Test cross-chain multiplayer:
#    - Tab 1: Create quiz (Host)
#    - Tab 2 (Incognito): Join quiz (Player)
#    - Play a question and verify scores sync
```

### Verify Blockchain Usage

```bash
# Check Application ID and Chain IDs
cat frontend/.env

# Query blockchain state via GraphQL
curl http://localhost:8081

# Verify cross-chain messaging in logs
docker logs quiz-arena | grep "cross-chain\|PlayerJoined\|AnswerSubmission"
```

### What to Look For

- ✅ **Real blockchain deployment**: No mock data, uses Linera SDK 0.15.8
- ✅ **Cross-chain messaging**: Host and player on different chains
- ✅ **Event streaming**: Real-time leaderboard updates
- ✅ **Microchain architecture**: Each player can have their own chain
- ✅ **GraphQL API**: Proper Linera service integration

## Stopping the Game

```bash
# Stop everything
docker compose down

# Clean restart
docker compose down -v
docker compose up --build
```

## Troubleshooting

### Game PIN not working

- Ensure both players are in the same browser mode
- Check that host hasn't started the game yet
- Try refreshing both tabs

### Timer not syncing

- This is expected in demo mode
- With Linera, timestamps are verified on-chain

### Leaderboard not updating

- Poll frequency is 1.5-2 seconds
- Wait a moment for sync
- Check browser console for errors

## Next Steps

- Read [DOCKER_SETUP.md](./DOCKER_SETUP.md) for detailed Docker info
- Check [README.md](./README.md) for architecture details
- Explore the GraphQL playground at http://localhost:8081
