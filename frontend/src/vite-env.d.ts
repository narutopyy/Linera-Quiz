/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_NETWORK_MODE: string
    readonly VITE_SERVICE_URL: string
    readonly VITE_FAUCET_URL: string
    readonly VITE_HOST_CHAIN_ID: string
    readonly VITE_PLAYER_CHAIN_ID: string
    readonly VITE_QUIZ_APP_ID: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
