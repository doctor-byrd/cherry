import { pgTable, uuid, varchar, numeric, integer, boolean, timestamp, jsonb, pgEnum, index, primaryKey, uniqueIndex, text } from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// ------------------------------------------------------------
// ENUMS
// ------------------------------------------------------------
export const userRoleEnum = pgEnum('user_role', ['user', 'admin']);
export const depositStatusEnum = pgEnum('deposit_status', ['pending', 'confirmed', 'failed']);
export const withdrawalStatusEnum = pgEnum('withdrawal_status', ['pending', 'processing', 'completed', 'failed']);
export const marketOutcomeEnum = pgEnum('market_outcome', ['YES', 'NO']);
export const transactionTypeEnum = pgEnum('transaction_type', [
  // External blockchain transactions
  'deposit',           // User deposited stablecoins from external wallet
  'withdrawal',        // User withdrew stablecoins to external wallet
  'fee',               // Platform fee deducted from poker pot or prediction market
  // Prediction Market transactions
  'prediction_trade',
  'prediction_payout',
  // Poker game transactions
  'game_buyin',        // Buy-in to a poker table (deduction)
  'game_payout',       // Winnings from a poker hand or tournament (addition)
  'game_refund',       // Refund when leaving table early (addition)
  'tournament_prize',  // Tournament prize award (addition)
  // Slot game transactions
  'slot_bet',          // Slot spin bet (deduction)
  'slot_win',          // Slot win (addition)
  'jackpot_contribution', // Portion of bet added to progressive jackpot
  'jackpot_win',       // Jackpot win (addition)
  
  // Administrative
  'admin_adjustment',  // Manual balance adjustment by admin
]);

// ------------------------------------------------------------
// USERS
// ------------------------------------------------------------
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  walletAddress: varchar('wallet_address', { length: 42 }).notNull().unique(),
  role: userRoleEnum('user_role').default('user'),
  name: varchar('name', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ------------------------------------------------------------
// INTERNAL BALANCES (one row per user)
// ------------------------------------------------------------
export const userBalances = pgTable('user_balances', {
  userId: uuid('user_id').references(() => users.id).primaryKey(),
  balance: numeric('balance', { precision: 40, scale: 18 }).notNull().default('0'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ------------------------------------------------------------
// TRANSACTIONS (ledger)
// ------------------------------------------------------------
export const transactions = pgTable('transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  type: transactionTypeEnum('type').notNull(),
  amount: numeric('amount', { precision: 40, scale: 18 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 40, scale: 18 }).notNull(),
  referenceId: text('reference_id'), // now using 'text' import
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  transactionsIndex: index('transactions_user_created_idx').on(table.userId, table.createdAt),
}));

// ------------------------------------------------------------
// DEPOSITS
// ------------------------------------------------------------
export const deposits = pgTable('deposits', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  txHash: varchar('tx_hash', { length: 66 }).notNull().unique(),
  fromAddress: varchar('from_address', { length: 42 }).notNull(),
  amount: numeric('amount', { precision: 40, scale: 18 }).notNull(),
  blockNumber: integer('block_number'),
  status: depositStatusEnum('status').notNull().default('pending'),
  confirmations: integer('confirmations').default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  statusIdx: index('deposits_status_idx').on(table.status),          // added index
  createdAtIdx: index('deposits_created_at_idx').on(table.createdAt), // added index
}));

// ------------------------------------------------------------
// WITHDRAWALS (added confirmations column)
// ------------------------------------------------------------
export const withdrawals = pgTable('withdrawals', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  toAddress: varchar('to_address', { length: 42 }).notNull(),
  amount: numeric('amount', { precision: 40, scale: 18 }).notNull(),
  txHash: varchar('tx_hash', { length: 66 }),
  status: withdrawalStatusEnum('status').notNull().default('pending'),
  confirmations: integer('confirmations').default(0),                // added column
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  statusIdx: index('withdrawals_status_idx').on(table.status),        // added index
  createdAtIdx: index('withdrawals_created_at_idx').on(table.createdAt), // added index
}));

// ------------------------------------------------------------
// POKER: GAME SESSIONS
// ------------------------------------------------------------
export const gameSessions = pgTable('game_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tableType: integer('table_type').notNull(),
  buyIn: numeric('buy_in', { precision: 12, scale: 0 }).notNull(),
  blindIndex: integer('blind_index').notNull(),
  dealerPosition: integer('dealer_position'),
  round: integer('round').default(0),
  gameState: jsonb('game_state'),
  startedAt: timestamp('started_at').defaultNow(),
  endedAt: timestamp('ended_at'),
  status: varchar('status', { length: 20 }).default('active'),
});

// Players in a poker game session
export const gamePlayers = pgTable('game_players', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => gameSessions.id, { onDelete: 'cascade' }),
  userId: uuid('user_id'),
  seat: integer('seat').notNull(),
  isBot: boolean('is_bot').default(false),
  botType: integer('bot_type'),
  botLevel: integer('bot_level'),
  initialChips: numeric('initial_chips', { precision: 12, scale: 0 }).notNull(),
  finalChips: numeric('final_chips', { precision: 12, scale: 0 }),
  playerData: jsonb('player_data'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Hand history for poker
export const handHistory = pgTable('hand_history', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => gameSessions.id, { onDelete: 'cascade' }),
  handNumber: integer('hand_number').notNull(),
  communityCards: jsonb('community_cards'),
  players: jsonb('players'),
  winnerSeats: jsonb('winner_seats'),
  winAmounts: jsonb('win_amounts'),
  timestamp: timestamp('timestamp').defaultNow(),
});

