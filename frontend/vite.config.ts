import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
    plugins: [react()],
    server: {
        port: 5173,
        host: true,
        proxy: {
            // Proxy to Linera Faucet
            '/faucet': {
                target: 'http://localhost:8080',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/faucet/, '')
            },
            // Proxy to Linera GraphQL Service
            '/graphql': {
                target: 'http://localhost:9001',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/graphql/, '')
            }
        }
    }
})
