# Quiz Arena - Production Deployment Guide

## Overview

This guide explains the **faucet-based cross-chain deployment** strategy that ensures all chains share the same application ID, enabling proper cross-chain messaging.

## The Problem

Previous deployment approaches created different app IDs on different chains, breaking cross-chain communication:

```bash
# WRONG: Deploying to each chain separately
linera --chain CHAIN1 project publish-and-create .  # Creates APP_ID_1
linera --chain CHAIN2 project publish-and-create .  # Creates APP_ID_2 (different!)
# Result: Cross-chain messaging FAILS
```

## The Solution

The MicroCard pattern: Deploy once to a **wallet** (not individual chains), and all chains in that wallet automatically share the same app ID:

```bash
# CORRECT: Deploy to wallet once
linera --with-wallet 1 wallet init --faucet $FAUCET_URL
APP_ID=$(linera --with-wallet 1 project publish-and-create . quiz)

# Create multiple chains in same wallet
CHAIN1=$(linera --with-wallet 1 wallet request-chain --faucet $FAUCET_URL)
CHAIN2=$(linera --with-wallet 1 wallet request-chain --faucet $FAUCET_URL)
# Result: Both chains share APP_ID - cross-chain messaging WORKS!
```

## Quick Start

### 1. Deploy Production Environment

```bash
cd /mnt/c/Users/prate/linera/linera-quiz-arena
./deploy-production.sh
```

This script will:
- ✅ Start a local Linera network with faucet
- ✅ Initialize a wallet from the faucet
- ✅ Create 1 host chain + 3 player chains (all in same wallet)
- ✅ Deploy Quiz Arena app **once** to the wallet
- ✅ Configure frontend with host chain
- ✅ Start GraphQL service on port 8081
- ✅ Start frontend on port 5173
- ✅ Display cross-chain testing instructions

### 2. Verify Cross-Chain Setup

```bash
./verify-cross-chain.sh
```

This will confirm all chains share the same app ID.

### 3. Test Cross-Chain Messaging

Open your browser at `http://localhost:5173` and open the developer console.

#### Test from Host Chain (default)
Just use the app normally - it's already configured for the host chain.

#### Test from Player Chain
```javascript
// In browser console:
localStorage.setItem('chainId', 'PLAYER_CHAIN_ID_HERE')
location.reload()
```

Replace `PLAYER_CHAIN_ID_HERE` with one of the player chain IDs displayed after deployment.

#### Verify Cross-Chain Quiz Flow
1. Create a quiz from the **host chain**
2. Switch to a **player chain** (using localStorage as shown above)
3. Join the quiz
4. Switch to another **player chain**
5. Join the same quiz
6. All players should see each other - this proves cross-chain messaging works!

## Architecture

### Deployment Flow

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Start Network with Faucet                                │
│    linera net up --with-faucet                              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. Initialize Wallet from Faucet                            │
│    linera --with-wallet 1 wallet init --faucet $FAUCET_URL │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. Create Chains in Same Wallet                             │
│    HOST=$(linera --with-wallet 1 request-chain ...)         │
│    PLAYER1=$(linera --with-wallet 1 request-chain ...)      │
│    PLAYER2=$(linera --with-wallet 1 request-chain ...)      │
│    PLAYER3=$(linera --with-wallet 1 request-chain ...)      │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. Deploy App ONCE to Wallet (not to specific chain)        │
│    APP_ID=$(linera --with-wallet 1 publish-and-create ...)  │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. All Chains Automatically Share APP_ID                    │
│    ✓ HOST has APP_ID                                        │
│    ✓ PLAYER1 has APP_ID (same!)                             │
│    ✓ PLAYER2 has APP_ID (same!)                             │
│    ✓ PLAYER3 has APP_ID (same!)                             │
└─────────────────────────────────────────────────────────────┘
```

### Network Topology

```
┌──────────────────────────────────────────────────────────────┐
│ Linera Network (localhost:8080 - Faucet)                     │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │ Wallet 1                                                 │ │
│  │                                                          │ │
│  │  Application: quiz (APP_ID: abc123...)                  │ │
│  │                                                          │ │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │ │
│  │  │ Host Chain   │  │ Player Chain │  │ Player Chain │  │ │
│  │  │              │  │      1       │  │      2       │  │ │
│  │  │ (default)    │  │              │  │              │  │ │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  │ │
│  │                                                          │ │
│  │  ┌──────────────┐                                       │ │
│  │  │ Player Chain │                                       │ │
│  │  │      3       │                                       │ │
│  │  │              │                                       │ │
│  │  └──────────────┘                                       │ │
│  └─────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
         │                                    │
         │                                    │
         ▼                                    ▼
