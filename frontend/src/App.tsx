import { useState, useEffect, useCallback, useRef } from 'react'
import { lineraApi, isDemoMode, getLineraConfig, QuestionInput } from './linera'
import { sounds } from './sounds'
import { confetti } from './confetti'
import { quizSync } from './sync'

// Player avatars
const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🦄', '🐙', '🦋', '🐬', '🦅', '🐺']
const generateGamePin = () => Math.floor(100000 + Math.random() * 900000).toString()

// Tutorial steps
const TUTORIAL_STEPS = [
    { icon: '🎮', title: 'Welcome to Quiz Arena!', desc: 'Real-time multiplayer trivia powered by Linera blockchain. Answer fast for more points!' },
    { icon: '📝', title: 'Create or Join', desc: 'Create a quiz to host, or join with a 6-digit PIN. Share the PIN with friends!' },
    { icon: '⚡', title: 'Speed Matters', desc: 'Faster answers earn more points (100-500). Build streaks for bonus points!' },
    { icon: '🏆', title: 'Climb the Leaderboard', desc: 'Compete in real-time. Top 3 players get podium spots at the end!' }
]

// Loading Spinner Component
function LoadingSpinner({ size = 'normal', text }: { size?: 'normal' | 'large', text?: string }) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            <div className={`loading-spinner ${size === 'large' ? 'large' : ''}`} />
            {text && <span className="loading-text">{text}</span>}
        </div>
    )
}

// Loading Overlay
function LoadingOverlay({ text }: { text: string }) {
    return (
        <div className="loading-overlay">
            <LoadingSpinner size="large" text={text} />
        </div>
    )
}

// Error Message Component
function ErrorMessage({ message, onDismiss }: { message: string, onDismiss: () => void }) {
    return (
        <div className="error-message">
            <span className="error-icon">⚠️</span>
            <span className="error-text">{message}</span>
            <button className="error-dismiss" onClick={onDismiss}>✕</button>
        </div>
    )
}

// Tutorial Component
function Tutorial({ onComplete }: { onComplete: () => void }) {
    const [step, setStep] = useState(0)

    return (
        <div className="tutorial-overlay">
            <div className="tutorial-card">
                <div className="tutorial-step">
                    <div className="tutorial-step-icon">{TUTORIAL_STEPS[step].icon}</div>
                    <div className="tutorial-step-title">{TUTORIAL_STEPS[step].title}</div>
                    <div className="tutorial-step-desc">{TUTORIAL_STEPS[step].desc}</div>
                </div>
                <div className="tutorial-progress">
                    {TUTORIAL_STEPS.map((_, idx) => (
                        <div key={idx} className={`tutorial-dot ${idx === step ? 'active' : ''}`} />
                    ))}
                </div>
                <div className="tutorial-buttons">
                    <button className="btn-skip" onClick={onComplete}>Skip</button>
                    {step < TUTORIAL_STEPS.length - 1 ? (
                        <button className="btn btn-primary" onClick={() => setStep(s => s + 1)}>Next</button>
                    ) : (
                        <button className="btn btn-primary" onClick={onComplete}>Get Started!</button>
                    )}
                </div>
            </div>
        </div>
    )
}

// Tournament Break Component - used in tournament mode between rounds
function TournamentBreak({
    currentRound,
    totalRounds,
    leaderboard,
    eliminatedPlayers,
    eliminationMode,
    onNextRound
}: {
    currentRound: number
    totalRounds: number
    leaderboard: LeaderboardEntry[]
    eliminatedPlayers: string[]
    eliminationMode: boolean
    onNextRound: () => void
}) {
    return (
        <div className="tournament-break" role="region" aria-label="Tournament break">
            <h2>🏆 Round {currentRound} Complete!</h2>

            <div className="round-indicator" aria-label={`Round ${currentRound} of ${totalRounds}`}>
                {Array.from({ length: totalRounds }).map((_, i) => (
                    <div
                        key={i}
                        className={`round-dot ${i < currentRound ? 'completed' : i === currentRound ? 'current' : ''}`}
                        aria-hidden="true"
                    />
                ))}
            </div>

            <div className="round-scores">
                <h3>Current Standings</h3>
                <div className="leaderboard" role="list">
                    {leaderboard
                        .filter(p => !eliminatedPlayers.includes(p.name))
                        .map((player, idx) => (
                            <div key={player.name} className="leaderboard-item" role="listitem">
                                <span className={`leaderboard-rank ${idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : ''}`}>
                                    {idx + 1}
                                </span>
                                <span className="leaderboard-avatar" aria-hidden="true">{player.avatar}</span>
                                <span className="leaderboard-name">{player.name}</span>
                                <span className="leaderboard-score">{player.score}</span>
                            </div>
                        ))}
                </div>
            </div>

            {eliminationMode && eliminatedPlayers.length > 0 && (
                <div className="eliminated-banner" role="alert">
                    <strong>💀 Eliminated this round:</strong>
                    <div className="eliminated-list">
                        {eliminatedPlayers.map(name => (
                            <span key={name} className="eliminated-player">{name}</span>
                        ))}
                    </div>
                </div>
            )}

            {currentRound < totalRounds && (
                <button className="btn-primary btn-start" onClick={onNextRound} aria-label="Start next round">
                    ▶ Start Round {currentRound + 1}
                </button>
            )}
        </div>
    )
}

// Types
interface LeaderboardEntry {
    rank: number
    name: string
    score: number
    avatar: string
    streak: number
}

type QuestionCategory = 'Linera' | 'Blockchain' | 'Web3' | 'General' | 'Custom'
type QuestionDifficulty = 'Easy' | 'Medium' | 'Hard'

interface Question {
    index: number
    text: string
    options: string[]
    correctAnswer: number
    timeLimitSecs: number
    category?: QuestionCategory
    difficulty?: QuestionDifficulty
}

interface TournamentConfig {
    enabled: boolean
    currentRound: number
    totalRounds: number
    roundScores: { round: number; scores: { name: string; score: number }[] }[]
    eliminationMode: boolean
    eliminatedPlayers: string[]
}

interface QuizState {
    title: string
    status: 'Home' | 'CreateQuiz' | 'JoinQuiz' | 'Lobby' | 'WaitingForPlayers' | 'InProgress' | 'ShowingResults' | 'Finished' | 'TournamentBreak'
    currentQuestion: number
    totalQuestions: number
    leaderboard: LeaderboardEntry[]
    gamePin: string
    isHost: boolean
    isSpectator: boolean
    questions: Question[]
    tournament?: TournamentConfig
}

interface ActivityItem {
    id: number
    playerName: string
    avatar: string
    isCorrect: boolean
    points: number
    time: number
    streak?: number
}

// Global Leaderboard Manager - persists across games in localStorage
class GlobalLeaderboardManager {
    private static KEY = 'quiz-arena-global-leaderboard'

    static getLeaderboard(): { name: string; totalScore: number; gamesPlayed: number; wins: number }[] {
        try {
            const stored = localStorage.getItem(this.KEY)
            return stored ? JSON.parse(stored) : []
        } catch {
            return []
        }
    }

    static updatePlayer(name: string, score: number, won: boolean) {
        const leaderboard = this.getLeaderboard()
        const existingIdx = leaderboard.findIndex(p => p.name === name)

        if (existingIdx >= 0) {
            leaderboard[existingIdx].totalScore += score
            leaderboard[existingIdx].gamesPlayed += 1
            if (won) {
                leaderboard[existingIdx].wins += 1
            }
        } else {
            leaderboard.push({
                name,
                totalScore: score,
                gamesPlayed: 1,
                wins: won ? 1 : 0
            })
        }

        // Sort by total score descending
        leaderboard.sort((a, b) => b.totalScore - a.totalScore)

        // Keep top 100 players
        const trimmed = leaderboard.slice(0, 100)
        localStorage.setItem(this.KEY, JSON.stringify(trimmed))
        return trimmed
    }

    static getTopPlayers(count: number = 10) {
        return this.getLeaderboard().slice(0, count)
    }

    static getPlayerStats(name: string) {
        const leaderboard = this.getLeaderboard()
        const player = leaderboard.find(p => p.name === name)
        const rank = leaderboard.findIndex(p => p.name === name) + 1
        return player ? { ...player, rank } : null
    }
}

