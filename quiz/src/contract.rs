//! Quiz Arena - Contract Implementation
//!
//! Main contract logic for the quiz game:
//! - Host creates quiz and broadcasts questions
//! - Players join via cross-chain messages
//! - Answers verified with timestamps for fair scoring

#![cfg_attr(target_arch = "wasm32", no_main)]

mod state;

use linera_sdk::{
    linera_base_types::{ChainId, StreamName, WithContractAbi},
    views::{RootView, View},
    Contract, ContractRuntime,
};
use quiz::{
    Achievement, ActivityEntry, Answer, GlobalPlayerStats, LeaderboardEntry, Message, Operation,
    PlayerInfo, QuizAbi, QuizEvent, QuizStats, QuizStatus,
};

use self::state::QuizState;

/// Stream name for quiz events
const QUIZ_STREAM: &[u8] = b"quiz_events";

/// Maximum global leaderboard size (following MicroCard reference: 200)
const MAX_GLOBAL_LEADERBOARD_SIZE: usize = 200;

linera_sdk::contract!(QuizContract);

pub struct QuizContract {
    state: QuizState,
    runtime: ContractRuntime<Self>,
}

impl WithContractAbi for QuizContract {
    type Abi = QuizAbi;
}

impl QuizContract {
    /// Calculate points based on answer order (first correct = 1000, decays by 100)
    fn calculate_points(order: u32) -> u32 {
        1000u32.saturating_sub(order * 100).max(100)
    }

    /// Get stream name for this quiz
    fn stream_name(&self) -> StreamName {
        QUIZ_STREAM.into()
    }

    /// Update leaderboard from current player scores
    async fn update_leaderboard(&mut self) {
        // Get players from simple list (for same-chain demo)
        let players = self.state.players_list.get().clone();

        // Collect scores
        let mut scores: Vec<(String, u32)> = players
            .into_iter()
            .map(|p| (p.name, p.score))
            .collect();

        // Sort by score descending
        scores.sort_by(|a, b| b.1.cmp(&a.1));

        // Convert to LeaderboardEntry
        let leaderboard: Vec<LeaderboardEntry> = scores
            .into_iter()
            .enumerate()
            .map(|(i, (name, score))| LeaderboardEntry {
                rank: (i + 1) as u32,
                name,
                score,
            })
            .collect();

        self.state.leaderboard.set(leaderboard);
    }

    /// Add an activity entry to the feed (keeps last 20 entries)
    fn add_activity(&mut self, player_name: String, is_correct: bool, points: u32, response_time_ms: u64, streak: u32) {
        let timestamp = self.runtime.system_time();
        let id = timestamp.micros();

        let entry = ActivityEntry {
            id,
            player_name: player_name.clone(),
            is_correct,
            points,
            response_time_ms,
            streak,
        };

        let mut feed = self.state.activity_feed.get().clone();

        // Add new entry at the beginning
        feed.insert(0, entry);

        // Keep only last 20 entries
        if feed.len() > 20 {
            feed.truncate(20);
        }

        self.state.activity_feed.set(feed);

        eprintln!("[ACTIVITY] {} {} (+{} pts, {}ms, streak: {})",
            player_name, if is_correct { "correct" } else { "wrong" }, points, response_time_ms, streak);
    }

    /// Subscribe a player to quiz events
    fn subscribe_player(&mut self, player_chain: ChainId) {
        let app_id = self.runtime.application_id().forget_abi();
        self.runtime.subscribe_to_events(player_chain, app_id, self.stream_name());
    }

    /// Initialize or fetch global stats for a player
    async fn get_or_create_global_stats(&mut self, player_chain: ChainId, player_name: String) -> GlobalPlayerStats {
        match self.state.global_leaderboard.get(&player_chain).await {
            Ok(Some(stats)) => stats,
            _ => {
                // Create new stats for first-time player
                let new_stats = GlobalPlayerStats {
                    player_name,
                    chain_id: player_chain.to_string(),
                    total_quizzes_played: 0,
                    total_quizzes_won: 0,
                    total_questions_answered: 0,
                    total_correct_answers: 0,
                    highest_score: 0,
                    average_score: 0.0,
                    win_rate: 0.0,
                    accuracy: 0.0,
                    last_played: self.runtime.system_time(),
                };
                new_stats
            }
        }
    }

