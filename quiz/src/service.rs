//! Quiz Arena - GraphQL Service
//!
//! Exposes quiz state via GraphQL for frontend queries and operations.

#![cfg_attr(target_arch = "wasm32", no_main)]

mod state;

use std::sync::Arc;

use async_graphql::{EmptySubscription, InputObject, Object, Request, Response, Schema};
use linera_sdk::{
    linera_base_types::{ChainId, WithServiceAbi},
    views::View,
    Service, ServiceRuntime,
};
use quiz::{Achievement, ActivityEntry, GlobalPlayerStats, LeaderboardEntry, Operation, PlayerAchievements, PlayerInfo, Question, QuestionInput, QuestionPublic, QuizAbi, QuizStatus, QuizSummary};

use self::state::QuizState;

linera_sdk::service!(QuizService);

pub struct QuizService {
    state: Arc<QuizState>,
    runtime: Arc<ServiceRuntime<Self>>,
}

impl WithServiceAbi for QuizService {
    type Abi = QuizAbi;
}

impl Service for QuizService {
    type Parameters = ();

    async fn new(runtime: ServiceRuntime<Self>) -> Self {
        let state = QuizState::load(runtime.root_view_storage_context())
            .await
            .expect("Failed to load state");
        QuizService { 
            state: Arc::new(state),
            runtime: Arc::new(runtime),
        }
    }

    async fn handle_query(&self, request: Request) -> Response {
        // Clone all state data to avoid lifetime issues
        let title = self.state.title.get().clone();
        let status = *self.state.status.get();
        let current_question = *self.state.current_question.get();
        let total_questions = *self.state.total_questions.get();
        let leaderboard = self.state.leaderboard.get().clone();
        let players_list = self.state.players_list.get().clone();
        let questions = self.state.questions.get().clone();
        let current_question_data = self.state.current_question_data.get().clone();
        let has_answered = *self.state.has_answered.get();
        let my_score = *self.state.my_score.get();
        let host_chain = self.state.host_chain.get().map(|c| c.to_string());
        let subscribed_host = self.state.subscribed_host.get().map(|c| c.to_string());
        let activity_feed = self.state.activity_feed.get().clone();
        let my_achievements = self.state.my_achievements.get().clone();

        // Collect global leaderboard data
        let mut global_stats_list = Vec::new();
        self.state.global_leaderboard.for_each_index_value(|_chain, stats| {
            global_stats_list.push(stats.into_owned());
            Ok(())
        }).await.ok();

        // Sort global leaderboard by win_rate DESC, highest_score DESC, accuracy DESC
        global_stats_list.sort_by(|a, b| {
            let win_cmp = b.win_rate.partial_cmp(&a.win_rate).unwrap_or(std::cmp::Ordering::Equal);
            if win_cmp != std::cmp::Ordering::Equal {
                return win_cmp;
            }
            let score_cmp = b.highest_score.cmp(&a.highest_score);
            if score_cmp != std::cmp::Ordering::Equal {
                return score_cmp;
            }
            b.accuracy.partial_cmp(&a.accuracy).unwrap_or(std::cmp::Ordering::Equal)
        });

        let schema = Schema::build(
            QueryRoot {
                title,
                status,
                current_question,
                total_questions,
                leaderboard,
                players_list,
                questions,
                current_question_data,
                has_answered,
                my_score,
                host_chain,
                subscribed_host,
                activity_feed,
                my_achievements,
                global_stats_list,
                state: self.state.clone(),
            },
            MutationRoot {
                runtime: self.runtime.clone(),
            },
            EmptySubscription,
        )
        .finish();

        schema.execute(request).await
    }
}

/// GraphQL Query Root with owned data
struct QueryRoot {
    title: String,
    status: QuizStatus,
    current_question: u32,
    total_questions: u32,
    leaderboard: Vec<LeaderboardEntry>,
    players_list: Vec<PlayerInfo>,
    questions: Vec<Question>,
    current_question_data: Option<QuestionPublic>,
    has_answered: bool,
    my_score: u32,
    host_chain: Option<String>,
    subscribed_host: Option<String>,
    activity_feed: Vec<ActivityEntry>,
    my_achievements: PlayerAchievements,
    global_stats_list: Vec<GlobalPlayerStats>,
    state: Arc<QuizState>,
}

#[Object]
impl QueryRoot {
    /// Get quiz summary (title, status, players, current question)
    async fn quiz(&self) -> QuizSummary {
        QuizSummary {
            title: self.title.clone(),
            status: self.status,
            player_count: self.players_list.len() as u32,
            current_question: self.current_question,
            total_questions: self.total_questions,
            leaderboard: self.leaderboard.clone(),
        }
    }
    
    /// Get current status
    async fn status(&self) -> QuizStatus {
        self.status
    }
    
    /// Get player count
    async fn player_count(&self) -> u32 {
        self.players_list.len() as u32
    }
    
    /// Get current question (public version without answer)
    async fn current_question(&self) -> Option<QuestionPublic> {
        self.questions
            .get(self.current_question as usize)
            .map(|q| q.to_public(self.current_question))
    }
    
