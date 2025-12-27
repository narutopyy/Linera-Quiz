//! Quiz Arena - ABI Definitions
//!
//! Defines the Application Binary Interface for the Quiz contract:
//! - Operations (user-initiated actions)
//! - Messages (cross-chain communication)
//! - Events (pub/sub streaming)

use async_graphql::{Enum, Request, Response, SimpleObject};
use linera_sdk::{
    graphql::GraphQLMutationRoot,
    linera_base_types::{ChainId, ContractAbi, ServiceAbi, Timestamp},
};
use serde::{Deserialize, Serialize};

/// Quiz Arena ABI
pub struct QuizAbi;

impl ContractAbi for QuizAbi {
    type Operation = Operation;
    type Response = ();
}

impl ServiceAbi for QuizAbi {
    type Query = Request;
    type QueryResponse = Response;
}

// ============================================================================
// DATA TYPES (shared between contracts)
// ============================================================================

/// Quiz status enum
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Enum)]
pub enum QuizStatus {
    #[default]
    WaitingForPlayers,
    InProgress,
    ShowingResults,
    Finished,
}

/// A single question (stored on host chain)
#[derive(Debug, Clone, Serialize, Deserialize, SimpleObject)]
pub struct Question {
    pub text: String,
    pub options: Vec<String>,
    pub correct_index: u8,
    pub time_limit_secs: u32,
}

/// Public version of question (without answer)
#[derive(Debug, Clone, Serialize, Deserialize, SimpleObject)]
pub struct QuestionPublic {
    pub index: u32,
    pub text: String,
    pub options: Vec<String>,
    pub time_limit_secs: u32,
}

impl Question {
    pub fn to_public(&self, index: u32) -> QuestionPublic {
        QuestionPublic {
            index,
            text: self.text.clone(),
            options: self.options.clone(),
            time_limit_secs: self.time_limit_secs,
        }
    }
}

/// Player info stored on host chain
#[derive(Debug, Clone, Default, Serialize, Deserialize, SimpleObject)]
pub struct PlayerInfo {
    pub name: String,
    pub chain_id: String,
    pub score: u32,
    pub answers_correct: u32,
    pub answers_total: u32,
}

/// Answer submitted by a player
#[derive(Debug, Clone, Serialize, Deserialize, SimpleObject)]
pub struct Answer {
    pub answer_index: u8,
    pub timestamp: Timestamp,
}

/// Leaderboard entry
#[derive(Debug, Clone, Serialize, Deserialize, SimpleObject)]
pub struct LeaderboardEntry {
    pub rank: u32,
    pub name: String,
    pub score: u32,
}

/// Activity feed entry - records player actions for live activity display
#[derive(Debug, Clone, Serialize, Deserialize, SimpleObject)]
pub struct ActivityEntry {
    /// Unique ID for this activity (timestamp-based)
    pub id: u64,
    /// Player name who performed the action
    pub player_name: String,
    /// Whether the answer was correct
    pub is_correct: bool,
    /// Points earned (0 if wrong)
    pub points: u32,
    /// Response time in milliseconds
    pub response_time_ms: u64,
    /// Current streak count
    pub streak: u32,
}

/// Global player statistics - persists across all quizzes
#[derive(Debug, Clone, Serialize, Deserialize, SimpleObject)]
pub struct GlobalPlayerStats {
    /// Player display name
    pub player_name: String,
    /// Player's chain ID (unique identifier)
    pub chain_id: String,
    /// Total number of quizzes played
    pub total_quizzes_played: u32,
    /// Total number of quizzes won (finished in 1st place)
    pub total_quizzes_won: u32,
    /// Total questions answered (includes wrong answers)
    pub total_questions_answered: u32,
    /// Total correct answers across all quizzes
    pub total_correct_answers: u32,
    /// Highest score achieved in a single quiz
    pub highest_score: u32,
    /// Average score per quiz
    pub average_score: f64,
    /// Win rate (quizzes_won / quizzes_played)
    pub win_rate: f64,
    /// Accuracy (correct_answers / questions_answered)
    pub accuracy: f64,
    /// Last time player participated in any quiz
    pub last_played: Timestamp,
}