// Question bank organized by category and difficulty
const questionBank: { [key in QuestionCategory]: Question[] } = {
    Linera: [
        { index: 0, text: "What consensus mechanism does Linera use?", options: ["Proof of Work", "Proof of Stake", "FastPay-based consensus", "Proof of Authority"], correctAnswer: 2, timeLimitSecs: 15, category: 'Linera', difficulty: 'Medium' },
        { index: 1, text: "What is Linera's primary scalability approach?", options: ["Sharding", "Microchains", "Rollups", "Sidechains"], correctAnswer: 1, timeLimitSecs: 15, category: 'Linera', difficulty: 'Easy' },
        { index: 2, text: "Which language is used to write Linera smart contracts?", options: ["Solidity", "Move", "Rust", "Cairo"], correctAnswer: 2, timeLimitSecs: 15, category: 'Linera', difficulty: 'Easy' },
        { index: 3, text: "What makes Linera unique for real-time apps?", options: ["Low gas fees", "User-owned chains", "EVM compatibility", "Bridge technology"], correctAnswer: 1, timeLimitSecs: 15, category: 'Linera', difficulty: 'Medium' },
        { index: 4, text: "What is the Linera testnet called?", options: ["Devnet", "Conway", "Goerli", "Mumbai"], correctAnswer: 1, timeLimitSecs: 15, category: 'Linera', difficulty: 'Hard' },
        { index: 5, text: "How does Linera handle cross-chain communication?", options: ["Bridges", "Message passing", "Atomic swaps", "Oracles"], correctAnswer: 1, timeLimitSecs: 15, category: 'Linera', difficulty: 'Medium' },
        { index: 6, text: "What SDK method ensures message delivery?", options: [".send()", ".with_tracking()", ".confirm()", ".broadcast()"], correctAnswer: 1, timeLimitSecs: 12, category: 'Linera', difficulty: 'Hard' },
        { index: 7, text: "What storage type is used for mappings in Linera?", options: ["HashMap", "MapView", "BTreeMap", "Storage"], correctAnswer: 1, timeLimitSecs: 12, category: 'Linera', difficulty: 'Hard' },
        { index: 8, text: "What is sub-second finality?", options: ["Fast transaction confirmation", "Slow consensus", "Block delay", "Network latency"], correctAnswer: 0, timeLimitSecs: 12, category: 'Linera', difficulty: 'Medium' },
        { index: 9, text: "What is a microchain owner?", options: ["Validator", "Account controlling a chain", "Smart contract", "Block producer"], correctAnswer: 1, timeLimitSecs: 15, category: 'Linera', difficulty: 'Medium' },
        { index: 10, text: "What does RootView store in Linera?", options: ["Application state", "Block hashes", "Network config", "User passwords"], correctAnswer: 0, timeLimitSecs: 12, category: 'Linera', difficulty: 'Medium' },
        { index: 11, text: "Who founded Linera?", options: ["Vitalik Buterin", "Mathieu Baudet", "Gavin Wood", "Satoshi Nakamoto"], correctAnswer: 1, timeLimitSecs: 12, category: 'Linera', difficulty: 'Hard' },
    ],
    Blockchain: [
        { index: 0, text: "What does DeFi stand for?", options: ["Defined Finance", "Decentralized Finance", "Digital Finance", "Distributed Finance"], correctAnswer: 1, timeLimitSecs: 12, category: 'Blockchain', difficulty: 'Easy' },
        { index: 1, text: "What is a smart contract?", options: ["Legal document", "Self-executing code", "Digital signature", "Encryption method"], correctAnswer: 1, timeLimitSecs: 12, category: 'Blockchain', difficulty: 'Easy' },
        { index: 2, text: "What is gas in blockchain?", options: ["Fuel for nodes", "Transaction fee unit", "Mining reward", "Block size"], correctAnswer: 1, timeLimitSecs: 12, category: 'Blockchain', difficulty: 'Medium' },
        { index: 3, text: "What is a block hash?", options: ["Password", "Unique identifier", "Node address", "Token ID"], correctAnswer: 1, timeLimitSecs: 12, category: 'Blockchain', difficulty: 'Medium' },
        { index: 4, text: "What is consensus in blockchain?", options: ["Agreement protocol", "Mining algorithm", "Token standard", "Data format"], correctAnswer: 0, timeLimitSecs: 15, category: 'Blockchain', difficulty: 'Medium' },
        { index: 5, text: "What is a merkle tree?", options: ["Data structure for verification", "Type of token", "Mining tool", "Wallet type"], correctAnswer: 0, timeLimitSecs: 15, category: 'Blockchain', difficulty: 'Hard' },
    ],
    Web3: [
        { index: 0, text: "What is a DAO?", options: ["Data Access Object", "Decentralized Autonomous Organization", "Digital Asset Offering", "Distributed Application Order"], correctAnswer: 1, timeLimitSecs: 12, category: 'Web3', difficulty: 'Easy' },
        { index: 1, text: "What does NFT stand for?", options: ["New Finance Token", "Non-Fungible Token", "Network File Transfer", "Next-gen Finance Tech"], correctAnswer: 1, timeLimitSecs: 10, category: 'Web3', difficulty: 'Easy' },
        { index: 2, text: "What is a wallet in Web3?", options: ["Money storage", "Key management", "Browser extension", "All of the above"], correctAnswer: 3, timeLimitSecs: 12, category: 'Web3', difficulty: 'Medium' },
        { index: 3, text: "What is a dApp?", options: ["Digital app", "Decentralized application", "Data application", "Distributed app"], correctAnswer: 1, timeLimitSecs: 10, category: 'Web3', difficulty: 'Easy' },
        { index: 4, text: "What is Web3 identity?", options: ["Email login", "Self-sovereign identity", "Social login", "Password"], correctAnswer: 1, timeLimitSecs: 12, category: 'Web3', difficulty: 'Medium' },
        { index: 5, text: "What is token gating?", options: ["Restricting access by token", "Mining tokens", "Token creation", "Token trading"], correctAnswer: 0, timeLimitSecs: 12, category: 'Web3', difficulty: 'Medium' },
    ],
    General: [
        { index: 0, text: "Who created Bitcoin?", options: ["Vitalik Buterin", "Satoshi Nakamoto", "Charlie Lee", "Gavin Wood"], correctAnswer: 1, timeLimitSecs: 10, category: 'General', difficulty: 'Easy' },
        { index: 1, text: "What year was Bitcoin launched?", options: ["2007", "2008", "2009", "2010"], correctAnswer: 2, timeLimitSecs: 12, category: 'General', difficulty: 'Medium' },
        { index: 2, text: "Who founded Ethereum?", options: ["Satoshi Nakamoto", "Vitalik Buterin", "Charles Hoskinson", "Gavin Wood"], correctAnswer: 1, timeLimitSecs: 10, category: 'General', difficulty: 'Easy' },
        { index: 3, text: "What is the Bitcoin halving?", options: ["Price doubling", "Mining reward reduction", "Block size change", "Network fork"], correctAnswer: 1, timeLimitSecs: 15, category: 'General', difficulty: 'Hard' },
        { index: 4, text: "What is HODL?", options: ["Hold On for Dear Life", "Trading strategy", "Mining term", "Wallet type"], correctAnswer: 0, timeLimitSecs: 10, category: 'General', difficulty: 'Easy' },
    ],
    Custom: []
}

// Default questions for demo (mix of categories)
const defaultQuestions: Question[] = [
    questionBank.Linera[0],
    questionBank.Linera[1],
    questionBank.Linera[2],
    questionBank.Linera[3],
    questionBank.Linera[4]
]

// Removed unused playerNames - simulated players are now synced via real multiplayer

// ============================================================================
// COMPONENTS
// ============================================================================

function ProgressBar({ current, total }: { current: number; total: number }) {
    const progress = ((current + 1) / total) * 100
    return (
        <div className="progress-bar-container">
            <div className="progress-bar" style={{ width: `${progress}%` }} />
            <div className="progress-dots">
                {Array.from({ length: total }).map((_, i) => (
                    <div key={i} className={`progress-dot ${i < current ? 'completed' : i === current ? 'current' : ''}`} />
                ))}
            </div>
        </div>
    )
}

function StreakBadge({ streak }: { streak: number }) {
    if (streak < 2) return null
    return <div className="streak-badge animate-bounce">🔥 {streak} Streak! +{streak * 25} bonus</div>
}

function AnswerDistributionGraph({ distribution, correctAnswer }: { distribution: { A: number; B: number; C: number; D: number }, correctAnswer: number }) {
    const letters = ['A', 'B', 'C', 'D'] as const
    const total = distribution.A + distribution.B + distribution.C + distribution.D
    return (
        <div className="answer-distribution">
            <h4>How everyone answered:</h4>
            {letters.map((letter, idx) => {
                const count = distribution[letter]
                const percent = total > 0 ? Math.round((count / total) * 100) : 0
                const isCorrect = idx === correctAnswer
                return (
                    <div key={letter} className={`distribution-row ${isCorrect ? 'correct' : ''}`}>
                        <span className="distribution-letter">{letter}</span>
                        <div className="distribution-bar-bg">
                            <div className={`distribution-bar ${isCorrect ? 'correct' : ''}`} style={{ width: `${percent}%` }} />
                        </div>
                        <span className="distribution-percent">{percent}%</span>
                        {isCorrect && <span className="distribution-check">✓</span>}
                    </div>
                )
            })}
        </div>
    )
}

function Podium({ top3 }: { top3: LeaderboardEntry[] }) {
    const positions = [1, 0, 2], heights = ['120px', '160px', '90px'], medals = ['🥈', '🥇', '🥉']
    return (
        <div className="podium">
            {positions.map((pos, idx) => {
                const player = top3[pos]
                if (!player) return null
                return (
                    <div key={pos} className="podium-place" style={{ '--height': heights[idx] } as React.CSSProperties}>
                        <div className="podium-avatar">{player.avatar}</div>
                        <div className="podium-medal">{medals[idx]}</div>
                        <div className="podium-name">{player.name}</div>
                        <div className="podium-score">{player.score}</div>
                        <div className="podium-stand" />
                    </div>
                )
            })}
        </div>
    )
}

function WaitingLobby({ players, gamePin, isHost, onStart }: { players: LeaderboardEntry[], gamePin: string, isHost: boolean, onStart: () => void }) {
    const config = getLineraConfig()
    const joinUrl = `${window.location.origin}?quiz=${gamePin}`
    const isLiveMode = !isDemoMode()
    const hasChainId = isLiveMode && config.hostChainId && config.hostChainId.length > 0

    return (
        <div className="lobby-container" role="region" aria-label="Game Lobby">
            <div className="game-pin-display">
                <div className="pin-label">JOIN CODE</div>
                <div className="pin-value" aria-label={`Game PIN: ${gamePin}`}>{gamePin}</div>
                <div className="pin-url">{joinUrl}</div>
                {hasChainId && (
                    <div className="chain-id">⛓️ Chain: {config.hostChainId.slice(0, 8)}...</div>
                )}
                {isLiveMode && !hasChainId && (
                    <div className="chain-id connecting">⏳ Connecting to chain...</div>
                )}
            </div>
            <div className="players-grid" role="list" aria-label="Players in lobby">
                {players.map((player, idx) => (
                    <div key={player.name} className="player-card animate-pop" style={{ animationDelay: `${idx * 0.1}s` }} role="listitem">
                        <span className="player-card-avatar" aria-hidden="true">{player.avatar}</span>
                        <span className="player-card-name">{player.name}</span>
                    </div>
                ))}
            </div>
            <div className="lobby-status" aria-live="polite">
                <span className="lobby-count">{players.length} player{players.length !== 1 ? 's' : ''} joined</span>
                <div className="lobby-dots" aria-hidden="true"><span className="dot"></span><span className="dot"></span><span className="dot"></span></div>
            </div>
            {isHost && (
                <div className="host-controls">
                    <button
                        className="btn-start"
                        onClick={onStart}
                        disabled={players.length < 1}
                        aria-label={players.length < 1 ? "Cannot start - need at least 1 player" : "Start the game"}
                    >
                        ▶ Start Game
                    </button>
                    <p className="host-hint">👑 You are the host</p>
                    <p className="incognito-warning">⚠️ Both players must be in same browser mode (both regular OR both incognito)</p>
                </div>
            )}
        </div>
    )
}

function HostControlBar({ onSkip, onEnd, questionNum, totalQuestions }: { onSkip: () => void, onEnd: () => void, questionNum: number, totalQuestions: number }) {
    return (
        <div className="host-control-bar">
            <span className="host-badge">👑 HOST</span>
            <span className="host-question">Q{questionNum}/{totalQuestions}</span>
            <button className="host-btn skip" onClick={onSkip}>⏭ Skip</button>
            <button className="host-btn end" onClick={onEnd}>⏹ End</button>
        </div>
    )
}

// ============================================================================
// QUIZ CREATOR COMPONENT
// ============================================================================

interface QuestionDraft {
    text: string
    options: string[]
    correctAnswer: number
    category?: QuestionCategory
    difficulty?: QuestionDifficulty
}