// Player statistics
export const playerStats = pgTable('player_stats', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  totalHandsPlayed: integer('total_hands_played').default(0),
  totalHandsWon: integer('total_hands_won').default(0),
  totalTournamentsPlayed: integer('total_tournaments_played').default(0),
  totalTournamentsWon: integer('total_tournaments_won').default(0),
  totalCashGamesPlayed: integer('total_cash_games_played').default(0),
  totalProfit: numeric('total_profit', { precision: 12, scale: 0 }).default('0'),
  highestChips: numeric('highest_chips', { precision: 12, scale: 0 }).default('0'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ------------------------------------------------------------
// SLOTS: Progressive Jackpot
// ------------------------------------------------------------
export const slotJackpot = pgTable('slot_jackpot', {
  id: integer('id').primaryKey().default(1),
  amount: numeric('amount', { precision: 20, scale: 2 }).notNull().default('0'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// SLOTS: Spin History
export const slotSpins = pgTable('slot_spins', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  betAmount: numeric('bet_amount', { precision: 12, scale: 2 }).notNull(),
  betId: integer('bet_id').notNull(),
  freeSpin: boolean('free_spin').default(false),
  symbols: jsonb('symbols').notNull(),
  winningLines: jsonb('winning_lines'),
  totalWin: numeric('total_win', { precision: 12, scale: 2 }).notNull().default('0'),
  jackpotWon: boolean('jackpot_won').default(false),
  freeSpinsAwarded: integer('free_spins_awarded').default(0),
  balanceBefore: numeric('balance_before', { precision: 12, scale: 2 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }).notNull(),
  jackpotBefore: numeric('jackpot_before', { precision: 20, scale: 2 }).notNull(),
  jackpotAfter: numeric('jackpot_after', { precision: 20, scale: 2 }).notNull(),
  createdAt: timestamp('created_at').defaultNow(),
}, (table) => ({
  userIdx: index('slot_spins_user_idx').on(table.userId),
  createdAtIdx: index('slot_spins_created_at_idx').on(table.createdAt),
}));

// ------------------------------------------------------------
// PREDICTION MARKETS
// ------------------------------------------------------------
export const markets = pgTable('markets', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  category: varchar('category', { length: 100 }),
  volume: numeric('volume', { precision: 40, scale: 18 }).notNull().default('0'),
  feeBasisPoints: integer('fee_basis_points').notNull().default(30),
  resolutionSource: text('resolution_source'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedOutcome: marketOutcomeEnum('resolved_outcome'),
  liquidityParameterB: numeric('liquidity_parameter_b', { precision: 40, scale: 18 }).notNull().default('250'),
  currentYesQuantity: numeric('current_yes_quantity', { precision: 40, scale: 18 }).notNull().default('0'),
  currentNoQuantity: numeric('current_no_quantity', { precision: 40, scale: 18 }).notNull().default('0'),
  createdBy: uuid('created_by').references(() => users.id).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  metadata: jsonb('metadata').default('{}'),
}, (table) => {
  return {
    // Index for active markets
    marketsActiveIndex: index('markets_active_idx').on(table.expiresAt).where(sql`${table.resolvedAt} IS NULL`),
  }
});

// ------------------------------------------------------------
// Comments (user opinions per market)
// ------------------------------------------------------------
export const marketComments = pgTable('market_comments', {
  id: uuid('id').defaultRandom().primaryKey(),
  marketId: uuid('market_id').references(() => markets.id).notNull(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  content: text('content').notNull(),
  parentId: uuid('parent_id'), // for replies, self‑reference
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  marketIdx: index('market_comments_market_idx').on(table.marketId),
  userIdx: index('market_comments_user_idx').on(table.userId),
}));

// ------------------------------------------------------------
// PREDICTION POSITIONS (user holdings per market)
// ------------------------------------------------------------
export const predictionPositions = pgTable('prediction_positions', {
  userId: uuid('user_id').references(() => users.id).notNull(),
  marketId: uuid('market_id').references(() => markets.id).notNull(),
  yesShares: numeric('yes_shares', { precision: 40, scale: 18 }).notNull().default('0'),
  noShares: numeric('no_shares', { precision: 40, scale: 18 }).notNull().default('0'),
  claimed: boolean('claimed').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.userId, table.marketId] }),
}));

// ------------------------------------------------------------
// MARKET PRICE HISTORY (for prediction markets)
// ------------------------------------------------------------
export const marketPriceHistory = pgTable('market_price_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  marketId: uuid('market_id').references(() => markets.id).notNull(),
  yesPrice: numeric('yes_price', { precision: 40, scale: 18 }).notNull(),
  noPrice: numeric('no_price', { precision: 40, scale: 18 }).notNull(),
  timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow().notNull(),
}, (table) => {
  return {
    // Index for fast time‑series queries per market
    marketTimeIndex: index('market_price_history_market_time_idx').on(table.marketId, table.timestamp),
  };
});


// ------------------------------------------------------------
// RELATIONS
// ------------------------------------------------------------
export const usersRelations = relations(users, ({ one, many }) => ({
  balances: one(userBalances, { fields: [users.id], references: [userBalances.userId] }),
  comments: many(marketComments),
  transactions: many(transactions),
  deposits: many(deposits),
  withdrawals: many(withdrawals),
  predictionPositions: many(predictionPositions),
}));

// Indexes for performance (optional, can be used in migrations)
export const indexes = {
  userWalletIdx: 'idx_users_wallet',
  sessionStatusIdx: 'idx_game_sessions_status',
  handSessionIdx: 'idx_hand_history_session',
};