// ============================================================================
// OPERATIONS (User-initiated actions)
// ============================================================================

/// Input for creating a question
#[derive(Debug, Clone, Serialize, Deserialize, async_graphql::InputObject)]
pub struct QuestionInput {
    pub text: String,
    pub options: Vec<String>,
    pub correct_index: u8,
    pub time_limit_secs: u32,
}

impl QuestionInput {
    /// Validate question input before creating a quiz
    /// Returns Ok(()) if valid, Err with description if invalid
    pub fn validate(&self) -> Result<(), String> {
        // Check question text is not empty
        if self.text.trim().is_empty() {
            return Err("Question text cannot be empty".to_string());
        }

        // Check we have at least 2 options
        if self.options.len() < 2 {
            return Err(format!(
                "Question must have at least 2 options, got {}",
                self.options.len()
            ));
        }

        // Check all options are non-empty
        for (i, opt) in self.options.iter().enumerate() {
            if opt.trim().is_empty() {
                return Err(format!("Option {} is empty", i));
            }
        }

        // Check correct_index is within bounds
        if (self.correct_index as usize) >= self.options.len() {
            return Err(format!(
                "correct_index ({}) is out of bounds (options: {})",
                self.correct_index,
                self.options.len()
            ));
        }

        // Check time limit is reasonable (at least 5 seconds, max 300 seconds)
        if self.time_limit_secs < 5 {
            return Err(format!(
                "time_limit_secs must be at least 5 seconds, got {}",
                self.time_limit_secs
            ));
        }
        if self.time_limit_secs > 300 {
            return Err(format!(
                "time_limit_secs must be at most 300 seconds, got {}",
                self.time_limit_secs
            ));
        }

        Ok(())
    }

    pub fn into_question(self) -> Question {
        Question {
            text: self.text,
            options: self.options,
            correct_index: self.correct_index,
            time_limit_secs: self.time_limit_secs,
        }
    }
}

/// Operations that can be executed on the quiz contract
#[derive(Debug, Serialize, Deserialize, GraphQLMutationRoot)]
pub enum Operation {
    // === Host Operations ===
    
    /// Create a new quiz with questions
    CreateQuiz {
        title: String,
        questions: Vec<QuestionInput>,
    },
    
    /// Start the quiz (begin first question)
    StartQuiz,
    
    /// Move to next question
    NextQuestion,
    
    /// End quiz early or after last question
    EndQuiz,
    
    // === Player Operations ===
    
    /// Join a quiz by host chain ID
    JoinQuiz {
        host_chain: ChainId,
        player_name: String,
    },
    
    /// Submit an answer (0-3 for A-D)
    SubmitAnswer {
        answer_index: u8,
        /// Player name for same-chain identification (optional for cross-chain)
        player_name: Option<String>,
    },
    
    /// Leave the quiz
    LeaveQuiz,
}

// ============================================================================
// MESSAGES (Cross-chain communication)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum Message {
    // === Player → Host ===
    
    /// Player wants to join the quiz
    JoinRequest {
        player_chain: ChainId,
        player_name: String,
    },
    
    /// Player submits their answer
    AnswerSubmission {
        player_chain: ChainId,
        player_name: String,
        answer_index: u8,
        submitted_at: Timestamp,
    },
    
    /// Player leaves the quiz
    PlayerLeaving {
        player_chain: ChainId,
    },
    
    // === Host → Player ===
    
    /// Initial state sync when player joins
    WelcomePlayer {
        quiz_title: String,
        player_count: u32,
        status: QuizStatus,
        current_leaderboard: Vec<LeaderboardEntry>,  // BUG FIX: Send initial leaderboard so player sees who's in lobby
        questions: Vec<Question>,  // BUG FIX #23: Send questions so player can see quiz preview in lobby
    },
    
    /// Notify player the quiz ended
    QuizEnded {
        final_scores: Vec<LeaderboardEntry>,
        winner: String,
    },
}