    /// Get current question for player (stored locally on player chain)
    async fn my_current_question(&self) -> Option<QuestionPublic> {
        self.current_question_data.clone()
    }
    
    /// Check if player has answered current question
    async fn has_answered(&self) -> bool {
        self.has_answered
    }
    
    /// Get player's score (on player chain)
    async fn my_score(&self) -> u32 {
        self.my_score
    }
    
    /// Get full leaderboard
    async fn leaderboard(&self) -> Vec<LeaderboardEntry> {
        self.leaderboard.clone()
    }
    
    /// Get all players as leaderboard entries
    async fn players(&self) -> Vec<LeaderboardEntry> {
        self.leaderboard.clone()
    }
    
    /// Get host chain ID
    async fn host_chain(&self) -> Option<String> {
        self.host_chain.clone()
    }
    
    /// Get subscribed host (for player chains)
    async fn subscribed_to(&self) -> Option<String> {
        self.subscribed_host.clone()
    }

    /// Get recent activity feed (last 20 actions from all players)
    async fn activity_feed(&self) -> Vec<ActivityEntry> {
        self.activity_feed.clone()
    }

    /// Get global leaderboard (top N players by win rate, score, accuracy)
    async fn global_leaderboard(&self, limit: Option<u32>) -> Vec<GlobalPlayerStats> {
        let max_limit = limit.unwrap_or(200) as usize;
        self.global_stats_list
            .iter()
            .take(max_limit.min(200))
            .cloned()
            .collect()
    }

    /// Get player's global statistics by chain ID
    async fn player_stats(&self, chain_id: String) -> Option<GlobalPlayerStats> {
        self.global_stats_list
            .iter()
            .find(|stats| stats.chain_id == chain_id)
            .cloned()
    }

    /// Get all global player stats (for admin/debug purposes)
    async fn all_player_stats(&self) -> Vec<GlobalPlayerStats> {
        self.global_stats_list.clone()
    }

    /// Get player's own achievements (on player chain)
    async fn my_achievements(&self) -> PlayerAchievements {
        self.my_achievements.clone()
    }

    /// Get achievements for a specific player by chain ID
    async fn player_achievements(&self, chain_id: String) -> Option<PlayerAchievements> {
        // Parse chain ID
        let parsed_chain_id: Result<ChainId, _> = chain_id.parse();
        let chain = match parsed_chain_id {
            Ok(id) => id,
            Err(_) => return None,
        };

        // Query achievements from state
        match self.state.achievements.get(&chain).await {
            Ok(Some(achievements)) => Some(achievements),
            _ => None,
        }
    }

    /// Get achievement progress for a specific achievement
    async fn achievement_progress(&self, achievement: Achievement) -> u32 {
        self.my_achievements.achievement_progress(&achievement)
    }
}

/// GraphQL input for creating a question
#[derive(InputObject)]
struct QuestionInputGQL {
    text: String,
    options: Vec<String>,
    correct_index: u8,
    time_limit_secs: u32,
}

impl From<QuestionInputGQL> for QuestionInput {
    fn from(q: QuestionInputGQL) -> Self {
        QuestionInput {
            text: q.text,
            options: q.options,
            correct_index: q.correct_index,
            time_limit_secs: q.time_limit_secs,
        }
    }
}

/// Mutation root - schedules operations on the contract
struct MutationRoot {
    runtime: Arc<ServiceRuntime<QuizService>>,
}

#[Object]
impl MutationRoot {
    /// Create a new quiz with questions
    async fn create_quiz(&self, title: String, questions: Vec<QuestionInputGQL>) -> bool {
        let operation = Operation::CreateQuiz {
            title,
            questions: questions.into_iter().map(|q| q.into()).collect(),
        };
        self.runtime.schedule_operation(&operation);
        true
    }
    
    /// Start the quiz (host only)
    async fn start_quiz(&self) -> bool {
        let operation = Operation::StartQuiz;
        self.runtime.schedule_operation(&operation);
        true
    }
    
    /// Move to next question (host only)
    async fn next_question(&self) -> bool {
        let operation = Operation::NextQuestion;
        self.runtime.schedule_operation(&operation);
        true
    }
    
    /// End the quiz
    async fn end_quiz(&self) -> bool {
        let operation = Operation::EndQuiz;
        self.runtime.schedule_operation(&operation);
        true
    }
    
    /// Join a quiz by host chain ID
    async fn join_quiz(&self, host_chain: String, player_name: String) -> bool {
        // Parse chain ID from string
        let chain_id = match host_chain.parse() {
            Ok(id) => id,
            Err(_) => return false,
        };
        
        let operation = Operation::JoinQuiz {
            host_chain: chain_id,
            player_name,
        };
        self.runtime.schedule_operation(&operation);
        true
    }
    
    /// Submit an answer (0-3 for A-D)
    async fn submit_answer(&self, answer_index: u8, player_name: Option<String>) -> bool {
        let operation = Operation::SubmitAnswer { answer_index, player_name };
        self.runtime.schedule_operation(&operation);
        true
    }
    
    /// Leave the quiz
    async fn leave_quiz(&self) -> bool {
        let operation = Operation::LeaveQuiz;
        self.runtime.schedule_operation(&operation);
        true
    }
}