    /// Update global stats for a player after quiz completion
    async fn update_global_stats(&mut self, player_chain: ChainId, player_info: &PlayerInfo, is_winner: bool) {
        let mut stats = self.get_or_create_global_stats(player_chain, player_info.name.clone()).await;
        let current_time = self.runtime.system_time();

        // Update counters (using checked arithmetic to prevent overflow)
        stats.total_quizzes_played = stats.total_quizzes_played.saturating_add(1);
        if is_winner {
            stats.total_quizzes_won = stats.total_quizzes_won.saturating_add(1);
        }
        stats.total_questions_answered = stats.total_questions_answered.saturating_add(player_info.answers_total);
        stats.total_correct_answers = stats.total_correct_answers.saturating_add(player_info.answers_correct);

        // Update highest score
        if player_info.score > stats.highest_score {
            stats.highest_score = player_info.score;
        }

        // Recalculate percentages (avoiding division by zero)
        stats.win_rate = if stats.total_quizzes_played > 0 {
            (stats.total_quizzes_won as f64) / (stats.total_quizzes_played as f64) * 100.0
        } else {
            0.0
        };

        stats.accuracy = if stats.total_questions_answered > 0 {
            (stats.total_correct_answers as f64) / (stats.total_questions_answered as f64) * 100.0
        } else {
            0.0
        };

        // Calculate average score from total accumulated scores
        // Note: We need to track cumulative score, so we'll use a simpler calculation
        // Average = (old_average * old_count + new_score) / new_count
        let old_count = stats.total_quizzes_played.saturating_sub(1) as f64;
        if old_count > 0.0 {
            stats.average_score = (stats.average_score * old_count + player_info.score as f64) / (stats.total_quizzes_played as f64);
        } else {
            stats.average_score = player_info.score as f64;
        }

        // Update last played timestamp
        stats.last_played = current_time;

        eprintln!("[GLOBAL_STATS] Updated {} - Played: {}, Won: {}, Win Rate: {:.1}%, Accuracy: {:.1}%",
            player_info.name, stats.total_quizzes_played, stats.total_quizzes_won, stats.win_rate, stats.accuracy);

        // Save updated stats (move happens here, so print before)
        self.state.global_leaderboard.insert(&player_chain, stats)
            .expect("Failed to update global leaderboard");

        // FIX BUG #4 (Leaderboard Pruning): Limit global leaderboard to MAX_GLOBAL_LEADERBOARD_SIZE
        // Count current entries
        let mut entry_count = 0;
        self.state.global_leaderboard.for_each_index_value(|_, _| {
            entry_count += 1;
            Ok(())
        }).await.ok();

        // If exceeds limit, prune worst performers
        if entry_count > MAX_GLOBAL_LEADERBOARD_SIZE {
            // Get all stats sorted (worst to best)
            let mut all_stats = Vec::new();
            self.state.global_leaderboard.for_each_index_value(|chain, stats| {
                all_stats.push((chain, stats.into_owned()));
                Ok(())
            }).await.ok();

            // Sort by performance (ascending: worst first)
            // Primary: win_rate ASC, Secondary: highest_score ASC, Tertiary: accuracy ASC
            all_stats.sort_by(|a, b| {
                let win_cmp = a.1.win_rate.partial_cmp(&b.1.win_rate).unwrap_or(std::cmp::Ordering::Equal);
                if win_cmp != std::cmp::Ordering::Equal {
                    return win_cmp;
                }

                let score_cmp = a.1.highest_score.cmp(&b.1.highest_score);
                if score_cmp != std::cmp::Ordering::Equal {
                    return score_cmp;
                }

                a.1.accuracy.partial_cmp(&b.1.accuracy).unwrap_or(std::cmp::Ordering::Equal)
            });

            // Remove worst performers (first entries after sorting ascending)
            let to_remove = entry_count - MAX_GLOBAL_LEADERBOARD_SIZE;
            for (chain, stats) in all_stats.iter().take(to_remove) {
                self.state.global_leaderboard.remove(chain).ok();
                eprintln!("[LEADERBOARD_PRUNE] Removed {} (win rate: {:.1}%, score: {})",
                    stats.player_name, stats.win_rate, stats.highest_score);
            }

            eprintln!("[LEADERBOARD_PRUNE] Pruned {} entries, keeping top {}",
                to_remove, MAX_GLOBAL_LEADERBOARD_SIZE);
        }
    }

    // Note: Global leaderboard sorting is handled in service.rs for queries
    // This keeps the contract focused on state management

    /// Check and update achievements for a player after quiz completion
    async fn check_and_update_achievements(
        &mut self,
        player_chain: ChainId,
        player_name: String,
        quiz_stats: QuizStats,
    ) {
        // Get or create player achievements
        let mut achievements = self
            .state
            .achievements
            .get(&player_chain)
            .await
            .ok()
            .flatten()
            .unwrap_or_default();

        // Daily check-in and streak tracking
        let current_time = self.runtime.system_time();
        achievements.check_in(current_time);

        // Add quiz result and get newly unlocked achievements
        let newly_unlocked = achievements.add_quiz_result(quiz_stats);

        // Update stored achievements
        self.state
            .achievements
            .insert(&player_chain, achievements)
            .unwrap();

        // Emit events for newly unlocked achievements
        for achievement in newly_unlocked {
            self.runtime.emit(
                self.stream_name(),
                &QuizEvent::AchievementUnlocked {
                    player_name: player_name.clone(),
                    achievement: achievement.clone(),
                },
            );

            eprintln!(
                "[ACHIEVEMENT] {} unlocked: {} - {}",
                player_name,
                achievement.display_name(),
                achievement.description()
            );
        }
    }

    /// Track quiz creation for host achievements
    async fn track_quiz_created(&mut self, host_chain: ChainId, player_count: u32) {
        let mut achievements = self
            .state
            .achievements
            .get(&host_chain)
            .await
            .ok()
            .flatten()
            .unwrap_or_default();

        // Increment quiz creation counter
        achievements.quizzes_created = achievements.quizzes_created.saturating_add(1);

        // Update max players hosted
        if player_count > achievements.max_players_hosted {
            achievements.max_players_hosted = player_count;
        }

        // Check for host achievements
        let mut newly_unlocked = Vec::new();

        if !achievements.has_achievement(&Achievement::QuizMaster)
            && achievements.quizzes_created >= 5
        {
            achievements.unlocked.push(Achievement::QuizMaster);
            newly_unlocked.push(Achievement::QuizMaster);
        }

        if !achievements.has_achievement(&Achievement::PopularHost)
            && achievements.max_players_hosted >= 5
        {
            achievements.unlocked.push(Achievement::PopularHost);
            newly_unlocked.push(Achievement::PopularHost);
        }

        // Sort for deterministic ordering
        achievements.unlocked.sort();

        // Update stored achievements
        self.state
            .achievements
            .insert(&host_chain, achievements)
            .unwrap();

        // Emit events for newly unlocked host achievements
        for achievement in newly_unlocked {
            self.runtime.emit(
                self.stream_name(),
                &QuizEvent::AchievementUnlocked {
                    player_name: "Host".to_string(),
                    achievement: achievement.clone(),
                },
            );

            eprintln!(
                "[ACHIEVEMENT] Host unlocked: {} - {}",
                achievement.display_name(),
                achievement.description()
            );
        }
    }
}

