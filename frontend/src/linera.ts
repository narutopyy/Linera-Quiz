// Quiz Arena - Linera Client
// Real GraphQL integration with local Linera network

export interface LineraConfig {
    serviceUrl: string
    faucetUrl: string
    hostChainId: string
    playerChainId: string
    quizAppId: string
    networkMode: 'local' | 'testnet' | 'demo'
}

// Get configuration from environment variables with localStorage override for cross-chain testing
export function getLineraConfig(): LineraConfig {
    // Allow localStorage to override chain ID for cross-chain testing
    const localStorageChainId = typeof window !== 'undefined'
        ? localStorage.getItem('chainId')
        : null

    const chainId = localStorageChainId || import.meta.env.VITE_HOST_CHAIN_ID || ''

    return {
        serviceUrl: import.meta.env.VITE_SERVICE_URL || 'http://localhost:9001',
        faucetUrl: import.meta.env.VITE_FAUCET_URL || 'http://localhost:8080',
        hostChainId: chainId,
        playerChainId: chainId, // Use same chain for player operations
        quizAppId: import.meta.env.VITE_QUIZ_APP_ID || '',
        networkMode: (import.meta.env.VITE_NETWORK_MODE as 'local' | 'testnet' | 'demo') || 'demo'
    }
}

// Check if we're in demo mode (no real blockchain connection)
export function isDemoMode(): boolean {
    const config = getLineraConfig()
    // Demo mode is enabled when config is missing (for standalone frontend testing)
    // When running with Docker/Linera, .env will have all values set
    if (!config.quizAppId || !config.hostChainId) {
        console.log('[Linera] Running in DEMO mode (no chain config)')
        return true
    }
    console.log('[Linera] Running in LIVE mode - connected to chain:', config.hostChainId.slice(0, 12) + '...')
    return false
}

// Validate configuration for non-demo modes
export function validateConfig(): { valid: boolean; errors: string[] } {
    const config = getLineraConfig()
    const errors: string[] = []

    if (config.networkMode !== 'demo') {
        if (!config.quizAppId) {
            errors.push('VITE_QUIZ_APP_ID is required for local/testnet mode')
        }
        if (!config.hostChainId) {
            errors.push('VITE_HOST_CHAIN_ID is required for local/testnet mode')
        }
        if (!config.serviceUrl.includes('localhost') && config.networkMode === 'local') {
            errors.push('VITE_SERVICE_URL must point to localhost in local mode')
        }
    }

    return {
        valid: errors.length === 0,
        errors
    }
}

// Build GraphQL endpoint URL for an application
export function getGraphQLEndpoint(chainId: string, appId: string): string {
    const config = getLineraConfig()
    return `${config.serviceUrl}/chains/${chainId}/applications/${appId}`
}

// GraphQL query helper
export async function queryGraphQL<T>(
    chainId: string,
    appId: string,
    query: string,
    variables?: Record<string, unknown>
): Promise<T> {
    const endpoint = getGraphQLEndpoint(chainId, appId)

    console.log('[Linera] Query endpoint:', endpoint)
    console.log('[Linera] Query:', query)

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            query,
            variables
        })
    })

    if (!response.ok) {
        const text = await response.text()
        console.error('[Linera] Response error:', text)
        throw new Error(`GraphQL request failed: ${response.status}`)
    }

    const result = await response.json()

    if (result.errors) {
        console.error('[Linera] GraphQL errors:', result.errors)
        throw new Error(`GraphQL error: ${result.errors[0].message}`)
    }

    return result.data
}

// ============================================================================
// QUIZ QUERIES
// ============================================================================

export const QUIZ_QUERIES = {
    // Get quiz summary with full details
    getQuiz: `
        query GetQuiz {
            quiz {
                title
                status
                playerCount
                currentQuestion
                totalQuestions
                leaderboard {
                    rank
                    name
                    score
                }
            }
        }
    `,

    // Get current question (for players) - returns the active question from host
    getCurrentQuestion: `
        query GetCurrentQuestion {
            currentQuestion {
                index
                text
                options
                timeLimitSecs
            }
        }
    `,

    // Get full quiz state including current question index
    getQuizWithQuestion: `
        query GetQuizWithQuestion {
            quiz {
                title
                status
                playerCount
                currentQuestion
                totalQuestions
                leaderboard {
                    rank
                    name
                    score
                }
            }
            currentQuestion {
                index
                text
                options
                timeLimitSecs
            }
        }
    `,

    // Get leaderboard
    getLeaderboard: `
        query GetLeaderboard {
            leaderboard {
                rank
                name
                score
            }
        }
    `,

    // Get status
    getStatus: `
        query GetStatus {
            status
            playerCount
        }
    `,

    // Get players list
    getPlayers: `
        query GetPlayers {
            players {
                rank
                name
                score
            }
        }
    `,

    // Get activity feed (last 20 actions from all players)
    getActivityFeed: `
        query GetActivityFeed {
            activityFeed {
                id
                playerName
                isCorrect
                points
                responseTimeMs
                streak
            }
        }
    `,

    // Get player's current question (for cross-chain player polling)
    getMyCurrentQuestion: `
        query GetMyCurrentQuestion {
            myCurrentQuestion {
                index
                text
                options
                timeLimitSecs
            }
        }
    `
}