// ============================================================================
// EVENTS (Pub/sub via event streaming)
// ============================================================================

/// Events emitted via runtime.emit() for real-time updates
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum QuizEvent {
    /// A player joined the quiz
    PlayerJoined {
        name: String,
        chain_id: String,
        player_count: u32,
        updated_leaderboard: Vec<LeaderboardEntry>,  // BUG FIX: Real-time lobby sync
    },
    
    /// Quiz has started
    QuizStarted {
        total_questions: u32,
    },
    
    /// New question is now active
    QuestionStarted {
        question: QuestionPublic,
        start_time: Timestamp,
    },
    
    /// Someone answered (for live feed)
    AnswerReceived {
        player_name: String,
        is_correct: bool,
        points_earned: u32,
        response_time_ms: u64,
    },
    
    /// Question time ended, show results
    QuestionEnded {
        correct_answer: u8,
        leaderboard: Vec<LeaderboardEntry>,
    },
    
    /// Quiz is finished
    QuizFinished {
        final_leaderboard: Vec<LeaderboardEntry>,
        winner: String,
    },
    
    /// A player left
    PlayerLeft {
        name: String,
        updated_leaderboard: Vec<LeaderboardEntry>,  // BUG FIX: Real-time lobby sync when player leaves
    },

    /// Achievement unlocked by a player
    AchievementUnlocked {
        player_name: String,
        achievement: Achievement,
    },
}

// ============================================================================
// GRAPHQL OUTPUT TYPES
// ============================================================================

/// Quiz summary for GraphQL queries
#[derive(Debug, Clone, SimpleObject)]
pub struct QuizSummary {
    pub title: String,
    pub status: QuizStatus,
    pub player_count: u32,
    pub current_question: u32,
    pub total_questions: u32,
    pub leaderboard: Vec<LeaderboardEntry>,
}

// ============================================================================
// ACHIEVEMENTS
// ============================================================================

/// Achievement types that players can unlock
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash, PartialOrd, Ord, Enum)]
pub enum Achievement {
    // Winning achievements
    FirstWin,
    WinStreak3,
    WinStreak5,
    WinStreak10,

    // Participation achievements
    QuizzesPlayed10,
    QuizzesPlayed50,
    QuizzesPlayed100,

    // Accuracy achievements
    PerfectQuiz,              // 100% correct in a quiz
    Accuracy90Percent,         // 90%+ accuracy over 10+ quizzes
    CorrectAnswers100,
    CorrectAnswers500,
    CorrectAnswers1000,

    // Speed achievements
    SpeedDemon,               // 80%+ answers <2s in last 10 quizzes
    QuickDraw,                // First to answer 10 times

    // Daily engagement
    DailyStreak3,
    DailyStreak7,
    DailyStreak30,

    // Host achievements
    QuizMaster,               // Create 5 quizzes
    PopularHost,              // Host quiz with 5+ players
}

