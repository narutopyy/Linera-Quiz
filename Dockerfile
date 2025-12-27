# Quiz Arena - Docker Build
# For Linera Buildathon Submission

FROM rust:1.86.0 AS builder

# Install system dependencies
RUN apt-get update && apt-get install -y \
    curl \
    pkg-config \
    libssl-dev \
    protobuf-compiler \
    nodejs \
    npm \
    && rm -rf /var/lib/apt/lists/*

# Install WASM target
RUN rustup target add wasm32-unknown-unknown

# Install Linera CLI tools
RUN cargo install linera-service@0.15.8

# Set working directory
WORKDIR /build

# Copy project files
COPY . .

# Build WASM contracts
RUN cargo build --release --target wasm32-unknown-unknown

# Install frontend dependencies
WORKDIR /build/frontend
RUN npm install

# Back to main directory
WORKDIR /build

# Make run script executable
RUN chmod +x run.bash

# Expose ports
# 5173 - Frontend (Vite dev server)
# 8080 - Linera Faucet
# 8081 - Linera GraphQL Service
# 9001 - Linera Validator gRPC
# 13001 - Linera Validator Proxy
EXPOSE 5173 8080 8081 9001 13001

# Health check for frontend
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -f http://localhost:5173 || exit 1

# Run the deployment script
CMD ["./run.bash"]