impl Contract for QuizContract {
    type Message = Message;
    type InstantiationArgument = ();
    type Parameters = ();
    type EventValue = QuizEvent;

    async fn load(runtime: ContractRuntime<Self>) -> Self {
        let state = QuizState::load(runtime.root_view_storage_context())
            .await
            .expect("Failed to load state");
        QuizContract { state, runtime }
    }

    async fn instantiate(&mut self, _argument: ()) {
        // Initialize with default values
        self.state.status.set(QuizStatus::WaitingForPlayers);
        self.state.current_question.set(0);
        self.state.total_questions.set(0);
        self.state.has_answered.set(false);
        self.state.my_score.set(0);

        // Initialize global leaderboard settings
        self.state.leaderboard_size_limit.set(MAX_GLOBAL_LEADERBOARD_SIZE);
    }

    async fn execute_operation(&mut self, operation: Operation) {
        match operation {
            // ================================================================
            // HOST OPERATIONS
            // ================================================================
            
            Operation::CreateQuiz { title, questions } => {
                let chain_id = self.runtime.chain_id();

                // FIX BUG #2 (Input Validation): Validate all questions before creating quiz
                for (i, question_input) in questions.iter().enumerate() {
                    if let Err(err) = question_input.validate() {
                        eprintln!("[QUIZ] Validation failed for question {}: {}", i, err);
                        return;
                    }
                }

                // Validate quiz has at least one question
                if questions.is_empty() {
                    eprintln!("[QUIZ] Cannot create quiz with no questions");
                    return;
                }

                // Validate title is not empty
                if title.trim().is_empty() {
                    eprintln!("[QUIZ] Cannot create quiz with empty title");
                    return;
                }

                // Convert inputs to questions (now guaranteed valid)
                let quiz_questions: Vec<quiz::Question> = questions
                    .into_iter()
                    .map(|q| q.into_question())
                    .collect();

                let total = quiz_questions.len() as u32;

                // FIX BUG (State Cleanup): Clear ALL state from previous quiz
                // This prevents cross-chain players from being blocked and ensures clean slate

                // Clear same-chain answer tracking
                self.state.answered_questions.clear();

                // Clear cross-chain player registrations from previous quiz
                // Without this, cross-chain players who joined the previous quiz
                // would be blocked from joining the new quiz (already registered)
                self.state.players.clear();

                // Clear any stale current answers from previous quiz
                self.state.current_answers.clear();

                // Clear activity feed from previous quiz
                self.state.activity_feed.set(vec![]);

                // Reset current state
                self.state.title.set(title.clone());
                self.state.host_chain.set(Some(chain_id));
                self.state.questions.set(quiz_questions);
                self.state.total_questions.set(total);
                self.state.status.set(QuizStatus::WaitingForPlayers);
                self.state.current_question.set(0);

                // Add host to players_list
                let host_player = PlayerInfo {
                    name: "Host".to_string(),
                    chain_id: chain_id.to_string(),
                    score: 0,
                    answers_correct: 0,
                    answers_total: 0,
                };
                self.state.players_list.set(vec![host_player]);

                // Update leaderboard
                self.update_leaderboard().await;

                eprintln!("[QUIZ] Created quiz '{}' with {} questions on chain {:?}",
                    title, total, chain_id);
            }
            
            Operation::StartQuiz => {
                let status = *self.state.status.get();
                if status != QuizStatus::WaitingForPlayers {
                    eprintln!("[QUIZ] Cannot start - quiz not in waiting state");
                    return;
                }

                let questions = self.state.questions.get();
                if questions.is_empty() {
                    eprintln!("[QUIZ] Cannot start - no questions");
                    return;
                }

                // Validate questions have content
                for (idx, q) in questions.iter().enumerate() {
                    if q.text.trim().is_empty() {
                        eprintln!("[QUIZ] Cannot start - question {} has empty text", idx);
                        return;
                    }
                    if q.options.len() < 2 {
                        eprintln!("[QUIZ] Cannot start - question {} needs at least 2 options", idx);
                        return;
                    }
                    if q.correct_index as usize >= q.options.len() {
                        eprintln!("[QUIZ] Cannot start - question {} has invalid correct_index", idx);
                        return;
                    }
                }

                let total = *self.state.total_questions.get();
                if total == 0 {
                    eprintln!("[QUIZ] Cannot start - no questions (total is 0)");
                    return;
                }
                
                self.state.status.set(QuizStatus::InProgress);
                self.state.current_question.set(0);
                
                // Emit quiz started event
                self.runtime.emit(self.stream_name(), &QuizEvent::QuizStarted {
                    total_questions: total,
                });
                
                // Start first question
                let questions = self.state.questions.get().clone();
                if let Some(q) = questions.first() {
                    let timestamp = self.runtime.system_time();
                    let public_q = q.to_public(0);
                    
                    self.state.question_start_time.set(Some(timestamp));
                    
                    self.runtime.emit(self.stream_name(), &QuizEvent::QuestionStarted {
                        question: public_q,
                        start_time: timestamp,
                    });
                    
                    eprintln!("[QUIZ] Started! First question: {}", q.text);
                }
            }
            
            Operation::NextQuestion => {
                let status = *self.state.status.get();
                if status != QuizStatus::InProgress && status != QuizStatus::ShowingResults {
                    eprintln!("[QUIZ] Cannot advance - not in progress");
                    return;
                }
                
                let current = *self.state.current_question.get();
                let total = *self.state.total_questions.get();
                let questions = self.state.questions.get().clone();
                
                // Show results for current question first
                if status == QuizStatus::InProgress {
                    if let Some(q) = questions.get(current as usize) {
                        self.update_leaderboard().await;
                        let leaderboard = self.state.leaderboard.get().clone();
                        
                        self.runtime.emit(self.stream_name(), &QuizEvent::QuestionEnded {
                            correct_answer: q.correct_index,
                            leaderboard,
                        });
                        
                        self.state.status.set(QuizStatus::ShowingResults);
                    }
                    return;
                }
                
                // Clear current answers for next round
                self.state.current_answers.clear();
                
                let next = current + 1;
                if next >= total {
                    // Quiz finished
                    self.state.status.set(QuizStatus::Finished);

                    self.update_leaderboard().await;
                    let leaderboard = self.state.leaderboard.get().clone();
                    let winner_name = leaderboard.first()
                        .map(|e| e.name.clone())
                        .unwrap_or_else(|| "No winner".to_string());

                    // Update global stats and achievements for all players who participated
                    let players = self.state.players_list.get().clone();
                    let total_questions = *self.state.total_questions.get();
                    let current_time = self.runtime.system_time();

                    for player in players.iter() {
                        // Parse chain_id from string
                        if let Ok(chain_id) = player.chain_id.parse::<ChainId>() {
                            let is_winner = player.name == winner_name;
                            self.update_global_stats(chain_id, player, is_winner).await;

                            // Create quiz stats for achievement tracking
                            // Note: We can't track fast_answers or first_correct_count without
                            // additional state tracking, so we set them to 0 for now.
                            // These could be tracked in future iterations.
                            let quiz_stats = QuizStats {
                                won: is_winner,
                                questions_total: total_questions,
                                correct_answers: player.answers_correct,
                                fast_answers: 0, // TODO: Track during quiz
                                first_correct_count: 0, // TODO: Track during quiz
                                completed_at: current_time,
                            };

                            self.check_and_update_achievements(chain_id, player.name.clone(), quiz_stats).await;
                        }
                    }

                    // Track quiz creation for host
                    let host_chain = self.runtime.chain_id();
                    let player_count = players.len() as u32;
                    self.track_quiz_created(host_chain, player_count).await;

                    // FIX BUG #5: Unsubscribe from all cross-chain players
                    let app_id = self.runtime.application_id().forget_abi();
                    let stream_name = self.stream_name();
                    let my_chain_for_cleanup = self.runtime.chain_id();

                    self.state.players.for_each_index_value(|player_chain, _| {
                        if player_chain != my_chain_for_cleanup {
                            self.runtime.unsubscribe_from_events(player_chain, app_id, stream_name.clone());
                            eprintln!("[CLEANUP] Unsubscribed from player {:?}", player_chain);
                        }
                        Ok(())
                    }).await.ok();

                    self.runtime.emit(self.stream_name(), &QuizEvent::QuizFinished {
                        final_leaderboard: leaderboard,
                        winner: winner_name.clone(),
                    });

                    eprintln!("[QUIZ] Finished! Winner: {} - Global stats and achievements updated", winner_name);
                } else {
                    // Move to next question
                    self.state.current_question.set(next);
                    self.state.status.set(QuizStatus::InProgress);
                    
                    if let Some(q) = questions.get(next as usize) {
                        let timestamp = self.runtime.system_time();
                        let public_q = q.to_public(next);
                        
                        self.state.question_start_time.set(Some(timestamp));
                        
                        self.runtime.emit(self.stream_name(), &QuizEvent::QuestionStarted {
                            question: public_q,
                            start_time: timestamp,
                        });
                        
                        eprintln!("[QUIZ] Question {}/{}: {}", next + 1, total, q.text);
                    }
                }
            }
            
            Operation::EndQuiz => {
                self.state.status.set(QuizStatus::Finished);

                self.update_leaderboard().await;
                let leaderboard = self.state.leaderboard.get().clone();
                let winner_name = leaderboard.first()
                    .map(|e| e.name.clone())
                    .unwrap_or_else(|| "No winner".to_string());

                // FIX BUG #4: Notify all cross-chain players before ending
                let players = self.state.players_list.get().clone();
                let my_chain = self.runtime.chain_id();

                for player in &players {
                    if let Ok(chain_id) = player.chain_id.parse::<ChainId>() {
                        if chain_id != my_chain {
                            self.runtime
                                .prepare_message(Message::QuizEnded {
                                    final_scores: leaderboard.clone(),
                                    winner: winner_name.clone(),
                                })
                                .with_tracking()
                                .send_to(chain_id);
                            eprintln!("[CLEANUP] Sent QuizEnded to player {:?}", chain_id);
                        }
                    }
                }

                // Update global stats and achievements for all players who participated
                let total_questions = *self.state.total_questions.get();
                let current_time = self.runtime.system_time();

                for player in players.iter() {
                    // Parse chain_id from string
                    if let Ok(chain_id) = player.chain_id.parse::<ChainId>() {
                        let is_winner = player.name == winner_name;
                        self.update_global_stats(chain_id, player, is_winner).await;

                        // Create quiz stats for achievement tracking
                        let quiz_stats = QuizStats {
                            won: is_winner,
                            questions_total: total_questions,
                            correct_answers: player.answers_correct,
                            fast_answers: 0, // TODO: Track during quiz
                            first_correct_count: 0, // TODO: Track during quiz
                            completed_at: current_time,
                        };

                        self.check_and_update_achievements(chain_id, player.name.clone(), quiz_stats).await;
                    }
                }

                // Track quiz creation for host
                let host_chain = self.runtime.chain_id();
                let player_count = players.len() as u32;
                self.track_quiz_created(host_chain, player_count).await;

                // FIX BUG #5: Unsubscribe from all cross-chain players
                let app_id = self.runtime.application_id().forget_abi();
                let stream_name = self.stream_name();

                self.state.players.for_each_index_value(|player_chain, _| {
                    if player_chain != my_chain {
                        self.runtime.unsubscribe_from_events(player_chain, app_id, stream_name.clone());
                        eprintln!("[CLEANUP] Unsubscribed from player {:?}", player_chain);
                    }
                    Ok(())
                }).await.ok();

                self.runtime.emit(self.stream_name(), &QuizEvent::QuizFinished {
                    final_leaderboard: leaderboard,
                    winner: winner_name,
                });

                eprintln!("[QUIZ] Ended by host - Global stats and achievements updated for all players");
            }
            
            // ================================================================
            // PLAYER OPERATIONS
            // ================================================================
            
            Operation::JoinQuiz { host_chain, player_name } => {
                let player_chain = self.runtime.chain_id();

                // Check if we're joining our own chain (same-chain join for demo)
                if player_chain == host_chain {
                    // Same chain - add player directly without cross-chain message
                    eprintln!("[JOIN] Same-chain join: adding {} directly", player_name);

                    // Get current players list
                    let mut players = self.state.players_list.get().clone();

                    // FIX BUG #3: Check name uniqueness FIRST before any storage modification
                    if players.iter().any(|p| p.name == player_name) {
                        eprintln!("[JOIN] Player name '{}' already taken!", player_name);
                        return;
                    }

                    // Now safe to initialize global stats (after validation)
                    let _global_stats = self.get_or_create_global_stats(player_chain, player_name.clone()).await;

                    // Add new player
                    let player = PlayerInfo {
                        name: player_name.clone(),
                        chain_id: player_chain.to_string(),
                        score: 0,
                        answers_correct: 0,
                        answers_total: 0,
                    };
                    players.push(player);
                    let count = players.len() as u32;
                    self.state.players_list.set(players);

                    // Update leaderboard from players_list
                    self.update_leaderboard().await;
                    
                    // Emit player joined event with leaderboard for real-time lobby sync
                    let lobby_leaderboard = self.state.leaderboard.get().clone();
                    self.runtime.emit(self.stream_name(), &QuizEvent::PlayerJoined {
                        name: player_name.clone(),
                        chain_id: player_chain.to_string(),
                        player_count: count,
                        updated_leaderboard: lobby_leaderboard,  // BUG FIX: Send leaderboard to all players
                    });
                    
                    eprintln!("[JOIN] {} added directly (total: {})", player_name, count);
                    return;
                }
                
                // Different chain - use cross-chain messaging
                // Store host chain reference
                self.state.subscribed_host.set(Some(host_chain));
                self.state.has_answered.set(false);
                self.state.my_score.set(0);
                
                // Subscribe to host's event stream
                let app_id = self.runtime.application_id().forget_abi();
                self.runtime.subscribe_to_events(host_chain, app_id, self.stream_name());
                
                // Send join request to host with tracking for reliable delivery
                self.runtime
                    .prepare_message(Message::JoinRequest {
                        player_chain,
                        player_name: player_name.clone(),
                    })
                    .with_tracking()
                    .send_to(host_chain);
                
                eprintln!("[PLAYER] {} joining quiz on host {:?}", player_name, host_chain);
            }
            
            Operation::SubmitAnswer { answer_index, player_name: submitted_player_name } => {
                let player_chain = self.runtime.chain_id();
                let timestamp = self.runtime.system_time();
                
                // Check if we're on the host chain (same-chain demo mode)
                let is_host_chain = self.state.host_chain.get().as_ref() == Some(&player_chain);
                
                if is_host_chain {
                    // Same-chain mode - process answer directly
                    eprintln!("[SAME-CHAIN] Processing answer {} directly", answer_index);
                    
                    // Check quiz is in progress
                    if *self.state.status.get() != QuizStatus::InProgress {
                        eprintln!("[ANSWER] Quiz not in progress, ignoring");
                        return;
                    }
                    
                    // Get question start time (with tolerance for clock skew)
                    let start_time = match self.state.question_start_time.get() {
                        Some(t) => *t,
                        None => return,
                    };
                    
                    // Check if correct
                    let current_idx = *self.state.current_question.get();
                    let questions = self.state.questions.get();
                    let is_correct = questions
                        .get(current_idx as usize)
                        .map(|q| q.correct_index == answer_index)
                        .unwrap_or(false);
                    
                    // Calculate response time
                    let response_time_ms = timestamp.micros().saturating_sub(start_time.micros()) / 1000;

                    // FIX BUG #11: Add answer to MapView BEFORE calculating points
                    // This ensures same-chain answers are tracked for consistency
                    let answer = Answer {
                        answer_index,
                        timestamp,
                    };
                    // Use the player's actual chain for same-chain mode
                    self.state.current_answers.insert(&player_chain, answer).unwrap();

                    // FIX BUG #8: Use order-based scoring for same-chain (consistent with cross-chain)
                    let points = if is_correct {
                        // Count how many players already answered correctly for this question
                        // We need to check who answered before us
                        let mut correct_count = 0u32;

                        // Check MapView for answers that came before (both same-chain and cross-chain)
                        self.state.current_answers.for_each_index_value(|chain, ans| {
                            // Skip our own answer
                            if chain == player_chain {
                                return Ok(());
                            }
                            if ans.answer_index == questions.get(current_idx as usize)
                                .map(|q| q.correct_index)
                                .unwrap_or(255)
                                && ans.timestamp < timestamp
                            {
                                correct_count += 1;
                            }
                            Ok(())
                        }).await.ok();

                        Self::calculate_points(correct_count)
                    } else {
                        0
                    };
                    
                    // Update player in players_list - use provided name for identification!
                    let target_name = submitted_player_name.clone().unwrap_or_else(|| "Unknown".to_string());

                    // FIX BUG #3: Use composite key to prevent race condition
                    let player_chain_str = player_chain.to_string();
                    let question_key = (player_chain_str.clone(), current_idx);

                    // Check if already answered THIS specific question
                    if self.state.answered_questions.get(&question_key).await.unwrap_or(None).unwrap_or(false) {
                        eprintln!("[SAME-CHAIN] Player {} already answered question {} (race condition prevented)",
                            target_name, current_idx);
                        return;
                    }

                    let mut players = self.state.players_list.get().clone();
                    let mut found_player = false;

                    // Find player by their actual name
                    for p in &mut players {
                        if p.name == target_name {
                            found_player = true;
                            p.score += points;
                            // FIX BUG #1 (Semantic): Increment answers_total by 1 (not set to question index)
                            // This matches cross-chain behavior and correctly tracks answer count
                            p.answers_total += 1;
                            if is_correct {
                                p.answers_correct += 1;
                            }
                            eprintln!("[SAME-CHAIN] Updated {} score to {} (answered Q{})", p.name, p.score, current_idx);
                            break;
                        }
                    }

                    if !found_player {
                        eprintln!("[SAME-CHAIN] Player '{}' not found in players_list", target_name);
                        return;
                    }

                    // Mark as answered to prevent duplicate submissions
                    self.state.answered_questions.insert(&question_key, true).unwrap();

                    self.state.players_list.set(players);

                    // Update leaderboard
                    self.update_leaderboard().await;

                    // Calculate streak (count consecutive correct answers for this player)
                    let streak = if is_correct {
                        // Get player's answers_correct as a simple streak counter
                        self.state.players_list.get()
                            .iter()
                            .find(|p| p.name == target_name)
                            .map(|p| p.answers_correct)
                            .unwrap_or(0)
                    } else {
                        0
                    };

                    // Add to activity feed for live sync
                    self.add_activity(target_name.clone(), is_correct, points, response_time_ms, streak);

                    // Emit event
                    self.runtime.emit(self.stream_name(), &QuizEvent::AnswerReceived {
                        player_name: target_name.clone(),
                        is_correct,
                        points_earned: points,
                        response_time_ms,
                    });

                    eprintln!("[SAME-CHAIN] {} answered (correct: {}, +{} pts)", target_name, is_correct, points);
                    return;
                }
                
                // Cross-chain mode - send to host
                // Check if already answered
                if *self.state.has_answered.get() {
                    eprintln!("[PLAYER] Already answered this question");
                    return;
                }
                
                let host = match self.state.subscribed_host.get() {
                    Some(h) => *h,
                    None => {
                        eprintln!("[PLAYER] Not subscribed to any quiz");
                        return;
                    }
                };
                
                // Mark as answered locally
                self.state.has_answered.set(true);

                // FIX BUG #2: Include player_name in cross-chain message
                let player_name_value = submitted_player_name.clone().unwrap_or_else(|| "Unknown".to_string());

                // Send answer to host with tracking for reliable delivery
                self.runtime
                    .prepare_message(Message::AnswerSubmission {
                        player_chain,
                        player_name: player_name_value.clone(),
                        answer_index,
                        submitted_at: timestamp,
                    })
                    .with_tracking()
                    .send_to(host);

                eprintln!("[PLAYER] {} submitted answer {} at {:?}", player_name_value, answer_index, timestamp);
            }
            
            Operation::LeaveQuiz => {
                if let Some(host) = self.state.subscribed_host.get() {
                    let player_chain = self.runtime.chain_id();
                    
                    // Unsubscribe from host events
                    let app_id = self.runtime.application_id().forget_abi();
                    self.runtime.unsubscribe_from_events(*host, app_id, self.stream_name());
                    
                    // Notify host with tracking
                    self.runtime
                        .prepare_message(Message::PlayerLeaving { player_chain })
                        .with_tracking()
                        .send_to(*host);
                    
                    // Clear local state
                    self.state.subscribed_host.set(None);
                    self.state.current_question_data.set(None);
                    self.state.has_answered.set(false);
                    
                    eprintln!("[PLAYER] Left quiz");
                }
            }
        }
    }

