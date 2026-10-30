export function sharedTypes(): string {
  return 'shared-types';
}

export enum UserRoles {
  USER = 'user',
  ADMIN = 'admin',
}

export enum TransactionType {
  DEPOSIT = 'deposit', 
  WITHDRAWAL = 'withdrawal', 
  FEE = 'fee',
  PREDICTION_TRADE = 'prediction_trade', 
  PREDICTION_PAYOUT = 'prediction_payout',
  COMBO_TRADE = 'combo_trade',
  COMBO_PAYOUT = 'combo_payout',
  COMBO_REFUND = 'combo_refund',
  ADMIN_ADJUSTMENT = 'admin_adjustment',
  GAME_BUYIN = 'game_buyin', 
  GAME_PAYOUT = 'game_payout', 
  GAME_REFUND = 'game_refund',
  TOURNAMENT_PRIZE = 'tournament_prize', 
  SLOT_BET = 'slot_bet', 
  SLOT_WIN = 'slot_win', 
  JACKPOT_CONTRIBUTION = 'jackpot_contribution', 
  JACKPOT_WIN = 'jackpot_win'
}

export enum DepositStatus   { 
  PENDING='pending', 
  CONFIRMED='confirmed', 
  FAILED='failed' 
}

export enum WithdrawalStatus{ 
  PENDING='pending', 
  PROCESSING='processing', 
  COMPLETED='completed', 
  FAILED='failed' 
}
export enum MarketOutcome   { 
  YES='YES', 
  NO='NO' 
}

/**
 * Lifecycle status of a Combo (Parlay) ticket.
 *  OPEN      - All legs unresolved, actively priced via LMSR compounded odds.
 *  WON       - Every leg resolved in favor of the selected outcome. Payout claimable.
 *  LOST      - At least one leg resolved against the selected outcome. Stake forfeited.
 *  VOID      - A leg was cancelled/expired without resolution; stake refunded to the user.
 *  SETTLED   - Payout (or refund) has been credited to the user's balance.
 */
export enum ComboStatus {
  OPEN = 'open',
  WON = 'won',
  LOST = 'lost',
  VOID = 'void',
  SETTLED = 'settled',
}

/**
 * Lifecycle status of an individual ComboLeg inside its parent ticket.
 */
export enum ComboLegStatus {
  OPEN = 'open',
  WON = 'won',
  LOST = 'lost',
  VOID = 'void',
}

/**
 * WebSocket event names emitted by the prediction service for combo updates.
 */
export enum ComboEvents {
  CREATED = 'combo.created',
  PRICED = 'combo.priced',
  STATUS_CHANGED = 'combo.status_changed',
  SETTLED = 'combo.settled',
}

export enum GameSessionStatus { 
  WAITING='waiting', 
  ACTIVE='active', 
  FINISHED='finished', 
  CANCELLED='cancelled' 
}

export enum GameKind { 
  CASH_GAME='cash_game', 
  TOURNAMENT='tournament' 
}

export enum SlotGameStatus { 
  IDLE='idle', 
  SPINNING='spinning', 
  FREE_SPINS='free_spins', 
  AWARDED='awarded' 
}

// Define core job actions
export enum CoreJobActions {
  SEND_NOTIFICATION = 'send-notification',
  SEND_EMAIL = 'send-email',
  SET_CONFIGURATION = 'set-configuration',
}

/**
 * Asset categories for organizing resources in S3/MinIO.
 * Maps to bucket folder structure: /{category}/{subPath}
 */
export enum AssetCategory {
  IMAGE = 'image',
  AUDIO = 'audio',
  VIDEO = 'video',
  MISC = 'misc',
}

/**
 * Asset visibility levels for access control.
 */
export enum AssetVisibility {
  PUBLIC = 'public',        // Accessible without auth (presigned or anonymous)
  AUTHENTICATED = 'authenticated',  // Requires valid user session
  ADMIN_ONLY = 'admin_only',        // Restricted to admins
}

/**
 * NotificationPayload interface
 * Stores metadata about notifications.
 */
export interface NotificationPayload {
  recipientId: string;      // The target User or Account profile UUID
  eventSignature: string;   // e.g., 'call.initiated'
  title: string;            // Generic title metadata indicator
  message: string;          // Human-readable alert body string
  metadata?: any;           // Context variables (transactionIds, amounts, currencies)
}

//User entity interface
export interface IUser {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRoles;
  resetToken: string | null;
  resetTokenExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/**
 * AssetMetadata interface
 * Stores metadata about uploaded assets in Storage.
 */
export interface IAssetMetadata {
  id: string;
  category: AssetCategory;
  assetKey: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  visibility: AssetVisibility;
  ownerId?: string;
  tags?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateMarketData {
  title: string;
  description?: string;
  category?: string;
  resolutionSource?: string;
  expiresAt: Date | string;
  liquidityParameterB?: string;   // defaults to '250'
  feeBasisPoints?: number;        // defaults to 30
}

export interface TradeResult {
  cost?: string;          // buy only
  credit?: string;        // sell only
  fee: string;
  totalPaid?: string;     // buy only
  netCredit?: string;     // sell only
  newYesShares?: string;  // buy only
  newNoShares?: string;   // buy only
  newBalance: string;
}

// ============================================================================
// COMBO (PARLAY) TYPES
// ============================================================================

/** A single leg requested at combo creation time. */
export interface ComboLegSpec {
  marketId: string;
  outcome: MarketOutcome;
}

/** Data required to open a new combo ticket. */
export interface CreateComboData {
  legs: ComboLegSpec[];       // 2..MAX_COMBO_LEGS distinct markets
  stake: string;              // decimal string, e.g. "10.50"
}

/** Live pricing snapshot of a combo ticket derived from current LMSR prices. */
export interface ComboQuote {
  comboId: string;
  stake: string;
  entryPrice: string;         // probability-weighted price of the parlay (0..1 per $1 payout)
  potentialPayout: string;    // stake / entryPrice (gross, before fee)
  impliedOdds: string;        // (1 - entryPrice) / entryPrice
  fee: string;
  legs: Array<{
    marketId: string;
    title: string;
    outcome: MarketOutcome;
    status: ComboLegStatus;
    selectionPrice: string;   // price of selected outcome captured at ticket creation
    currentPrice: string;     // live price of selected outcome
  }>;
}

/** Result returned when a combo is purchased. */
export interface ComboPurchaseResult {
  comboId: string;
  cost: string;               // stake paid up-front
  fee: string;
  entryPrice: string;
  potentialPayout: string;
  newBalance: string;
}

/** Result returned when a combo position is sold back / cashed out. */
export interface ComboSellResult {
  comboId: string;
  credit: string;             // gross cash-out value at current prices
  fee: string;
  netCredit: string;
  newBalance: string;
}

/** Result returned when a combo settles and pays out (or void-refunds). */
export interface ComboSettlementResult {
  comboId: string;
  userId: string;
  status: ComboStatus;
  amount: string;             // credited amount (payout or refund); '0' when lost
  newBalance: string;
}