impl Achievement {
    /// Get achievement display name
    pub fn display_name(&self) -> &'static str {
        match self {
            Achievement::FirstWin => "First Victory",
            Achievement::WinStreak3 => "On a Roll",
            Achievement::WinStreak5 => "Unstoppable",
            Achievement::WinStreak10 => "Legend",
            Achievement::QuizzesPlayed10 => "Quiz Enthusiast",
            Achievement::QuizzesPlayed50 => "Quiz Veteran",
            Achievement::QuizzesPlayed100 => "Quiz Master",
            Achievement::PerfectQuiz => "Perfect Score",
            Achievement::Accuracy90Percent => "Sharp Mind",
            Achievement::CorrectAnswers100 => "Century",
            Achievement::CorrectAnswers500 => "Five Hundred Club",
            Achievement::CorrectAnswers1000 => "千 (Thousand)",
            Achievement::SpeedDemon => "Speed Demon",
            Achievement::QuickDraw => "Quick Draw",
            Achievement::DailyStreak3 => "Daily Habit",
            Achievement::DailyStreak7 => "Week Warrior",
            Achievement::DailyStreak30 => "Month Champion",
            Achievement::QuizMaster => "Quiz Creator",
            Achievement::PopularHost => "Popular Host",
        }
    }

    /// Get achievement description
    pub fn description(&self) -> &'static str {
        match self {
            Achievement::FirstWin => "Win your first quiz",
            Achievement::WinStreak3 => "Win 3 quizzes in a row",
            Achievement::WinStreak5 => "Win 5 quizzes in a row",
            Achievement::WinStreak10 => "Win 10 quizzes in a row",
            Achievement::QuizzesPlayed10 => "Play 10 quizzes",
            Achievement::QuizzesPlayed50 => "Play 50 quizzes",
            Achievement::QuizzesPlayed100 => "Play 100 quizzes",
            Achievement::PerfectQuiz => "Get 100% correct in a quiz",
            Achievement::Accuracy90Percent => "Maintain 90%+ accuracy over 10 quizzes",
            Achievement::CorrectAnswers100 => "Answer 100 questions correctly",
            Achievement::CorrectAnswers500 => "Answer 500 questions correctly",
            Achievement::CorrectAnswers1000 => "Answer 1000 questions correctly",
            Achievement::SpeedDemon => "Answer 80%+ questions in <2s over 10 quizzes",
            Achievement::QuickDraw => "Be first to answer correctly 10 times",
            Achievement::DailyStreak3 => "Play on 3 consecutive days",
            Achievement::DailyStreak7 => "Play on 7 consecutive days",
            Achievement::DailyStreak30 => "Play on 30 consecutive days",
            Achievement::QuizMaster => "Create 5 quizzes",
            Achievement::PopularHost => "Host a quiz with 5+ players",
        }
    }

    /// Get points required for progress-based achievements
    pub fn target_value(&self) -> Option<u32> {
        match self {
            Achievement::WinStreak3 => Some(3),
            Achievement::WinStreak5 => Some(5),
            Achievement::WinStreak10 => Some(10),
            Achievement::QuizzesPlayed10 => Some(10),
            Achievement::QuizzesPlayed50 => Some(50),
            Achievement::QuizzesPlayed100 => Some(100),
            Achievement::CorrectAnswers100 => Some(100),
            Achievement::CorrectAnswers500 => Some(500),
            Achievement::CorrectAnswers1000 => Some(1000),
            Achievement::QuickDraw => Some(10),
            Achievement::DailyStreak3 => Some(3),
            Achievement::DailyStreak7 => Some(7),
            Achievement::DailyStreak30 => Some(30),
            Achievement::QuizMaster => Some(5),
            _ => None,
        }
    }
}

/// Stats tracked per quiz for achievement evaluation
#[derive(Clone, Debug, Default, Serialize, Deserialize, SimpleObject)]
pub struct QuizStats {
    /// Did player win this quiz?
    pub won: bool,
    /// Total questions in quiz
    pub questions_total: u32,
    /// Correct answers in quiz
    pub correct_answers: u32,
    /// Number of fast answers (<2s)
    pub fast_answers: u32,
    /// Number of times first to answer correctly
    pub first_correct_count: u32,
    /// Timestamp of quiz completion (UTC)
    pub completed_at: Timestamp,
}