interface TournamentSettings {
    enabled: boolean
    rounds: number
    eliminationMode: boolean
}

function QuizCreator({ onComplete }: { onComplete: (title: string, questions: QuestionDraft[], tournament?: TournamentSettings) => void }) {
    const [title, setTitle] = useState("My Quiz")
    const [questions, setQuestions] = useState<QuestionDraft[]>([
        { text: "", options: ["", "", "", ""], correctAnswer: 0 }
    ])
    const [tournamentSettings, setTournamentSettings] = useState<TournamentSettings>({
        enabled: false,
        rounds: 3,
        eliminationMode: false
    })
    const [selectedCategory, setSelectedCategory] = useState<QuestionCategory | 'All'>('All')

    const addQuestion = () => {
        setQuestions([...questions, { text: "", options: ["", "", "", ""], correctAnswer: 0 }])
    }

    const updateQuestion = (idx: number, field: keyof QuestionDraft, value: string | number | string[]) => {
        const updated = [...questions]
        if (field === 'options' && Array.isArray(value)) {
            updated[idx].options = value
        } else if (field === 'text' && typeof value === 'string') {
            updated[idx].text = value
        } else if (field === 'correctAnswer' && typeof value === 'number') {
            updated[idx].correctAnswer = value
        }
        setQuestions(updated)
    }

    const removeQuestion = (idx: number) => {
        if (questions.length > 1) {
            setQuestions(questions.filter((_, i) => i !== idx))
        }
    }

    const useDefaultQuestions = () => {
        setTitle("Linera Knowledge Quiz")
        setQuestions(defaultQuestions.map(q => ({
            text: q.text,
            options: [...q.options],
            correctAnswer: q.correctAnswer,
            category: q.category,
            difficulty: q.difficulty
        })))
    }

    const loadCategoryQuestions = (category: QuestionCategory) => {
        const categoryQuestions = questionBank[category]
        if (categoryQuestions.length > 0) {
            setTitle(`${category} Quiz`)
            setQuestions(categoryQuestions.map(q => ({
                text: q.text,
                options: [...q.options],
                correctAnswer: q.correctAnswer,
                category: q.category,
                difficulty: q.difficulty
            })))
            setSelectedCategory(category)
        }
    }

    const loadMixedQuestions = () => {
        // Get 2 questions from each category with questions
        const mixed: QuestionDraft[] = []
        const categories: QuestionCategory[] = ['Linera', 'Blockchain', 'Web3', 'General']
        categories.forEach(cat => {
            const catQuestions = questionBank[cat].slice(0, 2)
            catQuestions.forEach(q => {
                mixed.push({
                    text: q.text,
                    options: [...q.options],
                    correctAnswer: q.correctAnswer,
                    category: q.category,
                    difficulty: q.difficulty
                })
            })
        })
        if (mixed.length > 0) {
            setTitle("Mixed Knowledge Quiz")
            setQuestions(mixed)
            setSelectedCategory('All')
        }
    }

    const isValid = title.trim() && questions.every(q =>
        q.text.trim() && q.options.every(o => o.trim())
    )

    return (
        <div className="quiz-creator">
            <h2>Create Your Quiz</h2>

            <div className="form-group">
                <label>Quiz Title</label>
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Enter quiz title..." aria-label="Quiz title" />
            </div>

            {/* Tournament Mode Toggle */}
            <div className="card tournament-settings">
                <div className="tournament-header">
                    <label className="toggle-label">
                        <input
                            type="checkbox"
                            checked={tournamentSettings.enabled}
                            onChange={e => setTournamentSettings({ ...tournamentSettings, enabled: e.target.checked })}
                            aria-label="Enable tournament mode"
                        />
                        <span className="toggle-text">🏆 Tournament Mode</span>
                    </label>
                </div>
                {tournamentSettings.enabled && (
                    <div className="tournament-options">
                        <div className="form-group">
                            <label>Number of Rounds</label>
                            <select
                                value={tournamentSettings.rounds}
                                onChange={e => setTournamentSettings({ ...tournamentSettings, rounds: parseInt(e.target.value) })}
                                aria-label="Number of rounds"
                            >
                                <option value={2}>2 Rounds</option>
                                <option value={3}>3 Rounds</option>
                                <option value={5}>5 Rounds</option>
                            </select>
                        </div>
                        <label className="toggle-label">
                            <input
                                type="checkbox"
                                checked={tournamentSettings.eliminationMode}
                                onChange={e => setTournamentSettings({ ...tournamentSettings, eliminationMode: e.target.checked })}
                                aria-label="Enable elimination mode"
                            />
                            <span className="toggle-text">💀 Elimination Mode (bottom half eliminated each round)</span>
                        </label>
                    </div>
                )}
            </div>

            {/* Question Category Selection */}
            <div className="category-selector">
                <label>Load questions by category:</label>
                <div className="category-buttons">
                    <button
                        className={`category-btn ${selectedCategory === 'All' ? 'active' : ''}`}
                        onClick={loadMixedQuestions}
                    >
                        🌐 Mixed
                    </button>
                    <button
                        className={`category-btn ${selectedCategory === 'Linera' ? 'active' : ''}`}
                        onClick={() => loadCategoryQuestions('Linera')}
                    >
                        ⛓️ Linera
                    </button>
                    <button
                        className={`category-btn ${selectedCategory === 'Blockchain' ? 'active' : ''}`}
                        onClick={() => loadCategoryQuestions('Blockchain')}
                    >
                        🔗 Blockchain
                    </button>
                    <button
                        className={`category-btn ${selectedCategory === 'Web3' ? 'active' : ''}`}
                        onClick={() => loadCategoryQuestions('Web3')}
                    >
                        🌍 Web3
                    </button>
                    <button
                        className={`category-btn ${selectedCategory === 'General' ? 'active' : ''}`}
                        onClick={() => loadCategoryQuestions('General')}
                    >
                        📚 General
                    </button>
                </div>
            </div>

            <button className="btn-secondary" onClick={useDefaultQuestions}>
                📋 Use Sample Linera Questions
            </button>

            <h3>Questions ({questions.length})</h3>

            {questions.map((q, qIdx) => (
                <div key={qIdx} className="question-form card">
                    <div className="question-header">
                        <span>Question {qIdx + 1}</span>
                        {questions.length > 1 && (
                            <button className="btn-remove" onClick={() => removeQuestion(qIdx)}>✕</button>
                        )}
                    </div>
                    <input
                        type="text"
                        value={q.text}
                        onChange={e => updateQuestion(qIdx, 'text', e.target.value)}
                        placeholder="Enter question..."
                    />
                    <div className="options-grid">
                        {q.options.map((opt, oIdx) => (
                            <div key={oIdx} className={`option-input ${q.correctAnswer === oIdx ? 'correct' : ''}`}>
                                <input
                                    type="text"
                                    value={opt}
                                    onChange={e => {
                                        const newOpts = [...q.options]
                                        newOpts[oIdx] = e.target.value
                                        updateQuestion(qIdx, 'options', newOpts)
                                    }}
                                    placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                                />
                                <button
                                    className={`correct-btn ${q.correctAnswer === oIdx ? 'active' : ''}`}
                                    onClick={() => updateQuestion(qIdx, 'correctAnswer', oIdx)}
                                    title="Mark as correct answer"
                                >✓</button>
                            </div>
                        ))}
                    </div>
                </div>
            ))}

            <button className="btn-add" onClick={addQuestion} aria-label="Add another question">+ Add Question</button>

            <button
                className="btn-primary btn-create"
                onClick={() => onComplete(title, questions, tournamentSettings.enabled ? tournamentSettings : undefined)}
                disabled={!isValid}
                aria-label={tournamentSettings.enabled ? "Create tournament quiz" : "Create quiz"}
            >
                {tournamentSettings.enabled ? '🏆 Create Tournament' : '🚀 Create Quiz'}
            </button>
        </div>
    )
}

// ============================================================================
// JOIN QUIZ COMPONENT
// ============================================================================

function JoinQuizScreen({ onJoin, onSpectate }: { onJoin: (pin: string, name: string, avatar: string) => void, onSpectate: (pin: string) => void }) {
    const [pin, setPin] = useState("")
    const [name, setName] = useState("")
    const [selectedAvatar, setSelectedAvatar] = useState(0)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // Check URL for quiz parameter
    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const quizPin = params.get('quiz')
        if (quizPin) {
            setPin(quizPin)
        }
    }, [])

    const handleJoin = async () => {
        if (pin.length !== 6) {
            setError('Please enter a valid 6-digit PIN')
            return
        }
        if (!name.trim()) {
            setError('Please enter your name')
            return
        }
        setError(null)
        setIsLoading(true)
        // Small delay to show loading state
        await new Promise(r => setTimeout(r, 300))
        onJoin(pin, name, AVATARS[selectedAvatar])
    }

    const handleSpectate = async () => {
        if (pin.length !== 6) {
            setError('Please enter a valid 6-digit PIN')
            return
        }
        setError(null)
        setIsLoading(true)
        await new Promise(r => setTimeout(r, 300))
        onSpectate(pin)
    }

    return (
        <div className="join-screen">
            <h2>Join a Quiz</h2>

            {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}

            <div className="form-group">
                <label>Game PIN</label>
                <input
                    type="text"
                    value={pin}
                    onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit PIN..."
                    className="pin-input"
                    maxLength={6}
                    disabled={isLoading}
                />
            </div>

            <div className="form-group">
                <label>Your Name</label>
                <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Enter your name..."
                    maxLength={20}
                    disabled={isLoading}
                />
            </div>

            <div className="form-group">
                <label>Choose Avatar</label>
                <div className="avatar-selector">
                    {AVATARS.map((avatar, idx) => (
                        <button
                            key={idx}
                            className={`avatar-btn ${selectedAvatar === idx ? 'selected' : ''}`}
                            onClick={() => setSelectedAvatar(idx)}
                            disabled={isLoading}
                        >
                            {avatar}
                        </button>
                    ))}
                </div>
            </div>

            <button
                className={`btn-primary btn-join ${isLoading ? 'btn-loading' : ''}`}
                onClick={handleJoin}
                disabled={pin.length !== 6 || !name.trim() || isLoading}
            >
                {isLoading ? 'Joining...' : 'Join Game'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                <button
                    className="btn-skip"
                    onClick={handleSpectate}
                    disabled={pin.length !== 6 || isLoading}
                    style={{ fontSize: '0.9rem' }}
                >
                    👁️ Watch as Spectator
                </button>
            </div>
        </div>
    )
}

// ============================================================================
// MAIN APP
// ============================================================================