    async fn execute_message(&mut self, message: Message) {
        match message {
            Message::JoinRequest { player_chain, player_name } => {
                // Verify we're the host
                let my_chain = self.runtime.chain_id();
                let host = self.state.host_chain.get();

                if host.as_ref() != Some(&my_chain) {
                    eprintln!("[MSG] Not the host, ignoring join request");
                    return;
                }

                // Add player if not already registered
                if self.state.players.contains_key(&player_chain).await.unwrap_or(false) {
                    eprintln!("[MSG] Player already registered");
                    return;
                }

                // CRITICAL FIX BUG #7: Check name uniqueness FIRST before inserting anywhere
                let players_list = self.state.players_list.get();
                if players_list.iter().any(|p| p.name == player_name) {
                    eprintln!("[MSG] Player name '{}' already taken", player_name);
                    // Send rejection - don't add to any storage
                    return;
                }

                let player = PlayerInfo {
                    name: player_name.clone(),
                    chain_id: player_chain.to_string(),
                    score: 0,
                    answers_correct: 0,
                    answers_total: 0,
                };

                // Now safe to add to BOTH players map AND players_list
                self.state.players.insert(&player_chain, player.clone()).unwrap();

                // Add cross-chain player to players_list (same as same-chain join)
                let mut players_list = players_list.clone();
                players_list.push(player);
                self.state.players_list.set(players_list);
                eprintln!("[HOST] Added '{}' to players_list for cross-chain sync", player_name);

                // Subscribe host to player chain (for bidirectional comms)
                self.subscribe_player(player_chain);

                // Count players from players_list (accurate count including cross-chain)
                let count = self.state.players_list.get().len() as u32;

                // Update leaderboard to include new cross-chain player
                self.update_leaderboard().await;

                // Emit player joined event with leaderboard for real-time lobby sync
                let lobby_leaderboard = self.state.leaderboard.get().clone();
                self.runtime.emit(self.stream_name(), &QuizEvent::PlayerJoined {
                    name: player_name.clone(),
                    chain_id: player_chain.to_string(),
                    player_count: count,
                    updated_leaderboard: lobby_leaderboard,  // BUG FIX: Send leaderboard to all players
                });

                // Send welcome message with tracking
                let title = self.state.title.get().clone();
                let status = *self.state.status.get();
                let current_leaderboard = self.state.leaderboard.get().clone();  // BUG FIX: Include leaderboard
                let questions = self.state.questions.get().clone();  // BUG FIX #23: Send questions to player

                self.runtime
                    .prepare_message(Message::WelcomePlayer {
                        quiz_title: title,
                        player_count: count,
                        status,
                        current_leaderboard,  // BUG FIX: Send current leaderboard to player
                        questions,  // BUG FIX #23: Send questions so player can preview quiz
                    })
                    .with_tracking()
                    .send_to(player_chain);

                eprintln!("[HOST] Cross-chain player '{}' joined (total: {})", player_name, count);
            }
            
            Message::AnswerSubmission { player_chain, player_name, answer_index, submitted_at } => {
                // Verify we're the host
                let my_chain = self.runtime.chain_id();
                if self.state.host_chain.get().as_ref() != Some(&my_chain) {
                    return;
                }
                
                // Check quiz is in progress
                if *self.state.status.get() != QuizStatus::InProgress {
                    eprintln!("[HOST] Quiz not in progress, ignoring answer");
                    return;
                }
                
                // Check if already answered
                if self.state.current_answers.contains_key(&player_chain).await.unwrap_or(false) {
                    eprintln!("[HOST] Player already answered");
                    return;
                }
                
                // Verify timestamp is after question start
                let start_time = match self.state.question_start_time.get() {
                    Some(t) => *t,
                    None => return,
                };
                
                if submitted_at < start_time {
                    eprintln!("[HOST] Invalid timestamp - before question start");
                    return;
                }
                
                // Record the answer
                let answer = Answer {
                    answer_index,
                    timestamp: submitted_at,
                };
                self.state.current_answers.insert(&player_chain, answer).unwrap();
                
                // Check if correct
                let current_idx = *self.state.current_question.get();
                let questions = self.state.questions.get();
                let is_correct = questions
                    .get(current_idx as usize)
                    .map(|q| q.correct_index == answer_index)
                    .unwrap_or(false);
                
                // Calculate response time
                let response_time_ms = submitted_at.micros().saturating_sub(start_time.micros()) / 1000;
                
                // FIX BUG #2: Use player_name from message instead of lookup
                let mut player = self.state.players.get(&player_chain).await
                    .ok().flatten()
                    .unwrap_or_else(|| {
                        PlayerInfo {
                            name: player_name.clone(),
                            chain_id: player_chain.to_string(),
                            score: 0,
                            answers_correct: 0,
                            answers_total: 0,
                        }
                    });
                
                let points = if is_correct {
                    // Count how many correct answers came before
                    let mut order = 0u32;
                    self.state.current_answers.for_each_index_value(|chain, ans| {
                        if chain != player_chain {
                            let q = questions.get(current_idx as usize);
                            if let Some(q) = q {
                                if ans.answer_index == q.correct_index && ans.timestamp < submitted_at {
                                    order += 1;
                                }
                            }
                        }
                        Ok(())
                    }).await.ok();
                    
                    Self::calculate_points(order)
                } else {
                    0
                };
                
                // Update player score
                player.score += points;
                player.answers_total += 1;
                if is_correct {
                    player.answers_correct += 1;
                }
                self.state.players.insert(&player_chain, player.clone()).unwrap();
                
                // ALSO update players_list (for same-chain demo sync)
                let mut players = self.state.players_list.get().clone();
                for p in &mut players {
                    if p.name == player_name {
                        p.score = player.score;
                        p.answers_correct = player.answers_correct;
                        p.answers_total = player.answers_total;
                        break;
                    }
                }
                self.state.players_list.set(players);

                // Update leaderboard for GraphQL queries
                self.update_leaderboard().await;

                // FIX BUG #9: Add activity tracking for cross-chain answers
                let streak = if is_correct {
                    player.answers_correct
                } else {
                    0
                };

                self.add_activity(
                    player_name.clone(),
                    is_correct,
                    points,
                    response_time_ms,
                    streak
                );

                // Emit answer received event
                self.runtime.emit(self.stream_name(), &QuizEvent::AnswerReceived {
                    player_name: player_name.clone(),
                    is_correct,
                    points_earned: points,
                    response_time_ms,
                });

                eprintln!("[HOST] {} answered {} (correct: {}, +{} pts, {}ms)",
                    player_name, answer_index, is_correct, points, response_time_ms);
            }
            
            Message::PlayerLeaving { player_chain } => {
                if let Ok(Some(player)) = self.state.players.get(&player_chain).await {
                    let name = player.name.clone();
                    self.state.players.remove(&player_chain).unwrap();

                    // FIX BUG #1: Also remove from players_list
                    let mut players = self.state.players_list.get().clone();
                    players.retain(|p| p.name != name);
                    self.state.players_list.set(players);

                    // Update leaderboard after removal
                    self.update_leaderboard().await;

                    // BUG FIX: Emit PlayerLeft with updated leaderboard for real-time sync
                    let updated_leaderboard = self.state.leaderboard.get().clone();
                    self.runtime.emit(self.stream_name(), &QuizEvent::PlayerLeft {
                        name: name.clone(),
                        updated_leaderboard,
                    });

                    eprintln!("[HOST] Player '{}' left and removed from players_list", name);
                }
            }
            
            Message::WelcomePlayer { quiz_title, player_count, status, current_leaderboard, questions } => {
                // CRITICAL: Player receives welcome - UPDATE INITIAL STATE INCLUDING LEADERBOARD AND QUESTIONS!
                self.state.title.set(quiz_title.clone());
                self.state.status.set(status);
                self.state.leaderboard.set(current_leaderboard.clone());  // BUG FIX: Set initial leaderboard!
                self.state.questions.set(questions.clone());  // BUG FIX #23: Store questions from host!

                // BUG FIX #25: Set first question immediately when joining (prevents flicker)
                let first_question = questions.get(0).map(|q| q.to_public(0));
                self.state.current_question_data.set(first_question);
                self.state.has_answered.set(false);
                self.state.my_score.set(0);
                self.state.current_question.set(0);

                eprintln!("[PLAYER] Joined '{}' ({} players, status: {:?})",
                    quiz_title, player_count, status);
                eprintln!("[PLAYER] Initial leaderboard has {} entries", current_leaderboard.len());
                eprintln!("[PLAYER] Received {} questions from host", questions.len());  // BUG FIX #23
                eprintln!("[PLAYER] Cleared old question data from previous quiz");
            }
            
            Message::QuizEnded { final_scores, winner } => {
                // CRITICAL: Player receives quiz end - UPDATE STATE!
                self.state.status.set(QuizStatus::Finished);
                self.state.leaderboard.set(final_scores.clone());
                self.state.subscribed_host.set(None);
                self.state.current_question_data.set(None);

                // Log final scores
                for entry in &final_scores {
                    eprintln!("[PLAYER] Final: {} = {} pts", entry.name, entry.score);
                }

                eprintln!("[PLAYER] Quiz ended! Winner: {}", winner);
            }
        }
    }