/// Player achievement state
#[derive(Clone, Debug, Default, Serialize, Deserialize, SimpleObject)]
pub struct PlayerAchievements {
    /// Unlocked achievements
    pub unlocked: Vec<Achievement>,
    /// Last check-in timestamp (for daily streaks)
    pub last_check_in: Option<Timestamp>,
    /// Current daily check-in streak
    pub check_in_streak: u32,
    /// Current win streak
    pub win_streak: u32,
    /// Total quizzes played
    pub quizzes_played: u32,
    /// Total correct answers (all-time)
    pub total_correct_answers: u32,
    /// Times player was first to answer correctly
    pub first_answers: u32,
    /// Last 10 quiz stats (for rolling calculations)
    pub recent_quizzes: Vec<QuizStats>,
    /// Number of quizzes created (host)
    pub quizzes_created: u32,
    /// Highest player count in hosted quiz
    pub max_players_hosted: u32,
}

impl PlayerAchievements {
    /// Check if an achievement is unlocked
    pub fn has_achievement(&self, achievement: &Achievement) -> bool {
        self.unlocked.contains(achievement)
    }

    /// Get progress toward an achievement (0-100%)
    pub fn achievement_progress(&self, achievement: &Achievement) -> u32 {
        if self.has_achievement(achievement) {
            return 100;
        }

        let target = match achievement.target_value() {
            Some(t) => t,
            None => return 0, // Non-progress achievements
        };

        let current = match achievement {
            Achievement::WinStreak3 | Achievement::WinStreak5 | Achievement::WinStreak10 => {
                self.win_streak
            }
            Achievement::QuizzesPlayed10 | Achievement::QuizzesPlayed50 | Achievement::QuizzesPlayed100 => {
                self.quizzes_played
            }
            Achievement::CorrectAnswers100 | Achievement::CorrectAnswers500 | Achievement::CorrectAnswers1000 => {
                self.total_correct_answers
            }
            Achievement::QuickDraw => self.first_answers,
            Achievement::DailyStreak3 | Achievement::DailyStreak7 | Achievement::DailyStreak30 => {
                self.check_in_streak
            }
            Achievement::QuizMaster => self.quizzes_created,
            _ => 0,
        };

        ((current as f64 / target as f64) * 100.0).min(100.0) as u32
    }

    /// Add a quiz result and return newly unlocked achievements
    pub fn add_quiz_result(&mut self, stats: QuizStats) -> Vec<Achievement> {
        let mut newly_unlocked = Vec::new();

        // Update stats
        self.quizzes_played += 1;
        self.total_correct_answers += stats.correct_answers;
        self.first_answers += stats.first_correct_count;

        // Update win streak
        if stats.won {
            self.win_streak += 1;
        } else {
            self.win_streak = 0;
        }

        // Add to recent quizzes (keep last 10)
        self.recent_quizzes.push(stats.clone());
        if self.recent_quizzes.len() > 10 {
            self.recent_quizzes.remove(0);
        }

        // Check for newly unlocked achievements
        newly_unlocked.extend(self.check_achievements());

        newly_unlocked
    }

