// Quiz Arena - Cross-Tab Sync for Demo Mode
// Uses BroadcastChannel + localStorage to sync state between browser tabs

export interface SharedQuizState {
    gamePin: string
    title: string
    status: 'Lobby' | 'WaitingForPlayers' | 'InProgress' | 'ShowingResults' | 'Finished'
    currentQuestion: number
    totalQuestions: number
    players: { name: string; avatar: string; score: number }[]
    questions: {
        text: string
        options: string[]
        correctAnswer: number
    }[]
    hostId: string
    startedAt?: number
    questionStartedAt?: number
}

type SyncMessageType =
    | { type: 'QUIZ_CREATED'; state: SharedQuizState }
    | { type: 'PLAYER_JOINED'; gamePin: string; player: { name: string; avatar: string } }
    | { type: 'GAME_STARTED'; gamePin: string; startedAt: number }
    | { type: 'QUESTION_STARTED'; gamePin: string; questionIndex: number; startedAt: number }
    | { type: 'ANSWER_SUBMITTED'; gamePin: string; playerName: string; answerIndex: number; correct: boolean; points: number }
    | { type: 'GAME_ENDED'; gamePin: string }
    | { type: 'REQUEST_STATE'; gamePin: string }
    | { type: 'STATE_RESPONSE'; state: SharedQuizState }

class QuizSyncManager {
    private channel: BroadcastChannel | null = null
    private hostId: string
    private listeners: Set<(state: SharedQuizState | null) => void> = new Set()
    private currentGamePin: string | null = null

    constructor() {
        this.hostId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
        this.initChannel()
        this.startPolling()
    }

    private initChannel() {
        if (typeof BroadcastChannel !== 'undefined') {
            this.channel = new BroadcastChannel('quiz-arena-sync')
            this.channel.onmessage = (event) => this.handleMessage(event.data)
        }
    }

    // Poll localStorage for changes (works across different browsers/incognito)
    private lastKnownState: string | null = null
    private startPolling() {
        setInterval(() => {
            if (!this.currentGamePin) return
            const stored = localStorage.getItem(`quiz-${this.currentGamePin}`)
            if (stored && stored !== this.lastKnownState) {
                this.lastKnownState = stored
                try {
                    const state = JSON.parse(stored) as SharedQuizState
                    console.log('[QuizSync] Poll detected change:', state.players.length, 'players')
                    this.notifyListeners(state)
                } catch (e) {
                    console.error('[QuizSync] Poll parse error:', e)
                }
            }
        }, 500) // Check every 500ms
    }

    private handleMessage(msg: SyncMessageType) {
        console.log('[QuizSync] Received:', msg.type)

        switch (msg.type) {
            case 'QUIZ_CREATED':
                // Store in localStorage
                localStorage.setItem(`quiz-${msg.state.gamePin}`, JSON.stringify(msg.state))
                this.notifyListeners(msg.state)
                break

            case 'PLAYER_JOINED':
                const joinedState = this.getState(msg.gamePin)
                if (joinedState) {
                    if (!joinedState.players.find(p => p.name === msg.player.name)) {
                        joinedState.players.push({ ...msg.player, score: 0 })
                        this.saveState(joinedState)
                        this.notifyListeners(joinedState)
                    }
                }
                break

            case 'GAME_STARTED':
                const startedState = this.getState(msg.gamePin)
                if (startedState) {
                    startedState.status = 'WaitingForPlayers'
                    startedState.startedAt = msg.startedAt
                    this.saveState(startedState)
                    this.notifyListeners(startedState)

                    // Auto-transition to InProgress after countdown
                    setTimeout(() => {
                        const state = this.getState(msg.gamePin)
                        if (state && state.status === 'WaitingForPlayers') {
                            state.status = 'InProgress'
                            state.questionStartedAt = Date.now()
                            this.saveState(state)
                            this.broadcast({ type: 'QUESTION_STARTED', gamePin: msg.gamePin, questionIndex: 0, startedAt: Date.now() })
                            this.notifyListeners(state)
                        }
                    }, 3500)
                }
                break

            case 'QUESTION_STARTED':
                const qState = this.getState(msg.gamePin)
                if (qState) {
                    qState.status = 'InProgress'
                    qState.currentQuestion = msg.questionIndex
                    qState.questionStartedAt = msg.startedAt
                    this.saveState(qState)
                    this.notifyListeners(qState)
                }
                break

            case 'ANSWER_SUBMITTED':
                const answerState = this.getState(msg.gamePin)
                if (answerState) {
                    const player = answerState.players.find(p => p.name === msg.playerName)
                    if (player) {
                        player.score += msg.points
                    }
                    this.saveState(answerState)
                    this.notifyListeners(answerState)
                }
                break

            case 'GAME_ENDED':
                const endedState = this.getState(msg.gamePin)
                if (endedState) {
                    endedState.status = 'Finished'
                    this.saveState(endedState)
                    this.notifyListeners(endedState)
                }
                break

            case 'REQUEST_STATE':
                const requestedState = this.getState(msg.gamePin)
                if (requestedState && requestedState.hostId === this.hostId) {
                    this.broadcast({ type: 'STATE_RESPONSE', state: requestedState })
                }
                break

            case 'STATE_RESPONSE':
                if (this.currentGamePin === msg.state.gamePin) {
                    this.saveState(msg.state)
                    this.notifyListeners(msg.state)
                }
                break
        }
    }

