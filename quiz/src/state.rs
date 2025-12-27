//! Quiz Arena - State Views
//!
//! Defines the on-chain state for quiz games using Linera views.

use linera_sdk::{
    linera_base_types::{ChainId, Timestamp},
    views::{linera_views, MapView, RegisterView, RootView, ViewStorageContext},
};
use quiz::{ActivityEntry, Answer, GlobalPlayerStats, LeaderboardEntry, PlayerAchievements, PlayerInfo, Question, QuestionPublic, QuizStatus};

/// Quiz state stored on-chain
#[derive(RootView)]
#[view(context = ViewStorageContext)]
pub struct QuizState {
    /// Quiz title/name
    pub title: RegisterView<String>,

    /// Host chain ID (quiz master)
    pub host_chain: RegisterView<Option<ChainId>>,

    /// Current quiz status
    pub status: RegisterView<QuizStatus>,

    /// All questions (only host has correct answers)
    pub questions: RegisterView<Vec<Question>>,

    /// Current question index (0-based)
    pub current_question: RegisterView<u32>,

    /// When current question started
    pub question_start_time: RegisterView<Option<Timestamp>>,

    /// Players registered for this quiz (MapView for cross-chain)
    pub players: MapView<ChainId, PlayerInfo>,

    /// Simple players list (for same-chain demo mode)
    pub players_list: RegisterView<Vec<PlayerInfo>>,

    /// Answers for current round (cleared each question)
    pub current_answers: MapView<ChainId, Answer>,

    /// Sorted leaderboard
    pub leaderboard: RegisterView<Vec<LeaderboardEntry>>,

    /// Total questions count
    pub total_questions: RegisterView<u32>,

    /// Recent activity feed (last 20 actions) - for live activity sync
    pub activity_feed: RegisterView<Vec<ActivityEntry>>,

    // === Player-side state (for player chains) ===

    /// Which host chain this player is subscribed to
    pub subscribed_host: RegisterView<Option<ChainId>>,

    /// Current question being shown (on player chain)
    pub current_question_data: RegisterView<Option<QuestionPublic>>,

    /// Has this player answered current question?
    pub has_answered: RegisterView<bool>,

    /// Player's own score (local copy)
    pub my_score: RegisterView<u32>,

    // === Global Persistent Leaderboard ===

    /// Global leaderboard tracking lifetime stats per player
    pub global_leaderboard: MapView<ChainId, GlobalPlayerStats>,

    /// Maximum leaderboard size (configurable, default 200)
    pub leaderboard_size_limit: RegisterView<usize>,

    // === Achievement tracking ===

    /// Player achievements indexed by chain ID
    pub achievements: MapView<ChainId, PlayerAchievements>,

    /// Local player's own achievements (on player chain)
    pub my_achievements: RegisterView<PlayerAchievements>,

    /// Track which questions have been answered by which players (same-chain mode)
    /// Key: (player_chain_string, question_index) -> answered
    pub answered_questions: MapView<(String, u32), bool>,
}
