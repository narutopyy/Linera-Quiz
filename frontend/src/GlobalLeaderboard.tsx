import { useState, useEffect } from 'react'
import { lineraApi } from './linera'

// Global player stats interface (matches Rust GlobalPlayerStats)
interface GlobalPlayerStats {
    player_name: string
    chain_id: string
    total_quizzes_played: number
    total_quizzes_won: number
    total_questions_answered: number
    total_correct_answers: number
    highest_score: number
    average_score: number
    win_rate: number
    accuracy: number
    last_played: { micros: number }
}

// Rank badge component based on leaderboard position
function RankBadge({ rank }: { rank: number }) {
    if (rank <= 10) {
        return <span className="rank-badge top-10">Top 10</span>
    } else if (rank <= 50) {
        return <span className="rank-badge top-50">Top 50</span>
    } else if (rank <= 100) {
        return <span className="rank-badge top-100">Top 100</span>
    }
    return null
}

// Player stats card component
function PlayerStatsCard({ stats, rank }: { stats: GlobalPlayerStats, rank: number }) {
    const formatDate = (micros: number) => {
        const date = new Date(micros / 1000)
        const now = new Date()
        const diffMs = now.getTime() - date.getTime()
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

        if (diffDays === 0) return 'Today'
        if (diffDays === 1) return 'Yesterday'
        if (diffDays < 7) return `${diffDays} days ago`
        return date.toLocaleDateString()
    }

    return (
        <div className="player-stats-card">
            <div className="stats-header">
                <div className="stats-rank">#{rank}</div>
                <div className="stats-player-info">
                    <div className="stats-player-name">{stats.player_name}</div>
                    <div className="stats-chain-id">{stats.chain_id.substring(0, 12)}...</div>
                </div>
                <RankBadge rank={rank} />
            </div>

            <div className="stats-grid">
                <div className="stat-item">
                    <div className="stat-value">{stats.total_quizzes_won}</div>
                    <div className="stat-label">Wins</div>
                </div>
                <div className="stat-item">
                    <div className="stat-value">{stats.win_rate.toFixed(1)}%</div>
                    <div className="stat-label">Win Rate</div>
                </div>
                <div className="stat-item">
                    <div className="stat-value">{stats.accuracy.toFixed(1)}%</div>
                    <div className="stat-label">Accuracy</div>
                </div>
                <div className="stat-item">
                    <div className="stat-value">{stats.highest_score}</div>
                    <div className="stat-label">Best Score</div>
                </div>
            </div>

            <div className="stats-details">
                <div className="detail-row">
                    <span>Total Quizzes:</span>
                    <span>{stats.total_quizzes_played}</span>
                </div>
                <div className="detail-row">
                    <span>Questions Answered:</span>
                    <span>{stats.total_questions_answered}</span>
                </div>
                <div className="detail-row">
                    <span>Correct Answers:</span>
                    <span>{stats.total_correct_answers}</span>
                </div>
                <div className="detail-row">
                    <span>Average Score:</span>
                    <span>{stats.average_score.toFixed(1)}</span>
                </div>
                <div className="detail-row">
                    <span>Last Played:</span>
                    <span>{formatDate(stats.last_played.micros)}</span>
                </div>
            </div>
        </div>
    )
}