┌──────────────────┐              ┌────────────────────┐
│ GraphQL Service  │              │ Frontend (Vite)    │
│ localhost:8081   │◄─────────────│ localhost:5173     │
└──────────────────┘              └────────────────────┘
```

## Configuration Files

### `/mnt/c/Users/prate/linera/linera-quiz-arena/frontend/.env`

Generated automatically by `deploy-production.sh`:

```bash
# Application ID (shared across all chains)
VITE_APP_ID=abc123...

# Default host chain ID
VITE_CHAIN_ID=def456...

# GraphQL endpoint
VITE_GRAPHQL_ENDPOINT=http://localhost:8081
```

### Override Chain ID in Frontend

The frontend reads `chainId` from localStorage, allowing users to connect to different chains:

```javascript
// Switch to a specific chain
localStorage.setItem('chainId', 'PLAYER_CHAIN_ID')
location.reload()

// Clear override (use default from .env)
localStorage.removeItem('chainId')
location.reload()
```

## Troubleshooting

### Port Already in Use

```bash
# Find and kill processes on busy ports
lsof -ti:8080 | xargs kill
lsof -ti:8081 | xargs kill
lsof -ti:5173 | xargs kill
```

### Deployment Failed Mid-Script

The script automatically cleans up on failure. If you need to start fresh:

```bash
# Kill all linera processes
pkill -f linera

# Clean up ports
lsof -ti:8080,8081,5173 | xargs -r kill

# Remove wallet state (optional - fresh start)
rm -rf ~/.config/linera/wallet_1.json

# Try deployment again
./deploy-production.sh
```

### Cross-Chain Messaging Not Working

1. Verify all chains share the same app ID:
   ```bash
   ./verify-cross-chain.sh
   ```

2. Check that you're using the correct chain IDs (displayed after deployment)

3. Ensure localStorage is set correctly:
   ```javascript
   console.log(localStorage.getItem('chainId'))
   ```

4. Check GraphQL service is running:
   ```bash
   curl http://localhost:8081
   ```

### Frontend Not Loading

1. Check frontend logs:
   ```bash
   tail -f /tmp/frontend.log
   ```

2. Verify .env file exists:
   ```bash
   cat /mnt/c/Users/prate/linera/linera-quiz-arena/frontend/.env
   ```

3. Reinstall dependencies:
   ```bash
   cd /mnt/c/Users/prate/linera/linera-quiz-arena/frontend
   rm -rf node_modules package-lock.json
   npm install
   ```

## Production Deployment Checklist

- [ ] Deploy using `./deploy-production.sh`
- [ ] Verify all chains share same app ID: `./verify-cross-chain.sh`
- [ ] Test quiz creation from host chain
- [ ] Test joining from at least 2 different player chains
- [ ] Verify cross-chain messages are received
- [ ] Check all players see each other in quiz
- [ ] Monitor GraphQL service: `tail -f /tmp/graphql-service.log`
- [ ] Monitor frontend: `tail -f /tmp/frontend.log`

## Reference

This deployment strategy is based on the MicroCard test pattern:
- Reference file: `/mnt/c/Users/prate/Downloads/microcard-master/tests/test_run_multi_node.sh`
- Key lines: 103, 303, 329

## Scripts

| Script | Purpose |
|--------|---------|
| `deploy-production.sh` | Full deployment with faucet-based wallet setup |
| `verify-cross-chain.sh` | Verify all chains share same app ID |

## Support

For issues or questions:
1. Check logs in `/tmp/` directory
2. Run verification script
3. Review this documentation
4. Check Linera documentation: https://linera.dev

## License

Same as Quiz Arena project license.
