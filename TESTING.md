# Quiz Arena Multi-Player Testing Guide

## Current Deployment

- **App ID**: `12795627a939b49a11767b6123d21b1590569b8b47147ba22a2de970f10aaf85`
- **Chain 1 (Main)**: `4bd27557c39c8e44664bf3b6f3062c450009502f5c1e4c5f246ba24dd99cfb73`
- **Chain 2 (Available)**: `c06d149d39c688c9d4ab202dfa3dda2ec96b623963f067b12535e47ebbabb6c4`
- **Chain 3 (Available)**: `cc8d58f196b697b041f1f9a57fba5b563493e9274c66d588e67fc63bdc582b20`

## Option A: Same-Chain Multi-Player Testing (Recommended First)

This tests the multi-player functionality without cross-chain complexity.

### Setup:

**Tab 1 (Host) - Browser Console:**
```javascript
// Clear any previous settings
localStorage.clear()
// Reload the page
location.reload()
```

**Tab 2 (Player) - Browser Console:**
```javascript
// Clear any previous settings
localStorage.clear()
// Reload the page
location.reload()
```

### Test Flow:

1. **Tab 1**: Create a new quiz, note the PIN code
2. **Tab 2**: Join quiz using the PIN from Tab 1
3. Both tabs should show the player in the waiting room
4. **Tab 1**: Start the quiz
5. Both tabs should see the question and be able to answer

## Option B: True Cross-Chain Testing (Advanced)

For cross-chain testing, Chain 2 needs to have the quiz app deployed.

### Deploy to Chain 2:

```bash
cd /mnt/c/Users/prate/linera/linera-quiz-arena

# Set environment
export LINERA_WALLET=/tmp/.tmppctftZ/wallet_0.json
export LINERA_KEYSTORE=/tmp/.tmppctftZ/keystore_0.json
export LINERA_STORAGE=rocksdb:/tmp/.tmppctftZ/client_0.db

# Deploy app to Chain 2
linera --wallet $LINERA_WALLET --keystore $LINERA_KEYSTORE --storage $LINERA_STORAGE project publish-and-create . c06d149d39c688c9d4ab202dfa3dda2ec96b623963f067b12535e47ebbabb6c4 quiz
```

Then update Tab 2:

**Tab 2 (Player) - Browser Console:**
```javascript
// Use Chain 2
localStorage.setItem('chainId', 'c06d149d39c688c9d4ab202dfa3dda2ec96b623963f067b12535e47ebbabb6c4')
// Reload
location.reload()
```

## Debugging

### Check which chain the frontend is using:

Open browser console:
```javascript
console.log('Chain ID:', localStorage.getItem('chainId') || 'Using .env default')
```

### Check network requests:

1. Open DevTools → Network tab
2. Filter by "Fetch/XHR"
3. Look for requests to `http://localhost:8081/chains/...`
4. Verify the chain ID in the URL matches what you expect

### Common Issues:

1. **"Blob not found ChainDescription"** - The chain doesn't have the app deployed
2. **Player not showing** - Both tabs might be on different chains without cross-chain setup
3. **Different PIN codes** - Each tab created a separate quiz instead of joining

## Current Status

✅ App deployed to Chain 1
❌ App NOT deployed to Chain 2 or Chain 3

**Recommendation**: Start with Option A to verify multi-player works, then move to Option B for cross-chain testing.