// ============================================================================
// QUIZ MUTATIONS (Operations via GraphQL mutation syntax)
// ============================================================================

// In Linera, operations are sent through mutations on the application endpoint
// The mutation names match the Operation enum variants (camelCase)

export const QUIZ_MUTATIONS = {
    // Create a new quiz (host operation)
    createQuiz: `
        mutation CreateQuiz($title: String!, $questions: [QuestionInputGQL!]!) {
            createQuiz(title: $title, questions: $questions)
        }
    `,

    // Start the quiz
    startQuiz: `
        mutation StartQuiz {
            startQuiz
        }
    `,

    // Join quiz as player
    joinQuiz: `
        mutation JoinQuiz($hostChain: String!, $playerName: String!) {
            joinQuiz(hostChain: $hostChain, playerName: $playerName)
        }
    `,

    // Submit answer
    submitAnswer: `
        mutation SubmitAnswer($answerIndex: Int!, $playerName: String) {
            submitAnswer(answerIndex: $answerIndex, playerName: $playerName)
        }
    `,

    // Next question
    nextQuestion: `
        mutation NextQuestion {
            nextQuestion
        }
    `,

    // End quiz
    endQuiz: `
        mutation EndQuiz {
            endQuiz
        }
    `
}

// ============================================================================
// LINERA API HELPER
// ============================================================================

export class LineraQuizAPI {
    private config: LineraConfig

    constructor() {
        this.config = getLineraConfig()
    }

    get isDemo(): boolean {
        return isDemoMode()
    }

    get chainId(): string {
        return this.config.hostChainId
    }

    get appId(): string {
        return this.config.quizAppId
    }

    // Get quiz state
    async getQuiz() {
        if (this.isDemo) return null

        try {
            const data = await queryGraphQL<{ quiz: QuizSummary }>(
                this.chainId,
                this.appId,
                QUIZ_QUERIES.getQuiz
            )
            return data.quiz
        } catch (error) {
            console.error('Failed to get quiz:', error)
            return null
        }
    }

    // Get current question
    async getCurrentQuestion() {
        if (this.isDemo) return null

        try {
            const data = await queryGraphQL<{ currentQuestion: QuestionPublic | null }>(
                this.chainId,
                this.appId,
                QUIZ_QUERIES.getCurrentQuestion
            )
            return data.currentQuestion
        } catch (error) {
            console.error('Failed to get current question:', error)
            return null
        }
    }

    // Get player's current question (for cross-chain players)
    async getMyCurrentQuestion() {
        if (this.isDemo) return null

        try {
            const data = await queryGraphQL<{ myCurrentQuestion: QuestionPublic | null }>(
                this.chainId,
                this.appId,
                QUIZ_QUERIES.getMyCurrentQuestion
            )
            return data.myCurrentQuestion
        } catch (error) {
            console.error('Failed to get my current question:', error)
            return null
        }
    }

    // Get full quiz state with current question in one call (more efficient)
    async getQuizWithQuestion(): Promise<{ quiz: QuizSummary | null; currentQuestion: QuestionPublic | null }> {
        if (this.isDemo) return { quiz: null, currentQuestion: null }

        try {
            const data = await queryGraphQL<{ quiz: QuizSummary; currentQuestion: QuestionPublic | null }>(
                this.chainId,
                this.appId,
                QUIZ_QUERIES.getQuizWithQuestion
            )
            return { quiz: data.quiz, currentQuestion: data.currentQuestion }
        } catch (error) {
            console.error('Failed to get quiz with question:', error)
            return { quiz: null, currentQuestion: null }
        }
    }

    // Get leaderboard
    async getLeaderboard() {
        if (this.isDemo) return []

        try {
            const data = await queryGraphQL<{ leaderboard: LeaderboardEntry[] }>(
                this.chainId,
                this.appId,
                QUIZ_QUERIES.getLeaderboard
            )
            return data.leaderboard
        } catch (error) {
            console.error('Failed to get leaderboard:', error)
            return []
        }
    }