    private broadcast(msg: SyncMessageType) {
        if (this.channel) {
            this.channel.postMessage(msg)
        }
    }

    private saveState(state: SharedQuizState) {
        localStorage.setItem(`quiz-${state.gamePin}`, JSON.stringify(state))
    }

    getState(gamePin: string): SharedQuizState | null {
        const stored = localStorage.getItem(`quiz-${gamePin}`)
        if (stored) {
            try {
                return JSON.parse(stored)
            } catch {
                return null
            }
        }
        return null
    }

    private notifyListeners(state: SharedQuizState | null) {
        this.listeners.forEach(fn => fn(state))
    }

    // === Public API ===

    createQuiz(gamePin: string, title: string, questions: { text: string; options: string[]; correctAnswer: number }[]): SharedQuizState {
        const state: SharedQuizState = {
            gamePin,
            title,
            status: 'Lobby',
            currentQuestion: 0,
            totalQuestions: questions.length,
            // Use "Host" to match contract's player name for proper syncing
            players: [{ name: 'Host', avatar: '👑', score: 0 }],
            questions,
            hostId: this.hostId
        }
        this.currentGamePin = gamePin
        this.saveState(state)
        this.broadcast({ type: 'QUIZ_CREATED', state })
        return state
    }

    joinQuiz(gamePin: string, playerName: string, avatar: string): SharedQuizState | null {
        this.currentGamePin = gamePin

        // First try localStorage
        let state = this.getState(gamePin)

        if (!state) {
            // Request state from host
            this.broadcast({ type: 'REQUEST_STATE', gamePin })
            // Wait a bit and check again
            return null
        }

        // Add player if not already in
        if (!state.players.find(p => p.name === playerName)) {
            state.players.push({ name: playerName, avatar, score: 0 })
            this.saveState(state)
            this.broadcast({ type: 'PLAYER_JOINED', gamePin, player: { name: playerName, avatar } })
        }

        return state
    }

    startGame(gamePin: string) {
        const state = this.getState(gamePin)
        if (state) {
            state.status = 'WaitingForPlayers'
            state.startedAt = Date.now()
            this.saveState(state)
            this.broadcast({ type: 'GAME_STARTED', gamePin, startedAt: state.startedAt })
        }
    }

    nextQuestion(gamePin: string) {
        const state = this.getState(gamePin)
        if (state && state.currentQuestion < state.totalQuestions - 1) {
            state.currentQuestion++
            state.questionStartedAt = Date.now()
            this.saveState(state)
            this.broadcast({ type: 'QUESTION_STARTED', gamePin, questionIndex: state.currentQuestion, startedAt: state.questionStartedAt })
        } else if (state) {
            this.endGame(gamePin)
        }
    }

    submitAnswer(gamePin: string, playerName: string, answerIndex: number, correct: boolean, points: number) {
        this.broadcast({ type: 'ANSWER_SUBMITTED', gamePin, playerName, answerIndex, correct, points })

        const state = this.getState(gamePin)
        if (state) {
            const player = state.players.find(p => p.name === playerName)
            if (player) {
                player.score += points
                this.saveState(state)
            }
        }
    }

    endGame(gamePin: string) {
        const state = this.getState(gamePin)
        if (state) {
            state.status = 'Finished'
            this.saveState(state)
            this.broadcast({ type: 'GAME_ENDED', gamePin })
        }
    }

    subscribe(callback: (state: SharedQuizState | null) => void): () => void {
        this.listeners.add(callback)
        return () => this.listeners.delete(callback)
    }

    get isHost(): boolean {
        if (!this.currentGamePin) return false
        const state = this.getState(this.currentGamePin)
        return state?.hostId === this.hostId
    }

    getHostId(): string {
        return this.hostId
    }
}

export const quizSync = new QuizSyncManager()
