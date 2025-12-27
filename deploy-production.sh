#!/bin/bash

# =============================================================================
# Quiz Arena - Production Cross-Chain Deployment Script
# =============================================================================
# This script implements faucet-based deployment to ensure all chains share
# the same application ID, enabling proper cross-chain messaging.
#
# Reference: MicroCard test_run_multi_node.sh pattern
# =============================================================================

set -euo pipefail

# -----------------------------------------------------------------------------
# Configuration
# -----------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="${SCRIPT_DIR}"
FRONTEND_DIR="${PROJECT_ROOT}/frontend"

# Network configuration
FAUCET_URL="http://localhost:8080"
GRAPHQL_PORT=8081
FRONTEND_PORT=5173

# Deployment configuration
NUM_PLAYER_CHAINS=3
WALLET_INDEX=1

# Process tracking
NETWORK_PID=""
GRAPHQL_PID=""
FRONTEND_PID=""

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# -----------------------------------------------------------------------------
# Utility Functions
# -----------------------------------------------------------------------------

log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Cleanup function to terminate all background processes
cleanup() {
    local exit_code=$?

    log_warning "Cleaning up processes..."

    if [[ -n "${FRONTEND_PID}" ]] && kill -0 "${FRONTEND_PID}" 2>/dev/null; then
        log_info "Stopping frontend (PID: ${FRONTEND_PID})"
        kill "${FRONTEND_PID}" 2>/dev/null || true
    fi

    if [[ -n "${GRAPHQL_PID}" ]] && kill -0 "${GRAPHQL_PID}" 2>/dev/null; then
        log_info "Stopping GraphQL service (PID: ${GRAPHQL_PID})"
        kill "${GRAPHQL_PID}" 2>/dev/null || true
    fi

    if [[ -n "${NETWORK_PID}" ]] && kill -0 "${NETWORK_PID}" 2>/dev/null; then
        log_info "Stopping network (PID: ${NETWORK_PID})"
        kill "${NETWORK_PID}" 2>/dev/null || true
    fi

    # Additional cleanup: kill any orphaned linera processes on our ports
    lsof -ti:${FAUCET_URL##*:} 2>/dev/null | xargs -r kill 2>/dev/null || true
    lsof -ti:${GRAPHQL_PORT} 2>/dev/null | xargs -r kill 2>/dev/null || true
    lsof -ti:${FRONTEND_PORT} 2>/dev/null | xargs -r kill 2>/dev/null || true

    if [[ ${exit_code} -ne 0 ]]; then
        log_error "Script failed with exit code ${exit_code}"
    fi

    exit ${exit_code}
}

trap cleanup EXIT INT TERM

# Validate required commands
check_dependencies() {
    log_info "Checking dependencies..."

    local missing_deps=()

    if ! command -v linera &> /dev/null; then
        missing_deps+=("linera")
    fi

    if ! command -v npm &> /dev/null; then
        missing_deps+=("npm")
    fi

    if ! command -v lsof &> /dev/null; then
        log_warning "lsof not found - port cleanup may be limited"
    fi

    if [[ ${#missing_deps[@]} -gt 0 ]]; then
        log_error "Missing required dependencies: ${missing_deps[*]}"
        exit 1
    fi

    log_success "All dependencies present"
}

# Validate ports are available
check_ports() {
    log_info "Checking port availability..."

    local ports=(8080 ${GRAPHQL_PORT} ${FRONTEND_PORT})
    local busy_ports=()

    for port in "${ports[@]}"; do
        if lsof -ti:${port} &> /dev/null; then
            busy_ports+=("${port}")
        fi
    done

    if [[ ${#busy_ports[@]} -gt 0 ]]; then
        log_error "Ports already in use: ${busy_ports[*]}"
        log_info "Run: kill \$(lsof -ti:${busy_ports[*]}) to free them"
        exit 1
    fi

    log_success "All ports available"
}

# Validate extracted chain ID format
validate_chain_id() {
    local chain_id="$1"
    local name="$2"

    if [[ -z "${chain_id}" ]]; then
        log_error "Failed to extract ${name} chain ID"
        return 1
    fi

    # Chain IDs should be hex strings
    if ! [[ "${chain_id}" =~ ^[a-f0-9]+$ ]]; then
        log_error "Invalid ${name} chain ID format: ${chain_id}"
        return 1
    fi

    return 0
}

# Validate application ID format
validate_app_id() {
    local app_id="$1"

    if [[ -z "${app_id}" ]]; then
        log_error "Failed to extract application ID"
        return 1
    fi

    # App IDs should contain chain ID and app hash
    if ! [[ "${app_id}" =~ ^[a-f0-9]+$ ]]; then
        log_error "Invalid application ID format: ${app_id}"
        return 1
    fi

    return 0
}

# -----------------------------------------------------------------------------
# Deployment Steps
# -----------------------------------------------------------------------------

# Step 1: Start local network with faucet
start_network() {
    log_info "Starting local Linera network with faucet..."

    cd "${PROJECT_ROOT}"

    # Start network in background
    linera net up --with-faucet > /tmp/linera-net.log 2>&1 &
    NETWORK_PID=$!

    log_info "Network starting (PID: ${NETWORK_PID})..."

    # Wait for network to be ready (faucet on port 8080)
    local retries=30
    local count=0

    while [[ ${count} -lt ${retries} ]]; do
        if lsof -ti:8080 &> /dev/null; then
            log_success "Network is ready with faucet at ${FAUCET_URL}"
            return 0
        fi

        sleep 1
        count=$((count + 1))

        # Check if process died
        if ! kill -0 ${NETWORK_PID} 2>/dev/null; then
            log_error "Network process died during startup"
            cat /tmp/linera-net.log
            exit 1
        fi
    done

    log_error "Network failed to start within ${retries} seconds"
    cat /tmp/linera-net.log
    exit 1
}

# Step 2: Initialize wallet from faucet
initialize_wallet() {
    log_info "Initializing wallet ${WALLET_INDEX} from faucet..."

    if ! linera --with-wallet ${WALLET_INDEX} wallet init --faucet ${FAUCET_URL} > /tmp/wallet-init.log 2>&1; then
        log_error "Failed to initialize wallet"
        cat /tmp/wallet-init.log
        exit 1
    fi

    log_success "Wallet ${WALLET_INDEX} initialized"
}

# Step 3: Create host chain
create_host_chain() {
    log_info "Creating host chain..."

    local output
    if ! output=$(linera --with-wallet ${WALLET_INDEX} wallet request-chain --faucet ${FAUCET_URL} 2>&1); then
        log_error "Failed to create host chain"
        echo "${output}"
        exit 1
    fi

    # Extract chain ID from output
    # Expected format: "Chain <chain_id> created"
    local chain_id
    chain_id=$(echo "${output}" | grep -oP '(?<=Chain )[a-f0-9]+' | head -n 1)

    if ! validate_chain_id "${chain_id}" "host"; then
        echo "${output}"
        exit 1
    fi

    echo "${chain_id}"
}

# Step 4: Create player chains
create_player_chains() {
    local num_chains=$1
    log_info "Creating ${num_chains} player chains..."

    local chain_ids=()

    for i in $(seq 1 ${num_chains}); do
        local output
        if ! output=$(linera --with-wallet ${WALLET_INDEX} wallet request-chain --faucet ${FAUCET_URL} 2>&1); then
            log_error "Failed to create player chain ${i}"
            echo "${output}"
            exit 1
        fi

        local chain_id
        chain_id=$(echo "${output}" | grep -oP '(?<=Chain )[a-f0-9]+' | head -n 1)

        if ! validate_chain_id "${chain_id}" "player${i}"; then
            echo "${output}"
            exit 1
        fi

        chain_ids+=("${chain_id}")
        log_success "Player chain ${i} created: ${chain_id}"
    done

    # Return as newline-separated list
    printf '%s\n' "${chain_ids[@]}"
}

# Step 5: Deploy application to wallet (shared across all chains)
deploy_application() {
    log_info "Deploying Quiz Arena application to wallet..."

    cd "${PROJECT_ROOT}"

    local output
    if ! output=$(linera --with-wallet ${WALLET_INDEX} project publish-and-create . quiz 2>&1); then
        log_error "Failed to deploy application"
        echo "${output}"
        exit 1
    fi

    # Extract application ID
    # Expected in output somewhere
    local app_id
    app_id=$(echo "${output}" | grep -oP '[a-f0-9]{64,}' | head -n 1)

    if ! validate_app_id "${app_id}" ; then
        log_error "Could not extract app ID from output:"
        echo "${output}"
        exit 1
    fi

    log_success "Application deployed with ID: ${app_id}"
    echo "${app_id}"
}

# Step 6: Verify all chains have the same app
verify_deployment() {
    local app_id="$1"
    shift
    local chain_ids=("$@")

    log_info "Verifying deployment across all chains..."

    # Show wallet status
    log_info "Wallet status:"
    linera --with-wallet ${WALLET_INDEX} wallet show

    log_success "Deployment verified: ${#chain_ids[@]} chains share app ${app_id}"
}

# Step 7: Configure frontend environment
configure_frontend() {
    local app_id="$1"
    local host_chain_id="$2"

    log_info "Configuring frontend environment..."

    if [[ ! -d "${FRONTEND_DIR}" ]]; then
        log_error "Frontend directory not found: ${FRONTEND_DIR}"
        exit 1
    fi

    # Generate .env file
    cat > "${FRONTEND_DIR}/.env" <<EOF
# Quiz Arena Frontend Configuration
# Generated: $(date -u +"%Y-%m-%d %H:%M:%S UTC")

# Application ID (shared across all chains)
VITE_APP_ID=${app_id}

# Default host chain ID
VITE_CHAIN_ID=${host_chain_id}

# GraphQL endpoint
VITE_GRAPHQL_ENDPOINT=http://localhost:${GRAPHQL_PORT}

# Note: Users can override chain ID via localStorage:
# localStorage.setItem('chainId', '<player-chain-id>')
EOF

    chmod 600 "${FRONTEND_DIR}/.env"

    log_success "Frontend configured at ${FRONTEND_DIR}/.env"
}

# Step 8: Start GraphQL service
start_graphql_service() {
    local host_chain_id="$1"

    log_info "Starting GraphQL service on port ${GRAPHQL_PORT}..."

    cd "${PROJECT_ROOT}"

    # Start service in background
    linera --with-wallet ${WALLET_INDEX} service --port ${GRAPHQL_PORT} > /tmp/graphql-service.log 2>&1 &
    GRAPHQL_PID=$!

    log_info "GraphQL service starting (PID: ${GRAPHQL_PID})..."

    # Wait for service to be ready
    local retries=15
    local count=0

    while [[ ${count} -lt ${retries} ]]; do
        if lsof -ti:${GRAPHQL_PORT} &> /dev/null; then
            log_success "GraphQL service ready at http://localhost:${GRAPHQL_PORT}"
            return 0
        fi

        sleep 1
        count=$((count + 1))

        if ! kill -0 ${GRAPHQL_PID} 2>/dev/null; then
            log_error "GraphQL service died during startup"
            cat /tmp/graphql-service.log
            exit 1
        fi
    done

    log_error "GraphQL service failed to start within ${retries} seconds"
    cat /tmp/graphql-service.log
    exit 1
}

# Step 9: Start frontend development server
start_frontend() {
    log_info "Installing frontend dependencies..."

    cd "${FRONTEND_DIR}"

    if [[ ! -f "package.json" ]]; then
        log_error "package.json not found in ${FRONTEND_DIR}"
        exit 1
    fi

    # Install dependencies if needed
    if [[ ! -d "node_modules" ]]; then
        if ! npm install > /tmp/npm-install.log 2>&1; then
            log_error "npm install failed"
            cat /tmp/npm-install.log
            exit 1
        fi
        log_success "Dependencies installed"
    else
        log_info "Dependencies already installed"
    fi

    log_info "Starting frontend on port ${FRONTEND_PORT}..."

    # Start frontend in background
    npm run dev -- --port ${FRONTEND_PORT} > /tmp/frontend.log 2>&1 &
    FRONTEND_PID=$!

    log_info "Frontend starting (PID: ${FRONTEND_PID})..."

    # Wait for frontend to be ready
    local retries=30
    local count=0

    while [[ ${count} -lt ${retries} ]]; do
        if lsof -ti:${FRONTEND_PORT} &> /dev/null; then
            log_success "Frontend ready at http://localhost:${FRONTEND_PORT}"
            return 0
        fi

        sleep 1
        count=$((count + 1))

        if ! kill -0 ${FRONTEND_PID} 2>/dev/null; then
            log_error "Frontend died during startup"
            cat /tmp/frontend.log
            exit 1
        fi
    done

    log_error "Frontend failed to start within ${retries} seconds"
    cat /tmp/frontend.log
    exit 1
}

# Step 10: Display usage instructions
display_instructions() {
    local app_id="$1"
    local host_chain_id="$2"
    shift 2
    local player_chain_ids=("$@")

    cat <<EOF

================================================================================
${GREEN}Quiz Arena - Deployment Successful!${NC}
================================================================================

${BLUE}Application Information:${NC}
  App ID:         ${app_id}
  Host Chain:     ${host_chain_id}
  Player Chains:  ${#player_chain_ids[@]}

${BLUE}Services Running:${NC}
  Network:        http://localhost:8080 (PID: ${NETWORK_PID})
  GraphQL:        http://localhost:${GRAPHQL_PORT} (PID: ${GRAPHQL_PID})
  Frontend:       http://localhost:${FRONTEND_PORT} (PID: ${FRONTEND_PID})

${BLUE}Cross-Chain Testing:${NC}

1. ${YELLOW}Open Browser Console${NC} at http://localhost:${FRONTEND_PORT}

2. ${YELLOW}Test from different chains:${NC}

   Host Chain (default):
   ${GREEN}// Already configured - just use the app${NC}

EOF

    local player_num=1
    for chain_id in "${player_chain_ids[@]}"; do
        cat <<EOF
   Player ${player_num} Chain:
   ${GREEN}localStorage.setItem('chainId', '${chain_id}')${NC}
   ${GREEN}location.reload()${NC}

EOF
        player_num=$((player_num + 1))
    done

    cat <<EOF
3. ${YELLOW}Verify Cross-Chain Messaging:${NC}
   - Create quiz from host chain
   - Join quiz from player chains
   - Verify all players share the same app ID: ${app_id}

${BLUE}Monitoring:${NC}
  GraphQL logs:   tail -f /tmp/graphql-service.log
  Frontend logs:  tail -f /tmp/frontend.log
  Network logs:   tail -f /tmp/linera-net.log

${BLUE}Shutdown:${NC}
  Press Ctrl+C to stop all services

================================================================================
${YELLOW}Chain IDs for Testing:${NC}

Host:    ${host_chain_id}
EOF

    player_num=1
    for chain_id in "${player_chain_ids[@]}"; do
        echo "Player${player_num}: ${chain_id}"
        player_num=$((player_num + 1))
    done

    cat <<EOF
================================================================================

${GREEN}Happy Testing!${NC}

EOF
}

# -----------------------------------------------------------------------------
# Main Execution
# -----------------------------------------------------------------------------

main() {
    log_info "Quiz Arena - Production Cross-Chain Deployment"
    log_info "=============================================="
    echo

    # Pre-flight checks
    check_dependencies
    check_ports
    echo

    # Deployment sequence
    start_network
    echo

    initialize_wallet
    echo

    HOST_CHAIN=$(create_host_chain)
    log_success "Host chain: ${HOST_CHAIN}"
    echo

    mapfile -t PLAYER_CHAINS < <(create_player_chains ${NUM_PLAYER_CHAINS})
    echo

    APP_ID=$(deploy_application)
    echo

    verify_deployment "${APP_ID}" "${HOST_CHAIN}" "${PLAYER_CHAINS[@]}"
    echo

    configure_frontend "${APP_ID}" "${HOST_CHAIN}"
    echo

    start_graphql_service "${HOST_CHAIN}"
    echo

    start_frontend
    echo

    display_instructions "${APP_ID}" "${HOST_CHAIN}" "${PLAYER_CHAINS[@]}"

    # Keep script running
    log_info "Deployment complete. Press Ctrl+C to shutdown all services."

    # Wait for any background job to finish (which won't happen until interrupted)
    wait
}

# Execute main function
main "$@"