    // Get activity feed (last 20 actions from all players)
    async getActivityFeed(): Promise<ActivityEntry[]> {
        if (this.isDemo) return []

        try {
            const data = await queryGraphQL<{ activityFeed: ActivityEntry[] }>(
                this.chainId,
                this.appId,
                QUIZ_QUERIES.getActivityFeed
            )
            return data.activityFeed || []
        } catch (error) {
            console.error('Failed to get activity feed:', error)
            return []
        }
    }

    // Create quiz (host)
    async createQuiz(title: string, questions: QuestionInput[]) {
        if (this.isDemo) {
            console.log('Demo mode: createQuiz', { title, questions })
            return true
        }

        try {
            // For Linera, operations are sent as JSON to the chains endpoint
            // Format: POST /chains/{chain_id}/applications/{app_id}
            // Body: { "query": "mutation { ... }" }

            console.log('[Linera] Creating quiz:', title, 'with', questions.length, 'questions')

            await queryGraphQL(
                this.chainId,
                this.appId,
                QUIZ_MUTATIONS.createQuiz,
                {
                    title,
                    questions: questions.map(q => ({
                        text: q.text,
                        options: q.options,
                        correctIndex: q.correctIndex,
                        timeLimitSecs: q.timeLimitSecs
                    }))
                }
            )
            return true
        } catch (error) {
            console.error('Failed to create quiz:', error)
            return false
        }
    }

    // Start quiz (host)
    async startQuiz() {
        if (this.isDemo) return true

        try {
            await queryGraphQL(
                this.chainId,
                this.appId,
                QUIZ_MUTATIONS.startQuiz
            )
            return true
        } catch (error) {
            console.error('Failed to start quiz:', error)
            return false
        }
    }

    // Join quiz (player)
    async joinQuiz(hostChain: string, playerName: string) {
        if (this.isDemo) {
            console.log('Demo mode: joinQuiz', { hostChain, playerName })
            return true
        }

        try {
            console.log('[Linera] Joining quiz on chain:', hostChain, 'as', playerName)

            await queryGraphQL(
                this.config.playerChainId || this.chainId,
                this.appId,
                QUIZ_MUTATIONS.joinQuiz,
                { hostChain, playerName }
            )
            return true
        } catch (error) {
            console.error('Failed to join quiz:', error)
            return false
        }
    }

    // Submit answer
    async submitAnswer(answerIndex: number, playerName?: string) {
        if (this.isDemo) return true

        try {
            await queryGraphQL(
                this.config.playerChainId || this.chainId,
                this.appId,
                QUIZ_MUTATIONS.submitAnswer,
                { answerIndex, playerName: playerName || null }
            )
            return true
        } catch (error) {
            console.error('Failed to submit answer:', error)
            return false
        }
    }

    // Next question (host)
    async nextQuestion() {
        if (this.isDemo) return true

        try {
            await queryGraphQL(
                this.chainId,
                this.appId,
                QUIZ_MUTATIONS.nextQuestion
            )
            return true
        } catch (error) {
            console.error('Failed to go to next question:', error)
            return false
        }
    }

    // End quiz (host)
    async endQuiz() {
        if (this.isDemo) return true

        try {
            await queryGraphQL(
                this.chainId,
                this.appId,
                QUIZ_MUTATIONS.endQuiz
            )
            return true
        } catch (error) {
            console.error('Failed to end quiz:', error)
            return false
        }
    }

    // Poll for updates
    async pollState(callback: (state: QuizSummary | null) => void, intervalMs: number = 1000) {
        const poll = async () => {
            const quiz = await this.getQuiz()
            callback(quiz)
        }

        await poll()
        const intervalId = setInterval(poll, intervalMs)

        return () => clearInterval(intervalId)
    }
}

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export interface QuizSummary {
    title: string
    // Rust enum serializes as PascalCase via async-graphql
    status: 'WaitingForPlayers' | 'InProgress' | 'ShowingResults' | 'Finished'
    playerCount: number
    currentQuestion: number
    totalQuestions: number
    leaderboard: LeaderboardEntry[]
}

export interface QuestionPublic {
    index: number
    text: string
    options: string[]
    timeLimitSecs: number
}

export interface LeaderboardEntry {
    rank: number
    name: string
    score: number
}

export interface QuestionInput {
    text: string
    options: string[]
    correctIndex: number
    timeLimitSecs: number
}

export interface ActivityEntry {
    id: number
    playerName: string
    isCorrect: boolean
    points: number
    responseTimeMs: number
    streak: number
}

// Export singleton instance
export const lineraApi = new LineraQuizAPI()