    /// Check all achievement conditions and unlock any newly met
    fn check_achievements(&mut self) -> Vec<Achievement> {
        let mut unlocked = Vec::new();

        // First win
        if !self.has_achievement(&Achievement::FirstWin) && self.win_streak >= 1 {
            self.unlocked.push(Achievement::FirstWin);
            unlocked.push(Achievement::FirstWin);
        }

        // Win streaks
        for (achievement, target) in [
            (Achievement::WinStreak3, 3),
            (Achievement::WinStreak5, 5),
            (Achievement::WinStreak10, 10),
        ] {
            if !self.has_achievement(&achievement) && self.win_streak >= target {
                self.unlocked.push(achievement.clone());
                unlocked.push(achievement);
            }
        }

        // Participation
        for (achievement, target) in [
            (Achievement::QuizzesPlayed10, 10),
            (Achievement::QuizzesPlayed50, 50),
            (Achievement::QuizzesPlayed100, 100),
        ] {
            if !self.has_achievement(&achievement) && self.quizzes_played >= target {
                self.unlocked.push(achievement.clone());
                unlocked.push(achievement);
            }
        }

        // Perfect quiz (100% correct in latest quiz)
        if !self.has_achievement(&Achievement::PerfectQuiz) {
            if let Some(last) = self.recent_quizzes.last() {
                if last.questions_total > 0 && last.correct_answers == last.questions_total {
                    self.unlocked.push(Achievement::PerfectQuiz);
                    unlocked.push(Achievement::PerfectQuiz);
                }
            }
        }

        // 90% accuracy over 10 quizzes
        if !self.has_achievement(&Achievement::Accuracy90Percent) && self.recent_quizzes.len() >= 10 {
            let total_q: u32 = self.recent_quizzes.iter().map(|q| q.questions_total).sum();
            let total_c: u32 = self.recent_quizzes.iter().map(|q| q.correct_answers).sum();
            if total_q > 0 && (total_c * 100 / total_q) >= 90 {
                self.unlocked.push(Achievement::Accuracy90Percent);
                unlocked.push(Achievement::Accuracy90Percent);
            }
        }

        // Correct answers milestones
        for (achievement, target) in [
            (Achievement::CorrectAnswers100, 100),
            (Achievement::CorrectAnswers500, 500),
            (Achievement::CorrectAnswers1000, 1000),
        ] {
            if !self.has_achievement(&achievement) && self.total_correct_answers >= target {
                self.unlocked.push(achievement.clone());
                unlocked.push(achievement);
            }
        }

        // Speed demon (80%+ fast answers in last 10 quizzes)
        if !self.has_achievement(&Achievement::SpeedDemon) && self.recent_quizzes.len() >= 10 {
            let total_ans: u32 = self.recent_quizzes.iter().map(|q| q.correct_answers).sum();
            let fast_ans: u32 = self.recent_quizzes.iter().map(|q| q.fast_answers).sum();
            if total_ans > 0 && (fast_ans * 100 / total_ans) >= 80 {
                self.unlocked.push(Achievement::SpeedDemon);
                unlocked.push(Achievement::SpeedDemon);
            }
        }

        // Quick draw
        if !self.has_achievement(&Achievement::QuickDraw) && self.first_answers >= 10 {
            self.unlocked.push(Achievement::QuickDraw);
            unlocked.push(Achievement::QuickDraw);
        }

        // Daily streaks
        for (achievement, target) in [
            (Achievement::DailyStreak3, 3),
            (Achievement::DailyStreak7, 7),
            (Achievement::DailyStreak30, 30),
        ] {
            if !self.has_achievement(&achievement) && self.check_in_streak >= target {
                self.unlocked.push(achievement.clone());
                unlocked.push(achievement);
            }
        }

        // Quiz master
        if !self.has_achievement(&Achievement::QuizMaster) && self.quizzes_created >= 5 {
            self.unlocked.push(Achievement::QuizMaster);
            unlocked.push(Achievement::QuizMaster);
        }

        // Popular host
        if !self.has_achievement(&Achievement::PopularHost) && self.max_players_hosted >= 5 {
            self.unlocked.push(Achievement::PopularHost);
            unlocked.push(Achievement::PopularHost);
        }

        // Sort unlocked achievements for deterministic ordering
        self.unlocked.sort();

        unlocked
    }

    /// Update daily check-in and streak
    pub fn check_in(&mut self, current_time: Timestamp) -> bool {
        const DAY_MICROS: u64 = 24 * 60 * 60 * 1_000_000;

        let is_new_day = match self.last_check_in {
            None => true,
            Some(last) => {
                let days_diff = (current_time.micros().saturating_sub(last.micros())) / DAY_MICROS;
                days_diff >= 1
            }
        };

        if !is_new_day {
            return false; // Already checked in today
        }

        // Check if streak continues (within 48 hours)
        let streak_continues = match self.last_check_in {
            None => false,
            Some(last) => {
                let hours_diff = (current_time.micros().saturating_sub(last.micros())) / (60 * 60 * 1_000_000);
                hours_diff < 48 // Allow up to 48 hours for timezone tolerance
            }
        };

        if streak_continues {
            self.check_in_streak += 1;
        } else {
            self.check_in_streak = 1; // Reset to 1 (today)
        }

        self.last_check_in = Some(current_time);
        true
    }
}