function App() {
    const [soundEnabled, setSoundEnabled] = useState(true)
    const hasInteracted = useRef(false)
    const isDemo = isDemoMode()

    // Check if user has seen tutorial
    const [showTutorial, setShowTutorial] = useState(() => {
        return !localStorage.getItem('quiz-arena-tutorial-seen')
    })

    // Loading state for async operations
    const [isLoading, setIsLoading] = useState(false)
    const [loadingText, setLoadingText] = useState('')

    // Error state
    const [error, setError] = useState<string | null>(null)

    const [quizState, setQuizState] = useState<QuizState>({
        title: "",
        status: 'Home',
        currentQuestion: 0,
        totalQuestions: 0,
        leaderboard: [],
        gamePin: generateGamePin(),
        isHost: false,
        isSpectator: false,
        questions: []
    })

    // Complete tutorial
    const completeTutorial = useCallback(() => {
        localStorage.setItem('quiz-arena-tutorial-seen', 'true')
        setShowTutorial(false)
    }, [])

    const [timeLeft, setTimeLeft] = useState(15)
    const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null)
    const [showResult, setShowResult] = useState(false)
    const [activityFeed, setActivityFeed] = useState<ActivityItem[]>([])
    const [playerScore, setPlayerScore] = useState(0)
    const [playerName, setPlayerName] = useState("You")
    const [playerAvatar, setPlayerAvatar] = useState("🎮")
    const [playerStreak, setPlayerStreak] = useState(0)
    const [countdown, setCountdown] = useState(3)
    const [answerTime, setAnswerTime] = useState<number | null>(null)
    const [showStreakBonus, setShowStreakBonus] = useState(false)
    const [answerDistribution, setAnswerDistribution] = useState({ A: 0, B: 0, C: 0, D: 0 })
    const hasUpdatedGlobalLeaderboard = useRef(false)

    // BUG FIX #24: Don't fallback to default questions - wait for blockchain data to prevent flicker
    const currentQuestion = quizState.questions[quizState.currentQuestion] || null

    const initAudio = useCallback(() => {
        if (!hasInteracted.current) {
            hasInteracted.current = true
            sounds.resume()
        }
    }, [])

    // Create quiz handler
    const handleCreateQuiz = useCallback(async (title: string, questions: QuestionDraft[], tournamentSettings?: TournamentSettings) => {
        initAudio()
        const gamePin = quizState.gamePin

        // Convert to Question format with category and difficulty
        const fullQuestions: Question[] = questions.map((q, idx) => ({
            index: idx,
            text: q.text,
            options: q.options,
            correctAnswer: q.correctAnswer,
            timeLimitSecs: q.difficulty === 'Hard' ? 12 : q.difficulty === 'Easy' ? 18 : 15,
            category: q.category,
            difficulty: q.difficulty
        }))

        // Create in sync manager (for cross-tab sync)
        quizSync.createQuiz(gamePin, title, questions.map(q => ({
            text: q.text,
            options: q.options,
            correctAnswer: q.correctAnswer
        })))

        // Try to create on Linera (will only work if not demo mode)
        if (!isDemo) {
            const questionInputs: QuestionInput[] = questions.map(q => ({
                text: q.text,
                options: q.options,
                correctIndex: q.correctAnswer,
                timeLimitSecs: q.difficulty === 'Hard' ? 12 : q.difficulty === 'Easy' ? 18 : 15
            }))
            await lineraApi.createQuiz(title, questionInputs)
        }

        // Initialize leaderboard with host
        // Use "Host" to match the chain's player name for proper syncing
        const hostPlayer: LeaderboardEntry = {
            rank: 1,
            name: "Host",
            score: 0,
            avatar: "👑",
            streak: 0
        }

        // Set up tournament config if enabled
        const tournament: TournamentConfig | undefined = tournamentSettings?.enabled ? {
            enabled: true,
            currentRound: 1,
            totalRounds: tournamentSettings.rounds,
            roundScores: [],
            eliminationMode: tournamentSettings.eliminationMode,
            eliminatedPlayers: []
        } : undefined

        // Set host player name and avatar for proper identification
        setPlayerName("Host")
        setPlayerAvatar("👑")

        setQuizState(prev => ({
            ...prev,
            title: tournamentSettings?.enabled ? `🏆 ${title}` : title,
            questions: fullQuestions,
            totalQuestions: fullQuestions.length,
            status: 'Lobby',
            isHost: true,
            leaderboard: [hostPlayer],
            tournament
        }))

        if (soundEnabled) sounds.gameStart()
    }, [initAudio, isDemo, soundEnabled, quizState.gamePin])

    // Join quiz handler
    const handleJoinQuiz = useCallback(async (pin: string, name: string, avatar: string) => {
        initAudio()
        setIsLoading(true)
        setLoadingText('Joining quiz...')

        try {
            // Try to get quiz from sync manager (cross-tab)
            const syncedState = quizSync.joinQuiz(pin, name, avatar)

            // In real mode, try to join via GraphQL
            if (!isDemo) {
                // CRITICAL: Use actual HOST chain from .env, NOT player's chain from localStorage!
                // The host chain is where the quiz was created
                const actualHostChain = import.meta.env.VITE_HOST_CHAIN_ID
                await lineraApi.joinQuiz(actualHostChain, name)
            }

            setPlayerName(name)
            setPlayerAvatar(avatar)

            // In LIVE mode, don't use localStorage questions - fetch from chain during game
            if (!isDemo) {
                console.log('[Join] LIVE mode - questions will be synced from Linera chain')

                setQuizState(prev => ({
                    ...prev,
                    title: "Linera Quiz Arena",
                    questions: [], // Empty - will be populated from chain polling
                    totalQuestions: 5, // Default, will be updated from chain
                    status: 'Lobby',
                    isHost: false,
                    isSpectator: false,
                    gamePin: pin,
                    leaderboard: [{ rank: 1, name, score: 0, avatar, streak: 0 }]
                }))
            } else if (syncedState) {
                // DEMO mode: Use synced state from host (localStorage)
                const fullQuestions: Question[] = syncedState.questions.map((q, idx) => ({
                    index: idx,
                    text: q.text,
                    options: q.options,
                    correctAnswer: q.correctAnswer,
                    timeLimitSecs: 15
                }))

                setQuizState(prev => ({
                    ...prev,
                    title: syncedState.title,
                    questions: fullQuestions,
                    totalQuestions: syncedState.totalQuestions,
                    status: syncedState.status === 'Lobby' ? 'Lobby' : syncedState.status === 'InProgress' ? 'InProgress' : 'Lobby',
                    isHost: false,
                    isSpectator: false,
                    gamePin: pin,
                    leaderboard: syncedState.players.map((p, i) => ({
                        rank: i + 1,
                        name: p.name,
                        score: p.score,
                        avatar: p.avatar,
                        streak: 0
                    }))
                }))
            } else {
                // DEMO mode fallback
                setQuizState(prev => ({
                    ...prev,
                    title: "Linera Knowledge Quiz",
                    questions: defaultQuestions,
                    totalQuestions: defaultQuestions.length,
                    status: 'Lobby',
                    isHost: false,
                    isSpectator: false,
                    gamePin: pin,
                    leaderboard: [{ rank: 1, name, score: 0, avatar, streak: 0 }]
                }))
            }

            if (soundEnabled) sounds.countdown()
        } catch (err) {
            setError('Failed to join quiz. Please check the PIN and try again.')
        } finally {
            setIsLoading(false)
            setLoadingText('')
        }
    }, [initAudio, isDemo, soundEnabled])

    // Spectate quiz handler
    const handleSpectate = useCallback(async (pin: string) => {
        initAudio()
        setIsLoading(true)
        setLoadingText('Joining as spectator...')

        try {
            // Try to get quiz from sync manager (cross-tab)
            const syncedState = quizSync.getState(pin)

            setPlayerName('Spectator')
            setPlayerAvatar('👁️')

            if (syncedState) {
                const fullQuestions: Question[] = syncedState.questions.map((q, idx) => ({
                    index: idx,
                    text: q.text,
                    options: q.options,
                    correctAnswer: q.correctAnswer,
                    timeLimitSecs: 15
                }))

                setQuizState(prev => ({
                    ...prev,
                    title: syncedState.title,
                    questions: fullQuestions,
                    totalQuestions: syncedState.totalQuestions,
                    status: syncedState.status === 'Lobby' ? 'Lobby' : syncedState.status === 'InProgress' ? 'InProgress' : 'Lobby',
                    isHost: false,
                    isSpectator: true,
                    gamePin: pin,
                    leaderboard: syncedState.players.map((p, i) => ({
                        rank: i + 1,
                        name: p.name,
                        score: p.score,
                        avatar: p.avatar,
                        streak: 0
                    }))
                }))
            } else {
                // Fallback to default if no synced state found
                setQuizState(prev => ({
                    ...prev,
                    title: "Linera Knowledge Quiz",
                    questions: defaultQuestions,
                    totalQuestions: defaultQuestions.length,
                    status: 'Lobby',
                    isHost: false,
                    isSpectator: true,
                    gamePin: pin,
                    leaderboard: []
                }))
            }

            if (soundEnabled) sounds.countdown()
        } catch (err) {
            setError('Failed to join as spectator. Please check the PIN and try again.')
        } finally {
            setIsLoading(false)
            setLoadingText('')
        }
    }, [initAudio, soundEnabled])

    // FIX BUG #10: Consolidated polling with single interval and proper cleanup
    // This replaces the 3 separate polling intervals (lobby, leaderboard, question)
    const pollingRef = useRef<number | null>(null)
    const lastSyncedQuestionIndex = useRef(-1)

    useEffect(() => {
        // Clear any existing interval
        if (pollingRef.current) {
            clearInterval(pollingRef.current)
            pollingRef.current = null
        }

        if (isDemo) return

        // Store player avatars to maintain consistency across updates
        const playerAvatars = new Map<string, string>()
        quizState.leaderboard.forEach(p => playerAvatars.set(p.name, p.avatar))

        // Determine polling function based on status
        const pollLobby = async () => {
            try {
                const quiz = await lineraApi.getQuiz()
                if (!quiz) return

                console.log('[Linera Poll] Quiz state:', quiz.playerCount, 'players, status:', quiz.status)

                // Update leaderboard with players from chain
                if (quiz.leaderboard && quiz.leaderboard.length > 0) {
                    const currentPlayerCount = quizState.leaderboard.length

                    if (quiz.leaderboard.length !== currentPlayerCount) {
                        console.log('[Linera Poll] Player count changed:', currentPlayerCount, '->', quiz.leaderboard.length)
                        if (soundEnabled) sounds.countdown()

                        setQuizState(prev => ({
                            ...prev,
                            leaderboard: quiz.leaderboard.map((p, i) => ({
                                rank: i + 1,
                                name: p.name,
                                score: p.score,
                                avatar: AVATARS[i % AVATARS.length],
                                streak: 0
                            }))
                        }))
                    }
                }

                // Check if quiz started (status changed to InProgress OR myCurrentQuestion is available)
                // For PLAYERS: Their local status stays WAITING_FOR_PLAYERS, but myCurrentQuestion gets populated
                // For HOST: status changes to IN_PROGRESS
                if (quiz.status === 'InProgress' || quiz.status === 'IN_PROGRESS') {
                    console.log('[Linera Poll] Quiz started (host detected)!')
                    setQuizState(prev => ({ ...prev, status: 'WaitingForPlayers' }))
                    setCountdown(3)
                } else if (!quizState.isHost) {
                    // For players, check myCurrentQuestion BUT validate it's not stale!
                    try {
                        const myQuestion = await lineraApi.getMyCurrentQuestion()
                        if (myQuestion && myQuestion.text) {
                            // CRITICAL: Validate BOTH:
                            // 1. Quiz status is IN_PROGRESS (host actually started)
                            // 2. Question index matches host's current question
                            const quizActuallyStarted = quiz.status === 'InProgress' || quiz.status === 'IN_PROGRESS'
                            const questionIndexMatches = myQuestion.index === quiz.currentQuestion
                            const isValid = quizActuallyStarted && questionIndexMatches

                            if (isValid) {
                                console.log('[Linera Poll] Quiz started! Valid question detected.')
                                setQuizState(prev => ({ ...prev, status: 'WaitingForPlayers' }))
                                setCountdown(3)
                            } else {
                                if (!quizActuallyStarted) {
                                    console.log('[Linera Poll] Player has question but quiz NOT started yet. Waiting...')
                                } else if (!questionIndexMatches) {
                                    console.log('[Linera Poll] STALE question! Player index:', myQuestion.index, 'Host index:', quiz.currentQuestion)
                                }
                                // Don't transition - wait for fresh start
                            }
                        }
                    } catch (err) {
                        // Ignore - question not available yet
                    }
                }
            } catch (error) {
                console.error('[Linera Poll] Error:', error)
            }
        }

        const pollGame = async () => {
            try {
                // Use the combined query for efficiency
                const { quiz, currentQuestion: currentQ } = await lineraApi.getQuizWithQuestion()

                // Update leaderboard
                if (quiz && quiz.leaderboard && quiz.leaderboard.length > 0) {
                    setQuizState(prev => {
                        // Check if scores actually changed to avoid unnecessary re-renders
                        const scoresChanged = quiz.leaderboard.some((chainPlayer) => {
                            const localPlayer = prev.leaderboard.find(p => p.name === chainPlayer.name)
                            return !localPlayer || localPlayer.score !== chainPlayer.score
                        })

                        const countChanged = quiz.leaderboard.length !== prev.leaderboard.length

                        if (!scoresChanged && !countChanged) {
                            return prev
                        }

                        // Build updated leaderboard, preserving avatars
                        const updatedLeaderboard = quiz.leaderboard.map((p, i) => {
                            const existingPlayer = prev.leaderboard.find(lp => lp.name === p.name)
                            const avatar = existingPlayer?.avatar ||
                                playerAvatars.get(p.name) ||
                                AVATARS[p.name.charCodeAt(0) % AVATARS.length]

                            playerAvatars.set(p.name, avatar)

                            return {
                                rank: p.rank || (i + 1),
                                name: p.name,
                                score: p.score,
                                avatar,
                                streak: existingPlayer?.streak || 0
                            }
                        })

                        return {
                            ...prev,
                            leaderboard: updatedLeaderboard
                        }
                    })
                }

                // Update question
                if (currentQ && currentQ.index !== lastSyncedQuestionIndex.current) {
                    console.log('[Linera Poll] NEW QUESTION from chain - advancing from',
                        lastSyncedQuestionIndex.current, 'to', currentQ.index)

                    lastSyncedQuestionIndex.current = currentQ.index

                    setSelectedAnswer(null)
                    setShowResult(false)
                    setAnswerTime(null)
                    setShowStreakBonus(false)
                    setTimeLeft(currentQ.timeLimitSecs || 15)
                    setAnswerDistribution({ A: 0, B: 0, C: 0, D: 0 })

                    setQuizState(prev => {
                        const updatedQuestions = [...prev.questions]

                        while (updatedQuestions.length <= currentQ.index) {
                            updatedQuestions.push({
                                index: updatedQuestions.length,
                                text: '',
                                options: ['', '', '', ''],
                                correctAnswer: 0,
                                timeLimitSecs: 15,
                                category: 'General' as const,
                                difficulty: 'Medium' as const
                            })
                        }

                        updatedQuestions[currentQ.index] = {
                            index: currentQ.index,
                            text: currentQ.text,
                            options: currentQ.options,
                            correctAnswer: 0,
                            timeLimitSecs: currentQ.timeLimitSecs,
                            category: 'Blockchain' as const,
                            difficulty: 'Medium' as const
                        }

                        const totalQuestions = quiz?.totalQuestions || Math.max(prev.totalQuestions, updatedQuestions.length)

                        return {
                            ...prev,
                            questions: updatedQuestions,
                            currentQuestion: currentQ.index,
                            totalQuestions,
                            title: quiz?.title || prev.title
                        }
                    })
                }
            } catch (error) {
                console.error('[Linera Poll] Error:', error)
            }
        }

        // Set up polling based on status
        if (quizState.status === 'Lobby') {
            console.log('[App] Starting Linera chain polling for lobby sync...')
            pollingRef.current = setInterval(pollLobby, 2000)
        } else if (quizState.status === 'InProgress' || quizState.status === 'WaitingForPlayers' || quizState.status === 'ShowingResults') {
            console.log('[App] Starting Linera chain polling for game sync...')
            pollingRef.current = setInterval(pollGame, 1000)
        }

        return () => {
            if (pollingRef.current) {
                clearInterval(pollingRef.current)
                pollingRef.current = null
            }
        }
    }, [quizState.status, quizState.leaderboard.length, isDemo, soundEnabled])

    // NOTE: Removed automatic player simulation - players now join via sync
    // Real players will appear when they join from another tab/browser

    // Subscribe to sync updates from other tabs (for DEMO mode cross-tab sync)
    // In LIVE mode, chain polling handles sync so we mostly ignore localStorage updates
    useEffect(() => {
        const unsubscribe = quizSync.subscribe((syncedState) => {
            if (!syncedState) return

            // In LIVE mode, only use localStorage sync for initial game start signal
            // All other sync comes from the Linera chain
            if (!isDemo) {
                console.log('[App] LIVE mode - limited localStorage sync, status:', syncedState.status)

                // Only handle game start signal from localStorage (for same-browser tabs)
                if (syncedState.status === 'WaitingForPlayers' && quizState.status === 'Lobby') {
                    console.log('[App] LIVE mode - game started via localStorage signal')
                    setCountdown(3)
                    setQuizState(prev => ({ ...prev, status: 'WaitingForPlayers' }))
                }
                return // All other sync via chain polling
            }

            console.log('[App] DEMO mode sync update:', syncedState.status, 'isHost:', quizState.isHost)

            // HOST: Update player list when new players join
            if (quizState.isHost && quizState.status === 'Lobby') {
                const currentNames = quizState.leaderboard.map(p => p.name)
                const newPlayers = syncedState.players.filter(p => !currentNames.includes(p.name))

                if (newPlayers.length > 0) {
                    console.log('[App] New players joined:', newPlayers.map(p => p.name))
                    if (soundEnabled) sounds.countdown()

                    setQuizState(prev => ({
                        ...prev,
                        leaderboard: syncedState.players.map((p, i) => ({
                            rank: i + 1,
                            name: p.name,
                            score: p.score,
                            avatar: p.avatar,
                            streak: 0
                        }))
                    }))
                }
                return
            }

            // PLAYER: Don't process game updates if we're the host
            if (quizState.isHost) return

            // Update local state based on synced state (DEMO mode only)
            if (syncedState.status === 'WaitingForPlayers' && quizState.status === 'Lobby') {
                setCountdown(3)
                setQuizState(prev => ({ ...prev, status: 'WaitingForPlayers' }))
            } else if (syncedState.status === 'InProgress' && quizState.status !== 'InProgress') {
                const fullQuestions: Question[] = syncedState.questions.map((q, idx) => ({
                    index: idx,
                    text: q.text,
                    options: q.options,
                    correctAnswer: q.correctAnswer,
                    timeLimitSecs: 15
                }))
                setQuizState(prev => ({
                    ...prev,
                    status: 'InProgress',
                    currentQuestion: syncedState.currentQuestion,
                    questions: fullQuestions,
                    leaderboard: syncedState.players.map((p, i) => ({
                        rank: i + 1,
                        name: p.name,
                        score: p.score,
                        avatar: p.avatar,
                        streak: 0
                    }))
                }))
                // Use first question's time limit
                const firstQ = fullQuestions[0]
                setTimeLeft(firstQ?.timeLimitSecs || 15)
            } else if (syncedState.status === 'Finished') {
                setQuizState(prev => ({ ...prev, status: 'Finished' }))
            }

            // Update leaderboard on question change (DEMO mode only)
            if (syncedState.currentQuestion !== quizState.currentQuestion) {
                setQuizState(prev => {
                    const nextQ = prev.questions[syncedState.currentQuestion]
                    setTimeLeft(nextQ?.timeLimitSecs || 15)
                    return {
                        ...prev,
                        currentQuestion: syncedState.currentQuestion
                    }
                })
                setSelectedAnswer(null)
                setShowResult(false)
            }
        })

        return unsubscribe
    }, [quizState.status, quizState.isHost, quizState.currentQuestion, quizState.leaderboard, soundEnabled, isDemo])

    // Start game
    const startGame = useCallback(async () => {
        initAudio()

        // Reset the question sync tracker for the new game
        lastSyncedQuestionIndex.current = -1

        // Broadcast game start to other tabs
        quizSync.startGame(quizState.gamePin)

        if (!isDemo) {
            await lineraApi.startQuiz()
        }

        if (soundEnabled) sounds.gameStart()
        setQuizState(prev => ({ ...prev, status: 'WaitingForPlayers' }))
    }, [initAudio, isDemo, soundEnabled, quizState.gamePin])

    const skipQuestion = useCallback(async () => {
        // For skip, we want to immediately advance without waiting for timer
        // So we call nextQuestion twice in quick succession:
        // 1st call: Changes status to ShowingResults
        // 2nd call: Actually advances to the next question
        if (!isDemo) {
            console.log('[Host] Skipping question - calling nextQuestion twice')
            try {
                await lineraApi.nextQuestion()
                // Wait a bit for the first operation to process
                await new Promise(r => setTimeout(r, 300))
                await lineraApi.nextQuestion()
            } catch (error) {
                console.error('[Host] Failed to skip question on chain:', error)
            }
        }
        // Show brief result then advance locally
        setShowResult(true)
        setTimeout(() => {
            setQuizState(prev => {
                if (prev.currentQuestion >= prev.totalQuestions - 1) return { ...prev, status: 'Finished' }
                const nextIdx = prev.currentQuestion + 1
                const nextQ = prev.questions[nextIdx]
                setTimeLeft(nextQ?.timeLimitSecs || 15)
                return { ...prev, currentQuestion: nextIdx }
            })
            setSelectedAnswer(null)
            setShowResult(false)
            setAnswerTime(null)
            setShowStreakBonus(false)
            setAnswerDistribution({ A: 0, B: 0, C: 0, D: 0 })
        }, 500)
    }, [isDemo])

    const endQuiz = useCallback(async () => {
        if (!isDemo) await lineraApi.endQuiz()
        setQuizState(prev => ({ ...prev, status: 'Finished' }))
    }, [isDemo])

    const updateLeaderboard = useCallback((addPlayerPoints: number, wasCorrect: boolean) => {
        // In LIVE mode, we primarily rely on chain polling for leaderboard updates
        // But we still update the local player's score immediately for responsiveness
        setQuizState(prev => {
            const newLeaderboard = prev.leaderboard.map(entry => {
                // Update the current player's entry (look for playerName or "You")
                if (entry.name === playerName || entry.name.includes("You")) {
                    return {
                        ...entry,
                        score: entry.score + addPlayerPoints,
                        streak: wasCorrect ? entry.streak + 1 : 0
                    }
                }
                // In LIVE mode, don't update other players here - chain polling handles that
                if (!isDemo) {
                    return entry
                }
                // DEMO mode: generate random scores for AI players
                const otherCorrect = Math.random() > 0.35
                const otherPoints = otherCorrect ? Math.floor(Math.random() * 400) + 100 : 0
                return { ...entry, score: entry.score + otherPoints, streak: otherCorrect ? entry.streak + 1 : 0 }
            })
            newLeaderboard.sort((a, b) => b.score - a.score)
            newLeaderboard.forEach((entry, idx) => entry.rank = idx + 1)
            return { ...prev, leaderboard: newLeaderboard }
        })
    }, [isDemo, playerName])

    const nextQuestion = useCallback(async () => {
        // If we're the host in LIVE mode, advance on the chain
        // This is called after showing results for 3 seconds
        // The first nextQuestion call (to show results) was made when timer expired
        // This second call actually advances to the next question
        if (!isDemo && quizState.isHost) {
            console.log('[Host] Advancing to next question on chain')
            try {
                await lineraApi.nextQuestion()
            } catch (error) {
                console.error('[Host] Failed to advance question on chain:', error)
            }
        }

        setQuizState(prev => {
            if (prev.currentQuestion >= prev.totalQuestions - 1) return { ...prev, status: 'Finished' }
            const nextIdx = prev.currentQuestion + 1
            const nextQ = prev.questions[nextIdx]
            // Use the question's time limit, default to 15 if not set
            setTimeLeft(nextQ?.timeLimitSecs || 15)
            return { ...prev, currentQuestion: nextIdx }
        })
        setSelectedAnswer(null)
        setShowResult(false)
        setAnswerTime(null)
        setShowStreakBonus(false)
        setAnswerDistribution({ A: 0, B: 0, C: 0, D: 0 })
    }, [isDemo, quizState.isHost])

    // Countdown effect
    useEffect(() => {
        if (quizState.status !== 'WaitingForPlayers') return
        if (countdown > 0) {
            if (soundEnabled) sounds.countdown()
            const timer = setTimeout(() => setCountdown(c => c - 1), 1000)
            return () => clearTimeout(timer)
        } else {
            if (soundEnabled) sounds.gameStart()
            setQuizState(prev => ({ ...prev, status: 'InProgress' }))
        }
    }, [countdown, quizState.status, soundEnabled])

    // Game timer
    useEffect(() => {
        if (quizState.status !== 'InProgress' || showResult) return

        // If timer reached 0 AND player hasn't answered yet, handle timeout
        if (timeLeft <= 0 && selectedAnswer === null) {
            setShowResult(true)
            if (soundEnabled) sounds.timeUp()
            setPlayerStreak(0)
            updateLeaderboard(0, false)

            // Only show simulated answer distribution in DEMO mode
            if (isDemo) {
                setAnswerDistribution({ A: Math.floor(Math.random() * 30) + 5, B: Math.floor(Math.random() * 30) + 5, C: Math.floor(Math.random() * 30) + 5, D: Math.floor(Math.random() * 30) + 5 })
            }
            // Host: Trigger first nextQuestion call to set status to ShowingResults on chain
            // (Second call happens in nextQuestion() after 3 seconds)
            if (!isDemo && quizState.isHost) {
                console.log('[Host] Timer expired - triggering ShowingResults on chain')
                lineraApi.nextQuestion().catch(err =>
                    console.error('[Host] Failed to trigger ShowingResults:', err)
                )
            }
            return
        }

        // If player already answered (timer was stopped by setTimeLeft(0)), don't run timer logic
        if (timeLeft <= 0) return

        if (timeLeft <= 5 && soundEnabled) sounds.tick()
        const timer = setInterval(() => setTimeLeft(t => Math.max(0, t - 1)), 1000)
        return () => clearInterval(timer)
    }, [quizState.status, timeLeft, showResult, selectedAnswer, updateLeaderboard, soundEnabled, isDemo, quizState.isHost])

    // Auto-advance to next question after showing result
    // Reduced from 3000ms to 2500ms for snappier flow
    useEffect(() => {
        if (!showResult) return
        const timer = setTimeout(() => nextQuestion(), 2500)
        return () => clearTimeout(timer)
    }, [showResult, nextQuestion])

    useEffect(() => {
        if (quizState.status === 'Finished') {
            if (soundEnabled) sounds.winner()
            confetti.rain(4000)
        }
    }, [quizState.status, soundEnabled])

    // Activity feed - DEMO mode simulates, LIVE mode polls from chain
    useEffect(() => {
        if (quizState.status !== 'InProgress' || showResult) return

        if (isDemo) {
            // DEMO mode: simulate activity
            const interval = setInterval(() => {
                const playerIdx = Math.floor(Math.random() * Math.min(5, quizState.leaderboard.length))
                const player = quizState.leaderboard[playerIdx]
                if (!player) return
                const isCorrect = Math.random() > 0.35
                const points = isCorrect ? Math.floor(Math.random() * 400) + 100 : 0
                setActivityFeed(prev => [{ id: Date.now() + Math.random(), playerName: player.name, avatar: player.avatar, isCorrect, points, time: Math.floor(Math.random() * 2000) + 300, streak: isCorrect ? Math.floor(Math.random() * 4) + 1 : 0 }, ...prev].slice(0, 8))
            }, 800 + Math.random() * 1200)
            return () => clearInterval(interval)
        } else {
            // LIVE mode: poll activity feed from chain
            console.log('[App] Starting activity feed polling from Linera chain (REAL blockchain data)...')

            // Track last seen activity ID to avoid duplicates
            let lastSeenId = 0
            let pollCount = 0

            const activityInterval = setInterval(async () => {
                try {
                    pollCount++
                    const chainActivity = await lineraApi.getActivityFeed()

                    // Log every 5th poll to show activity feed is working
                    if (pollCount % 5 === 0) {
                        console.log('[Activity Poll] Fetched from chain:', chainActivity.length, 'entries (poll #' + pollCount + ')')
                    }

                    if (!chainActivity || chainActivity.length === 0) return

                    // Filter to only show new activities (not already displayed)
                    const newActivities = chainActivity.filter(a => a.id > lastSeenId)

                    if (newActivities.length > 0) {
                        console.log('[Activity Poll] NEW entries from blockchain:', newActivities.length,
                            newActivities.map(a => `${a.playerName}:${a.isCorrect ? 'correct' : 'wrong'}:+${a.points}`).join(', '))

                        // Update last seen ID
                        lastSeenId = Math.max(...chainActivity.map(a => a.id))

                        // Convert to local activity format and merge
                        setActivityFeed(prev => {
                            const newItems: ActivityItem[] = newActivities.map(a => ({
                                id: a.id,
                                playerName: a.playerName,
                                avatar: AVATARS[a.playerName.charCodeAt(0) % AVATARS.length], // Derive avatar from name
                                isCorrect: a.isCorrect,
                                points: a.points,
                                time: a.responseTimeMs,
                                streak: a.streak
                            }))

                            // Merge new items at the beginning, remove duplicates, keep last 8
                            const merged = [...newItems, ...prev]
                            const unique = merged.filter((item, idx) =>
                                merged.findIndex(i => i.id === item.id) === idx
                            )
                            return unique.slice(0, 8)
                        })
                    }
                } catch (error) {
                    console.error('[Activity Poll] Error:', error)
                }
            }, 1500) // Poll every 1.5 seconds

            return () => clearInterval(activityInterval)
        }
    }, [quizState.status, showResult, quizState.leaderboard, isDemo])

    // Keyboard navigation for answers (A, B, C, D keys)
    useEffect(() => {
        if (quizState.status !== 'InProgress' || selectedAnswer !== null || showResult || quizState.isSpectator) return

        const handleKeyPress = (e: KeyboardEvent) => {
            const key = e.key.toUpperCase()
            const keyMap: Record<string, number> = { 'A': 0, 'B': 1, 'C': 2, 'D': 3, '1': 0, '2': 1, '3': 2, '4': 3 }
            if (key in keyMap) {
                handleAnswer(keyMap[key])
            }
        }

        window.addEventListener('keydown', handleKeyPress)
        return () => window.removeEventListener('keydown', handleKeyPress)
    }, [quizState.status, selectedAnswer, showResult, quizState.isSpectator])

    const handleAnswer = async (index: number) => {
        if (selectedAnswer !== null || showResult) return
        initAudio()
        setSelectedAnswer(index)
        const qTimeLimit = currentQuestion?.timeLimitSecs || 15
        const responseTime = (qTimeLimit - timeLeft) * 1000 + Math.floor(Math.random() * 500)
        setAnswerTime(responseTime)

        // CRITICAL: Stop the timer immediately after answering
        // This prevents the "waiting for timer" feeling
        setTimeLeft(0)

        // Submit to chain with player name for proper identification
        if (!isDemo) await lineraApi.submitAnswer(index, playerName)

        const letters = ['A', 'B', 'C', 'D'] as const
        setAnswerDistribution(prev => ({ ...prev, [letters[index]]: prev[letters[index]] + 1 }))

        // CRITICAL FIX: In LIVE mode, only hosts know the correct answer
        // Non-hosts should not trust local correctAnswer (it's 0 by default)
        // For hosts: currentQuestion.correctAnswer is real (from quiz creation)
        // For players: currentQuestion.correctAnswer is 0 (chain doesn't expose it)
        // The chain will verify and update scores correctly - we just show "Submitted" feedback
        let isCorrect: boolean
        let points = 0
        let newStreak = playerStreak

        if (isDemo || quizState.isHost) {
            // DEMO mode or HOST: We know the correct answer locally
            isCorrect = index === currentQuestion.correctAnswer
        } else {
            // LIVE mode PLAYER: We don't know if correct - chain will tell us via activity feed
            // Show neutral "answer submitted" feedback, chain scores are authoritative
            // For now, assume success for UI responsiveness - chain polling will update real scores
            isCorrect = false // Conservative - chain will update if correct
            console.log('[Answer] LIVE mode player - submitted answer', index, '- waiting for chain verification')
        }

        if (isCorrect) {
            points = Math.max(100, 500 - Math.floor(responseTime / 50))
            newStreak = playerStreak + 1
            if (newStreak >= 2) { points += newStreak * 25; setShowStreakBonus(true); if (soundEnabled) sounds.streak() }
            else { if (soundEnabled) sounds.correct() }
            setPlayerStreak(newStreak)
            setPlayerScore(prev => prev + points)
            confetti.burst(undefined, undefined, 30)
        } else {
            if (soundEnabled && (isDemo || quizState.isHost)) sounds.wrong()
            // In LIVE player mode, play neutral sound instead of wrong
            if (!isDemo && !quizState.isHost && soundEnabled) sounds.countdown()
            setPlayerStreak(0)
            newStreak = 0
        }

        setActivityFeed(prev => [{ id: Date.now(), playerName, avatar: playerAvatar, isCorrect, points, time: responseTime, streak: newStreak }, ...prev].slice(0, 8))

        // Show result immediately (reduced delay from 500ms to 100ms for snappier feedback)
        setTimeout(() => {
            setShowResult(true)
            // Only simulate answer distribution in DEMO mode
            if (isDemo) {
                setAnswerDistribution(prev => ({ A: prev.A + Math.floor(Math.random() * 20) + 5, B: prev.B + Math.floor(Math.random() * 20) + 5, C: prev.C + Math.floor(Math.random() * 20) + 5, D: prev.D + Math.floor(Math.random() * 20) + 5 }))
            }
            updateLeaderboard(points, isCorrect)
        }, 100)
    }

    // Use question's time limit for timer calculations, default to 15
    const questionTimeLimit = currentQuestion?.timeLimitSecs || 15
    const timerProgress = (timeLeft / questionTimeLimit) * 100
    const timerColor = timeLeft <= 5 ? 'var(--accent-red)' : timeLeft <= 10 ? 'var(--accent-orange)' : 'var(--accent-primary)'
    const timerPulse = timeLeft <= 5 && !showResult

    const SoundToggle = () => (
        <button onClick={() => { initAudio(); setSoundEnabled(!soundEnabled) }} className="sound-toggle" title={soundEnabled ? 'Mute' : 'Unmute'}>{soundEnabled ? '🔊' : '🔇'}</button>
    )

    const ConnectionBadge = () => (
        <span className="badge" style={{ background: isDemo ? 'rgba(139, 92, 246, 0.2)' : 'rgba(16, 185, 129, 0.2)', color: isDemo ? 'var(--accent-purple)' : 'var(--accent-green)' }}>
            {isDemo ? '🎮 DEMO' : '⛓️ LINERA'}
        </span>
    )

    // Save to global leaderboard when game finishes
    useEffect(() => {
        if (quizState.status === 'Finished' && !hasUpdatedGlobalLeaderboard.current && !quizState.isSpectator) {
            hasUpdatedGlobalLeaderboard.current = true

            // If host, save ALL players to global leaderboard (from blockchain data)
            if (quizState.isHost) {
                quizState.leaderboard.forEach((entry, idx) => {
                    // Skip generic names like "You", "Host", or placeholder names
                    if (entry.name === "You" || entry.name === "Host" || entry.name === "You (Host)") return
                    const isWinner = idx === 0
                    GlobalLeaderboardManager.updatePlayer(entry.name, entry.score, isWinner)
                })
            } else if (playerName !== "You" && playerName !== "Host") {
                // Non-host: save only own score
                const playerEntry = quizState.leaderboard.find(e => e.name === playerName)
                const playerRank = quizState.leaderboard.findIndex(e => e.name === playerName) + 1
                const isWinner = playerRank === 1
                // Use the leaderboard score (from blockchain) as the source of truth
                const scoreToSave = playerEntry?.score ?? playerScore
                GlobalLeaderboardManager.updatePlayer(playerName, scoreToSave, isWinner)
            }
        }
    }, [quizState.status, quizState.isSpectator, quizState.isHost, playerName, playerScore, quizState.leaderboard])

    // =========== RENDER ===========

    // HOME SCREEN
    if (quizState.status === 'Home') {
        return (
            <div className="app-container" onClick={initAudio}>
                {showTutorial && <Tutorial onComplete={completeTutorial} />}
                {isLoading && <LoadingOverlay text={loadingText} />}
                <header className="header">
                    <div className="logo">⚡ Quiz Arena</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <button className="btn-skip" onClick={() => setShowTutorial(true)} title="How to play">❓</button>
                        <SoundToggle /><ConnectionBadge />
                    </div>
                </header>
                <main className="home-screen">
                    <div className="hero">
                        <h1>⚡ Quiz Arena</h1>
                        <p className="tagline">Real-time multiplayer trivia on Linera</p>
                    </div>
                    {error && <ErrorMessage message={error} onDismiss={() => setError(null)} />}
                    <div className="home-buttons">
                        <button className="btn-primary btn-large" onClick={() => setQuizState(prev => ({ ...prev, status: 'CreateQuiz' }))}>
                            <span className="btn-icon">📝</span>
                            <span>Create Quiz</span>
                            <span className="btn-subtitle">Host a game for others</span>
                        </button>
                        <button className="btn-secondary btn-large" onClick={() => setQuizState(prev => ({ ...prev, status: 'JoinQuiz' }))}>
                            <span className="btn-icon">🎮</span>
                            <span>Join Quiz</span>
                            <span className="btn-subtitle">Enter a game PIN</span>
                        </button>
                    </div>
                    {!isDemo && (
                        <p className="chain-info">Connected to Linera • Chain: {getLineraConfig().hostChainId.slice(0, 12)}...</p>
                    )}
                </main>
            </div>
        )
    }

    // CREATE QUIZ SCREEN
    if (quizState.status === 'CreateQuiz') {
        return (
            <div className="app-container" onClick={initAudio}>
                <header className="header">
                    <button className="back-btn" onClick={() => setQuizState(prev => ({ ...prev, status: 'Home' }))}>← Back</button>
                    <div className="logo">⚡ Quiz Arena</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><SoundToggle /><ConnectionBadge /></div>
                </header>
                <main style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
                    <QuizCreator onComplete={handleCreateQuiz} />
                </main>
            </div>
        )
    }

    // JOIN QUIZ SCREEN
    if (quizState.status === 'JoinQuiz') {
        return (
            <div className="app-container" onClick={initAudio}>
                <header className="header">
                    <button className="back-btn" onClick={() => setQuizState(prev => ({ ...prev, status: 'Home' }))}>← Back</button>
                    <div className="logo">⚡ Quiz Arena</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><SoundToggle /><ConnectionBadge /></div>
                </header>
                <main style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
                    <div className="card" style={{ maxWidth: '400px', width: '100%' }}>
                        <JoinQuizScreen onJoin={handleJoinQuiz} onSpectate={handleSpectate} />
                    </div>
                </main>
            </div>
        )
    }

    // LOBBY SCREEN
    if (quizState.status === 'Lobby') {
        return (
            <div className="app-container" onClick={initAudio}>
                <header className="header">
                    <div className="logo">⚡ Quiz Arena</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><SoundToggle /><ConnectionBadge /></div>
                </header>
                <main style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
                    <WaitingLobby players={quizState.leaderboard} gamePin={quizState.gamePin} isHost={quizState.isHost} onStart={startGame} />
                </main>
            </div>
        )
    }

    // COUNTDOWN SCREEN
    if (quizState.status === 'WaitingForPlayers') {
        return (
            <div className="app-container" onClick={initAudio}>
                <header className="header">
                    <div className="logo">⚡ Quiz Arena</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><SoundToggle /><ConnectionBadge /></div>
                </header>
                <main style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
                    <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                        <h2 style={{ marginBottom: '2rem' }}>Get Ready!</h2>
                        <div className={`countdown-number ${countdown <= 1 ? 'pulse' : ''}`}>{countdown}</div>
                        <p style={{ color: 'var(--text-muted)', marginTop: '1rem' }}>{quizState.totalQuestions} questions • timed rounds</p>
                    </div>
                </main>
            </div>
        )
    }

    // TOURNAMENT BREAK SCREEN
    if (quizState.status === 'TournamentBreak' && quizState.tournament?.enabled) {
        return (
            <div className="app-container">
                <header className="header">
                    <div className="logo">🏆 Tournament</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <SoundToggle /><ConnectionBadge />
                        <span className="badge" style={{ background: 'rgba(251, 191, 36, 0.2)', color: 'var(--accent-gold)' }}>
                            ROUND {quizState.tournament.currentRound}/{quizState.tournament.totalRounds}
                        </span>
                    </div>
                </header>
                <main style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
                    <TournamentBreak
                        currentRound={quizState.tournament.currentRound}
                        totalRounds={quizState.tournament.totalRounds}
                        leaderboard={quizState.leaderboard}
                        eliminatedPlayers={quizState.tournament.eliminatedPlayers}
                        eliminationMode={quizState.tournament.eliminationMode}
                        onNextRound={() => {
                            setQuizState(prev => ({
                                ...prev,
                                status: 'InProgress',
                                currentQuestion: 0,
                                tournament: prev.tournament ? {
                                    ...prev.tournament,
                                    currentRound: prev.tournament.currentRound + 1
                                } : undefined
                            }))
                        }}
                    />
                </main>
            </div>
        )
    }

    // FINISHED SCREEN
    if (quizState.status === 'Finished') {
        const winner = quizState.leaderboard[0]
        // Find the player's entry in the leaderboard to get the authoritative score
        const playerEntry = quizState.leaderboard.find(e => e.name === playerName || e.name === "Host")
        const playerRank = quizState.leaderboard.findIndex(e => e.name === playerName || e.name === "Host") + 1
        // Use the leaderboard score (from blockchain) as the source of truth, fallback to local playerScore
        const finalScore = playerEntry?.score ?? playerScore

        const globalStats = GlobalLeaderboardManager.getPlayerStats(playerName)
        const topPlayers = GlobalLeaderboardManager.getTopPlayers(5)

        return (
            <div className="app-container">
                <header className="header">
                    <div className="logo">⚡ Quiz Arena</div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}><SoundToggle /><ConnectionBadge /><span className="badge" style={{ background: 'rgba(16, 185, 129, 0.2)', color: 'var(--accent-green)' }}>FINISHED</span></div>
                </header>
                <main style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh' }}>
                    <div className="card animate-slide-up" style={{ textAlign: 'center', padding: '2rem', maxWidth: '700px', width: '100%' }}>
                        <h2 style={{ marginBottom: '1rem', color: 'var(--accent-gold)' }}>
                            {quizState.tournament?.enabled ? '🏆 Tournament Complete!' : `🏆 ${winner?.name || 'Winner'} Wins!`}
                        </h2>
                        <Podium top3={quizState.leaderboard.slice(0, 3)} />
                        <div style={{ background: 'rgba(16, 185, 129, 0.1)', borderRadius: '1rem', padding: '1.5rem', marginTop: '2rem' }}>
                            <div style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Your Score</div>
                            <div className="score-display">{finalScore}</div>
                            <div style={{ color: 'var(--text-muted)' }}>Rank #{playerRank || 1}</div>
                        </div>

                        {/* Game Results - All Players from Current Game */}
                        {quizState.leaderboard.length > 0 && (
                            <div style={{ marginTop: '1.5rem', textAlign: 'left' }}>
                                <div style={{ color: 'var(--text-secondary)', fontWeight: 'bold', marginBottom: '0.75rem', textAlign: 'center' }}>
                                    🏆 Game Results ({quizState.leaderboard.length} player{quizState.leaderboard.length !== 1 ? 's' : ''})
                                </div>
                                <div className="leaderboard">
                                    {quizState.leaderboard.map((entry, idx) => (
                                        <div key={entry.name} className={`leaderboard-item ${entry.name === playerName || entry.name === "Host" ? 'highlight' : ''}`}>
                                            <span className={`leaderboard-rank ${idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : ''}`}>{idx + 1}</span>
                                            <span className="leaderboard-avatar">{entry.avatar}</span>
                                            <span className="leaderboard-name">{entry.name}</span>
                                            <span className="leaderboard-score">{entry.score}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* All-Time Stats Section */}
                        {globalStats && (
                            <div style={{ background: 'rgba(139, 92, 246, 0.1)', borderRadius: '1rem', padding: '1rem', marginTop: '1.5rem' }}>
                                <div style={{ color: 'var(--accent-purple)', fontWeight: 'bold', marginBottom: '0.75rem' }}>📊 Your All-Time Stats</div>
                                <div style={{ display: 'flex', justifyContent: 'center', gap: '2rem', flexWrap: 'wrap' }}>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-primary)' }}>{globalStats.totalScore}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Total Points</div>
                                    </div>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-gold)' }}>{globalStats.wins}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Wins</div>
                                    </div>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>{globalStats.gamesPlayed}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Games Played</div>
                                    </div>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--accent-secondary)' }}>#{globalStats.rank}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Global Rank</div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Global Leaderboard */}
                        {topPlayers.length > 0 && (
                            <div style={{ marginTop: '1.5rem', textAlign: 'left' }}>
                                <div style={{ color: 'var(--text-secondary)', fontWeight: 'bold', marginBottom: '0.75rem', textAlign: 'center' }}>🌍 Global Leaderboard</div>
                                <div className="leaderboard">
                                    {topPlayers.map((player, idx) => (
                                        <div key={player.name} className={`leaderboard-item ${player.name === playerName ? 'highlight' : ''}`}>
                                            <span className={`leaderboard-rank ${idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : ''}`}>{idx + 1}</span>
                                            <span className="leaderboard-name">{player.name}</span>
                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{player.gamesPlayed} games</span>
                                            <span className="leaderboard-score">{player.totalScore}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <button onClick={() => window.location.reload()} className="play-again-btn">🔄 Play Again</button>
                    </div>
                </main>
            </div>
        )
    }

    // MAIN GAME SCREEN
    return (
        <div className="app-container" onClick={initAudio}>
            <header className="header">
                <div className="logo">⚡ Quiz Arena</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <SoundToggle /><ConnectionBadge />
                    {quizState.isSpectator ? (
                        <span className="spectator-badge">👁️ SPECTATING</span>
                    ) : (
                        <>
                            <span className="badge badge-live">● LIVE</span>
                            <span className="mono score-header">{playerAvatar} {playerScore}</span>
                            {playerStreak >= 2 && <span className="streak-indicator">🔥{playerStreak}</span>}
                        </>
                    )}
                </div>
            </header>
            {quizState.isHost && <HostControlBar onSkip={skipQuestion} onEnd={endQuiz} questionNum={quizState.currentQuestion + 1} totalQuestions={quizState.totalQuestions} />}
            {quizState.isSpectator && <div className="spectator-banner">👁️ You are watching as a spectator. Answers are revealed after each question.</div>}
            <ProgressBar current={quizState.currentQuestion} total={quizState.totalQuestions} />
            {showStreakBonus && !quizState.isSpectator && <StreakBadge streak={playerStreak} />}
            <main className="main-grid">
                <div className="card question-card animate-slide-up" key={quizState.currentQuestion}>
                    {/* BUG FIX #24: Show loading state when question not loaded yet (prevents default question flicker) */}
                    {!currentQuestion ? (
                        <div style={{ textAlign: 'center', padding: '3rem' }}>
                            <div className="timer-circle pulse" style={{ margin: '0 auto 1rem', '--progress': '50%', '--timer-color': '#00ff88' } as React.CSSProperties}>
                                <div className="timer-value" style={{ color: '#00ff88' }}>...</div>
                            </div>
                            <p style={{ color: '#888' }}>Loading question from blockchain...</p>
                        </div>
                    ) : (
                        <>
                            <div className="question-header">
                                <div className="question-number">Question {quizState.currentQuestion + 1} of {quizState.totalQuestions}</div>
                                <div className="question-meta">
                                    {currentQuestion.category && (
                                        <span className="category-badge">{currentQuestion.category}</span>
                                    )}
                                    {currentQuestion.difficulty && (
                                        <span className={`difficulty-badge difficulty-${currentQuestion.difficulty.toLowerCase()}`}>
                                            {currentQuestion.difficulty}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <div className="timer" style={{ marginBottom: '2rem' }}>
                                <div className={`timer-circle ${timerPulse ? 'pulse' : ''}`} style={{ '--progress': `${timerProgress}%`, '--timer-color': timerColor } as React.CSSProperties}>
                                    <div className="timer-value" style={{ color: timerColor }}>{timeLeft}</div>
                                </div>
                            </div>
                            <h2 className="question-text">{currentQuestion.text}</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '600px', margin: '0 auto' }}>
                        {currentQuestion.options.map((option, idx) => {
                            const letter = String.fromCharCode(65 + idx)
                            const isSelected = selectedAnswer === idx
                            const isCorrect = idx === currentQuestion.correctAnswer
                            const showCorrectHighlight = showResult && isCorrect
                            const showWrongHighlight = showResult && isSelected && !isCorrect
                            // Spectators can't click answers
                            const isDisabled = selectedAnswer !== null || quizState.isSpectator
                            return (
                                <button key={idx} className={`answer-btn ${showCorrectHighlight ? 'correct' : ''} ${showWrongHighlight ? 'wrong' : ''} ${isSelected && !showResult ? 'selected' : ''}`} onClick={() => handleAnswer(idx)} disabled={isDisabled}>
                                    <span className="answer-letter">{letter}</span><span>{option}</span>{showResult && isCorrect && <span style={{ marginLeft: 'auto' }}>✓</span>}
                                </button>
                            )
                        })}
                    </div>
                    {!showResult && !quizState.isSpectator && selectedAnswer === null && (
                        <div className="keyboard-hint">
                            <span>Press</span>
                            <kbd>A</kbd><kbd>B</kbd><kbd>C</kbd><kbd>D</kbd>
                            <span>to answer</span>
                        </div>
                    )}
                    {showResult && (
                        <div className="result-feedback animate-slide-up">
                            {selectedAnswer === currentQuestion.correctAnswer ? (<div className="result-correct">✓ Correct! +{Math.max(100, 500 - Math.floor((answerTime || 0) / 50))} pts{playerStreak >= 2 && <span className="streak-bonus-inline"> +{playerStreak * 25}</span>}</div>) : selectedAnswer !== null ? (<div className="result-wrong">✗ Wrong</div>) : (<div className="result-timeout">⏱ Time's up!</div>)}
                            <AnswerDistributionGraph distribution={answerDistribution} correctAnswer={currentQuestion.correctAnswer} />
                            <div className="result-next">Next in 2s...</div>
                        </div>
                    )}
                        </>
                    )}
                </div>
                <aside style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div className="card">
                        <h3 style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>🏆 Leaderboard</h3>
                        <div className="leaderboard">
                            {quizState.leaderboard.map((entry) => (
                                <div key={entry.name} className={`leaderboard-item ${entry.name === playerName ? 'highlight' : ''}`}>
                                    <span className={`leaderboard-rank ${entry.rank === 1 ? 'gold' : entry.rank === 2 ? 'silver' : entry.rank === 3 ? 'bronze' : ''}`}>{entry.rank}</span>
                                    <span className="leaderboard-avatar">{entry.avatar}</span>
                                    <span className="leaderboard-name">{entry.name}{entry.streak >= 2 && <span className="mini-streak">🔥{entry.streak}</span>}</span>
                                    <span className="leaderboard-score">{entry.score}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="card">
                        <h3 style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>⚡ Live Activity</h3>
                        <div className="activity-feed">
                            {activityFeed.length === 0 ? (<div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>Waiting...</div>) : (
                                activityFeed.map((item) => (<div key={item.id} className={`activity-item ${item.isCorrect ? 'correct' : 'wrong'}`}><span>{item.avatar}</span><span>{item.playerName}</span><span className="mono">{item.isCorrect ? `+${item.points}` : '+0'}</span>{item.streak && item.streak >= 2 && <span className="mini-streak">🔥{item.streak}</span>}<span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: '0.75rem' }}>{item.time}ms</span></div>))
                            )}
                        </div>
                    </div>
                </aside>
            </main>
            <footer style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem' }}>Built on <span style={{ color: 'var(--accent-primary)' }}>Linera</span></footer>
        </div>
    )
}

export default App
