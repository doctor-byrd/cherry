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