// Global Leaderboard Component
export function GlobalLeaderboard({ onClose, myChainId }: { onClose: () => void, myChainId?: string }) {
    const [stats, setStats] = useState<GlobalPlayerStats[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [limit, setLimit] = useState(50)
    const [myStats, setMyStats] = useState<GlobalPlayerStats | null>(null)

    useEffect(() => {
        loadGlobalLeaderboard()
    }, [limit])

    useEffect(() => {
        if (myChainId) {
            loadMyStats()
        }
    }, [myChainId])

    const loadGlobalLeaderboard = async () => {
        try {
            setLoading(true)
            setError(null)

            const query = `
                query {
                    globalLeaderboard(limit: ${limit}) {
                        player_name
                        chain_id
                        total_quizzes_played
                        total_quizzes_won
                        total_questions_answered
                        total_correct_answers
                        highest_score
                        average_score
                        win_rate
                        accuracy
                        last_played {
                            micros
                        }
                    }
                }
            `

            const result = await lineraApi.query(query)
            setStats(result.globalLeaderboard || [])
        } catch (err) {
            console.error('Failed to load global leaderboard:', err)
            setError('Failed to load leaderboard. Please try again.')
        } finally {
            setLoading(false)
        }
    }

    const loadMyStats = async () => {
        if (!myChainId) return

        try {
            const query = `
                query {
                    playerStats(chainId: "${myChainId}") {
                        player_name
                        chain_id
                        total_quizzes_played
                        total_quizzes_won
                        total_questions_answered
                        total_correct_answers
                        highest_score
                        average_score
                        win_rate
                        accuracy
                        last_played {
                            micros
                        }
                    }
                }
            `

            const result = await lineraApi.query(query)
            setMyStats(result.playerStats)
        } catch (err) {
            console.error('Failed to load player stats:', err)
        }
    }

    return (
        <div className="global-leaderboard-overlay">
            <div className="global-leaderboard-modal">
                <div className="modal-header">
                    <h2>🏆 Global Leaderboard</h2>
                    <button className="close-btn" onClick={onClose}>✕</button>
                </div>

                {error && (
                    <div className="error-banner">
                        <span>⚠️ {error}</span>
                        <button onClick={loadGlobalLeaderboard}>Retry</button>
                    </div>
                )}

                {myStats && (
                    <div className="my-stats-section">
                        <h3>Your Global Stats</h3>
                        <PlayerStatsCard
                            stats={myStats}
                            rank={stats.findIndex(s => s.chain_id === myChainId) + 1 || stats.length + 1}
                        />
                    </div>
                )}

                <div className="leaderboard-controls">
                    <label>
                        Show top:
                        <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                            <option value={10}>10</option>
                            <option value={25}>25</option>
                            <option value={50}>50</option>
                            <option value={100}>100</option>
                            <option value={200}>200 (Max)</option>
                        </select>
                    </label>
                    <button onClick={loadGlobalLeaderboard} disabled={loading}>
                        🔄 Refresh
                    </button>
                </div>

                {loading ? (
                    <div className="loading-container">
                        <div className="loading-spinner" />
                        <p>Loading global leaderboard...</p>
                    </div>
                ) : stats.length === 0 ? (
                    <div className="empty-state">
                        <p>No players yet. Be the first to compete!</p>
                    </div>
                ) : (
                    <div className="leaderboard-list">
                        {stats.map((playerStats, index) => (
                            <PlayerStatsCard
                                key={playerStats.chain_id}
                                stats={playerStats}
                                rank={index + 1}
                            />
                        ))}
                    </div>
                )}
            </div>

            <style>{`
                .global-leaderboard-overlay {
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background: rgba(0, 0, 0, 0.7);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 1000;
                    padding: 1rem;
                }

                .global-leaderboard-modal {
                    background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
                    border-radius: 1rem;
                    max-width: 800px;
                    width: 100%;
                    max-height: 90vh;
                    overflow-y: auto;
                    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
                }

                .modal-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 1.5rem;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                }

                .modal-header h2 {
                    margin: 0;
                    color: #fff;
                    font-size: 1.5rem;
                }

                .close-btn {
                    background: transparent;
                    border: none;
                    color: #fff;
                    font-size: 1.5rem;
                    cursor: pointer;
                    padding: 0.5rem;
                    opacity: 0.7;
                    transition: opacity 0.2s;
                }

                .close-btn:hover {
                    opacity: 1;
                }

                .error-banner {
                    background: rgba(255, 59, 48, 0.2);
                    border: 1px solid rgba(255, 59, 48, 0.5);
                    padding: 1rem;
                    margin: 1rem;
                    border-radius: 0.5rem;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    color: #ff3b30;
                }

                .my-stats-section {
                    padding: 1rem;
                    background: rgba(52, 199, 89, 0.1);
                    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                }

                .my-stats-section h3 {
                    margin: 0 0 1rem 0;
                    color: #34c759;
                }

                .leaderboard-controls {
                    padding: 1rem;
                    display: flex;
                    gap: 1rem;
                    align-items: center;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
                }

                .leaderboard-controls label {
                    color: #fff;
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                }

                .leaderboard-controls select {
                    background: rgba(255, 255, 255, 0.1);
                    border: 1px solid rgba(255, 255, 255, 0.2);
                    color: #fff;
                    padding: 0.5rem;
                    border-radius: 0.25rem;
                }

                .leaderboard-controls button {
                    background: rgba(52, 199, 89, 0.2);
                    border: 1px solid #34c759;
                    color: #34c759;
                    padding: 0.5rem 1rem;
                    border-radius: 0.25rem;
                    cursor: pointer;
                    transition: all 0.2s;
                }

                .leaderboard-controls button:hover:not(:disabled) {
                    background: rgba(52, 199, 89, 0.3);
                }

                .leaderboard-controls button:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                .loading-container {
                    padding: 3rem;
                    text-align: center;
                    color: #fff;
                }

                .empty-state {
                    padding: 3rem;
                    text-align: center;
                    color: rgba(255, 255, 255, 0.6);
                }

                .leaderboard-list {
                    padding: 1rem;
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                }

                .player-stats-card {
                    background: rgba(255, 255, 255, 0.05);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 0.75rem;
                    padding: 1rem;
                    transition: all 0.2s;
                }

                .player-stats-card:hover {
                    background: rgba(255, 255, 255, 0.08);
                    border-color: rgba(255, 255, 255, 0.2);
                    transform: translateY(-2px);
                }

                .stats-header {
                    display: flex;
                    align-items: center;
                    gap: 1rem;
                    margin-bottom: 1rem;
                }

                .stats-rank {
                    font-size: 2rem;
                    font-weight: bold;
                    color: #ffd60a;
                    min-width: 60px;
                    text-align: center;
                }

                .stats-player-info {
                    flex: 1;
                }

                .stats-player-name {
                    font-size: 1.25rem;
                    font-weight: bold;
                    color: #fff;
                }

                .stats-chain-id {
                    font-size: 0.875rem;
                    color: rgba(255, 255, 255, 0.5);
                    font-family: monospace;
                }

                .rank-badge {
                    padding: 0.25rem 0.75rem;
                    border-radius: 1rem;
                    font-size: 0.75rem;
                    font-weight: bold;
                }

                .rank-badge.top-10 {
                    background: linear-gradient(135deg, #ffd60a, #ff9500);
                    color: #000;
                }

                .rank-badge.top-50 {
                    background: linear-gradient(135deg, #c0c0c0, #808080);
                    color: #fff;
                }

                .rank-badge.top-100 {
                    background: linear-gradient(135deg, #cd7f32, #8b4513);
                    color: #fff;
                }

                .stats-grid {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 1rem;
                    margin-bottom: 1rem;
                }

                .stat-item {
                    text-align: center;
                    padding: 0.75rem;
                    background: rgba(0, 0, 0, 0.2);
                    border-radius: 0.5rem;
                }

                .stat-value {
                    font-size: 1.5rem;
                    font-weight: bold;
                    color: #34c759;
                }

                .stat-label {
                    font-size: 0.75rem;
                    color: rgba(255, 255, 255, 0.6);
                    margin-top: 0.25rem;
                }

                .stats-details {
                    display: flex;
                    flex-direction: column;
                    gap: 0.5rem;
                    padding-top: 1rem;
                    border-top: 1px solid rgba(255, 255, 255, 0.1);
                }

                .detail-row {
                    display: flex;
                    justify-content: space-between;
                    color: rgba(255, 255, 255, 0.8);
                    font-size: 0.875rem;
                }

                .detail-row span:first-child {
                    color: rgba(255, 255, 255, 0.6);
                }

                @media (max-width: 600px) {
                    .stats-grid {
                        grid-template-columns: repeat(2, 1fr);
                    }
                }
            `}</style>
        </div>
    )
}