    async fn process_streams(&mut self, streams: Vec<linera_sdk::linera_base_types::StreamUpdate>) {
        let my_chain = self.runtime.chain_id();
        
        for stream in streams {
            // Skip events from ourselves
            if stream.chain_id == my_chain {
                continue;
            }
            
            for index in stream.previous_index..stream.next_index {
                let event: QuizEvent = self.runtime.read_event(
                    stream.chain_id,
                    stream.stream_id.stream_name.clone(),
                    index,
                );
                
                match event {
                    QuizEvent::QuestionStarted { question, start_time: _ } => {
                        // Player receives new question - UPDATE ALL RELEVANT STATE!
                        self.state.current_question_data.set(Some(question.clone()));
                        self.state.has_answered.set(false);
                        self.state.status.set(QuizStatus::InProgress);  // CRITICAL: Update status!
                        self.state.current_question.set(question.index as u32);  // CRITICAL: Track current question!

                        eprintln!("[STREAM] Question {}: {}", question.index + 1, question.text);
                    }
                    
                    QuizEvent::QuestionEnded { correct_answer, leaderboard } => {
                        // Question ended - show results AND update local leaderboard
                        eprintln!("[STREAM] Question ended. Correct: {}", correct_answer);

                        // Update player's local leaderboard state for real-time sync
                        self.state.leaderboard.set(leaderboard.clone());

                        for entry in leaderboard.iter() {
                            eprintln!("  {}. {} - {} pts", entry.rank, entry.name, entry.score);
                        }
                    }

                    QuizEvent::AnswerReceived { player_name, is_correct, points_earned, response_time_ms } => {
                        // Someone answered - live feed - ADD TO ACTIVITY FEED
                        let status = if is_correct { "✓" } else { "✗" };
                        eprintln!("[STREAM] {} {} (+{} pts, {}ms)",
                            player_name, status, points_earned, response_time_ms);

                        // Add to activity feed for real-time sync
                        let mut feed = self.state.activity_feed.get().clone();
                        feed.insert(0, ActivityEntry {
                            id: feed.len() as u64,
                            player_name: player_name.clone(),
                            is_correct,
                            points: points_earned,
                            response_time_ms,
                            streak: 0, // Streak not sent in event, set to 0
                        });
                        // Keep only last 20 entries
                        feed.truncate(20);
                        self.state.activity_feed.set(feed);
                    }

                    QuizEvent::QuizFinished { final_leaderboard, winner } => {
                        eprintln!("[STREAM] Quiz finished! Winner: {}", winner);
                        // CRITICAL: Update status and final leaderboard!
                        self.state.status.set(QuizStatus::Finished);
                        self.state.leaderboard.set(final_leaderboard.clone());
                        self.state.subscribed_host.set(None);
                        self.state.current_question_data.set(None);
                    }

                    QuizEvent::PlayerJoined { name, player_count, updated_leaderboard, .. } => {
                        eprintln!("[STREAM] {} joined ({} players)", name, player_count);
                        // BUG FIX: Update local leaderboard in real-time when player joins
                        self.state.leaderboard.set(updated_leaderboard.clone());
                    }

                    QuizEvent::PlayerLeft { name, updated_leaderboard } => {
                        eprintln!("[STREAM] {} left", name);
                        // BUG FIX: Update local leaderboard in real-time when player leaves
                        self.state.leaderboard.set(updated_leaderboard.clone());
                    }

                    QuizEvent::QuizStarted { total_questions } => {
                        eprintln!("[STREAM] Quiz started! {} questions", total_questions);

                        // CRITICAL FIX: Clear old question data when new quiz starts AND update state
                        self.state.current_question_data.set(None);
                        self.state.has_answered.set(false);
                        self.state.my_score.set(0);
                        self.state.status.set(QuizStatus::InProgress);  // Update status to in progress
                        self.state.total_questions.set(total_questions);  // Track total questions
                    }

                    QuizEvent::AchievementUnlocked { player_name, achievement } => {
                        eprintln!("[STREAM] {} unlocked achievement: {} - {}",
                            player_name,
                            achievement.display_name(),
                            achievement.description());
                    }
                }
            }
        }
    }

    async fn store(mut self) {
        self.state.save().await.expect("Failed to save state");
    }
}