// ============================================================================
// TESTS
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    // Test QuestionInput validation
    #[test]
    fn test_question_validation_valid() {
        let question = QuestionInput {
            text: "What is 2 + 2?".to_string(),
            options: vec!["3".to_string(), "4".to_string(), "5".to_string()],
            correct_index: 1,
            time_limit_secs: 15,
        };
        assert!(question.validate().is_ok());
    }

    #[test]
    fn test_question_validation_empty_text() {
        let question = QuestionInput {
            text: "".to_string(),
            options: vec!["A".to_string(), "B".to_string()],
            correct_index: 0,
            time_limit_secs: 15,
        };
        assert!(question.validate().is_err());
    }

    #[test]
    fn test_question_validation_too_few_options() {
        let question = QuestionInput {
            text: "Question?".to_string(),
            options: vec!["Only one".to_string()],
            correct_index: 0,
            time_limit_secs: 15,
        };
        assert!(question.validate().is_err());
    }

    #[test]
    fn test_question_validation_invalid_correct_index() {
        let question = QuestionInput {
            text: "Question?".to_string(),
            options: vec!["A".to_string(), "B".to_string()],
            correct_index: 5, // Out of bounds
            time_limit_secs: 15,
        };
        assert!(question.validate().is_err());
    }

    #[test]
    fn test_question_validation_zero_time_limit() {
        let question = QuestionInput {
            text: "Question?".to_string(),
            options: vec!["A".to_string(), "B".to_string()],
            correct_index: 0,
            time_limit_secs: 0,
        };
        assert!(question.validate().is_err());
    }

    // Test PlayerInfo creation
    #[test]
    fn test_player_info_creation() {
        let player = PlayerInfo {
            name: "Alice".to_string(),
            chain_id: "test_chain_id".to_string(),
            score: 0,
            answers_correct: 0,
            answers_total: 0,
        };

        assert_eq!(player.name, "Alice");
        assert_eq!(player.score, 0);
        assert_eq!(player.answers_correct, 0);
        assert_eq!(player.answers_total, 0);
    }

    // Test LeaderboardEntry ordering
    #[test]
    fn test_leaderboard_sorting() {
        let mut leaderboard = vec![
            LeaderboardEntry {
                rank: 0,
                name: "Bob".to_string(),
                score: 500,
            },
            LeaderboardEntry {
                rank: 0,
                name: "Alice".to_string(),
                score: 1000,
            },
            LeaderboardEntry {
                rank: 0,
                name: "Charlie".to_string(),
                score: 750,
            },
        ];

        // Sort by score descending
        leaderboard.sort_by(|a, b| b.score.cmp(&a.score));

        assert_eq!(leaderboard[0].name, "Alice");
        assert_eq!(leaderboard[0].score, 1000);
        assert_eq!(leaderboard[1].name, "Charlie");
        assert_eq!(leaderboard[1].score, 750);
        assert_eq!(leaderboard[2].name, "Bob");
        assert_eq!(leaderboard[2].score, 500);
    }

    // Test GlobalPlayerStats fields
    #[test]
    fn test_global_stats_accuracy() {
        let stats = GlobalPlayerStats {
            player_name: "Test".to_string(),
            chain_id: "chain1".to_string(),
            total_quizzes_played: 10,
            total_quizzes_won: 3,
            total_questions_answered: 100,
            total_correct_answers: 75,
            highest_score: 5000,
            average_score: 4000.0,
            win_rate: 0.3,        // 3/10 = 0.3 (30%)
            accuracy: 0.75,       // 75/100 = 0.75 (75%)
            last_played: Timestamp::from(0),
        };

        // Test the calculated fields are correct
        assert_eq!(stats.accuracy, 0.75);
        assert_eq!(stats.win_rate, 0.3);
        assert_eq!(stats.average_score, 4000.0);
        assert_eq!(stats.highest_score, 5000);
    }

    // Test Achievement unlocking logic
    #[test]
    fn test_achievement_first_win() {
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: None,
            check_in_streak: 0,
            win_streak: 0,
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        // No wins yet
        assert!(!achievements.has_achievement(&Achievement::FirstWin));

        // Simulate winning a quiz
        achievements.win_streak = 1;
        achievements.quizzes_played = 1;
        let unlocked = achievements.check_achievements();

        assert!(unlocked.contains(&Achievement::FirstWin));
        assert!(achievements.has_achievement(&Achievement::FirstWin));
    }

    #[test]
    fn test_achievement_daily_streak() {
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: Some(Timestamp::from(1000000)),
            check_in_streak: 7, // 7 day streak
            win_streak: 0,
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        let unlocked = achievements.check_achievements();
        assert!(unlocked.contains(&Achievement::DailyStreak7));
    }

    #[test]
    fn test_achievement_win_streak() {
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: None,
            check_in_streak: 0,
            win_streak: 3, // 3-win streak
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        let unlocked = achievements.check_achievements();
        assert!(unlocked.contains(&Achievement::WinStreak3));
    }

    // Test daily check-in streak logic
    #[test]
    fn test_check_in_first_time() {
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: None,
            check_in_streak: 0,
            win_streak: 0,
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        let now = Timestamp::from(1000000);
        let checked_in = achievements.check_in(now);

        assert!(checked_in);
        assert_eq!(achievements.check_in_streak, 1);
        assert_eq!(achievements.last_check_in, Some(now));
    }

    #[test]
    fn test_check_in_same_day() {
        let base_time = Timestamp::from(1000000);
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: Some(base_time),
            check_in_streak: 1,
            win_streak: 0,
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        // Try to check in 1 hour later (same day)
        let one_hour_later = Timestamp::from(base_time.micros() + 60 * 60 * 1_000_000);
        let checked_in = achievements.check_in(one_hour_later);

        assert!(!checked_in); // Should not count as new check-in
        assert_eq!(achievements.check_in_streak, 1); // Streak unchanged
    }

    #[test]
    fn test_check_in_streak_continues() {
        let base_time = Timestamp::from(1000000);
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: Some(base_time),
            check_in_streak: 1,
            win_streak: 0,
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        // Check in 25 hours later (next day, within 48h window)
        let next_day = Timestamp::from(base_time.micros() + 25 * 60 * 60 * 1_000_000);
        let checked_in = achievements.check_in(next_day);

        assert!(checked_in);
        assert_eq!(achievements.check_in_streak, 2); // Streak increased
    }

    #[test]
    fn test_check_in_streak_breaks() {
        let base_time = Timestamp::from(1000000);
        let mut achievements = PlayerAchievements {
            unlocked: vec![],
            last_check_in: Some(base_time),
            check_in_streak: 5,
            win_streak: 0,
            quizzes_played: 0,
            total_correct_answers: 0,
            first_answers: 0,
            recent_quizzes: vec![],
            quizzes_created: 0,
            max_players_hosted: 0,
        };

        // Check in 49 hours later (beyond 48h window)
        let too_late = Timestamp::from(base_time.micros() + 49 * 60 * 60 * 1_000_000);
        let checked_in = achievements.check_in(too_late);

        assert!(checked_in);
        assert_eq!(achievements.check_in_streak, 1); // Streak reset to 1
    }

    // Test QuizStatus enum
    #[test]
    fn test_quiz_status_default() {
        let status: QuizStatus = Default::default();
        assert_eq!(status, QuizStatus::WaitingForPlayers);
    }

    // Test Answer struct
    #[test]
    fn test_answer_creation() {
        let answer = Answer {
            answer_index: 2,
            timestamp: Timestamp::from(1234567),
        };

        assert_eq!(answer.answer_index, 2);
        assert_eq!(answer.timestamp, Timestamp::from(1234567));
    }
}
