import { UserRoles, AssetCategory, AssetVisibility, TransactionType, DepositStatus, WithdrawalStatus, MarketOutcome, GameSessionStatus, ComboStatus, ComboLegStatus } from "./shared-types";
import { Column, CreateDateColumn, DeleteDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn, ManyToOne, PrimaryColumn, OneToOne, OneToMany, JoinColumn, Index } from "typeorm";
// ============================================================================
// BASE ENTITIES
// ============================================================================

/**
 * Standard Base Entity with Soft Delete capabilities.
 * Use for: Users, Tenants, Agent Profiles, Phone Numbers, etc.
 */
export abstract class BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', nullable: true })
  deletedAt: Date | null;
}

/**
 * Immutable Base Entity without Soft Delete.
 * Use for: Call Sessions, Messages, Transcripts, Billing Logs.
 * Telecom compliance and billing require these records to remain permanently queryable.
 */
export abstract class ImmutableBaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity({ name: 'users' })
export class User extends BaseEntity {

    @Column({ name: 'email', type: 'varchar', length: 100, unique: true, nullable: false })
    email: string;

    @Column({ name: 'password_hash', type: 'varchar', length: 250, nullable: false })
    passwordHash: string;

    @Column({
        name: 'role',
        type: 'enum',
        enum: UserRoles,
        default: UserRoles.USER,
    })
    role: UserRoles;

    @Column({ name: 'reset_token', type: 'varchar', length: 255, nullable: true })
    resetToken: string | null;

    @Column({ name: 'reset_token_expires_at', type: 'timestamp', nullable: true })
    resetTokenExpiresAt: Date | null;

}

@Entity({ name: 'asset_metadata' })
export class AssetMetadata extends BaseEntity {

  @Column({
    type: 'varchar',
    length: 50,
  })
  category!: AssetCategory | string;

  @Column({ name: 'asset_key', unique: true })
  assetKey!: string;

  @Column()
  filename!: string;

  @Column({ name: 'mime_type' })
  mimeType!: string;

  @Column({ name: 'file_size', type: 'bigint' })
  fileSize!: number;

  @Column({
    type: 'varchar',
    length: 20,
    default: AssetVisibility.PUBLIC,
  })
  visibility!: AssetVisibility | string;

  @Column({ name: 'owner_id', nullable: true })
  ownerId?: string;

  @Column({ type: 'jsonb', nullable: true })
  tags?: Record<string, unknown>;
}


// GLOBAL OPERATIONS CONSTANTS
@Entity('system_config')
export class SystemConfig {
  @Column({ type: 'varchar', length: 100, primary: true })
  key!: string;

  @Column({ type: 'text', nullable: true })
  valueText?: string;

  @Column({
    type: 'numeric',
    precision: 28,
    scale: 6,
    nullable: true,
    transformer: { to: (v: string) => v, from: (v: string) => v }
  })
  valueNumeric?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'uuid', nullable: true })
  updatedBy?: string;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt!: Date;
}

// ─── BLOCKCHAIN ────────────────────────────────────────────────────────────────

@Entity({ name: 'wallet_links' })
export class WalletLink extends BaseEntity {
  @Column({ name: 'user_id' }) userId: string;                    // FK -> users.id
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) user: User;
  @Column({ name: 'address', type: 'varchar', length: 42, unique: true })
  address: string;                                                 // checksummed lowercase
  @Column({ name: 'is_primary', default: true }) isPrimary: boolean;
  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true }) verifiedAt: Date | null;
}

@Entity({ name: 'user_balances' })
export class UserBalance {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' }) userId: string;   // PK = FK, one row per user
  @OneToOne(() => User, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'user_id' }) user: User;
  @Column({ type: 'numeric', precision: 40, scale: 18, default: '0' }) balance: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}

@Entity({ name: 'transactions' })
export class LedgerTransaction extends ImmutableBaseEntity {
  @Column({ name: 'user_id' }) userId: string;
  @Index('idx_transactions_user_created', ['userId', 'createdAt'])
  @Column({ type: 'enum', enum: TransactionType }) type: TransactionType;
  @Column({ type: 'numeric', precision: 40, scale: 18 }) amount: string;        // signed
  @Column({ name: 'balance_after', type: 'numeric', precision: 40, scale: 18 }) balanceAfter: string;
  @Column({ name: 'reference_type', type: 'varchar', length: 32, nullable: true }) referenceType: string | null;
  @Column({ name: 'reference_id', type: 'varchar', length: 64, nullable: true }) referenceId: string | null;
}

@Entity({ name: 'deposits' })
export class Deposit extends ImmutableBaseEntity {
  @Column({ name: 'user_id' }) userId: string;
  @Column({ name: 'tx_hash', type: 'varchar', length: 66, unique: true }) txHash: string;   // idempotency key
  @Column({ name: 'from_address', type: 'varchar', length: 42 }) fromAddress: string;
  @Column({ type: 'numeric', precision: 40, scale: 18 }) amount: string;
  @Column({ name: 'block_number', type: 'bigint', nullable: true }) blockNumber: string;
  @Column({ type: 'enum', enum: DepositStatus, default: DepositStatus.PENDING }) status: DepositStatus;
  @Column({ type: 'int', default: 0 }) confirmations: number;
  @Index() @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true }) confirmedAt: Date | null;
}

@Entity({ name: 'withdrawals' })
export class Withdrawal extends ImmutableBaseEntity {
  @Column({ name: 'user_id' }) userId: string;
  @Column({ name: 'to_address', type: 'varchar', length: 42 }) toAddress: string;
  @Column({ type: 'numeric', precision: 40, scale: 18 }) amount: string;
  @Column({ name: 'tx_hash', type: 'varchar', length: 66, nullable: true }) txHash: string | null;
  @Column({ type: 'enum', enum: WithdrawalStatus, default: WithdrawalStatus.PENDING }) status: WithdrawalStatus;
  @Column({ type: 'int', default: 0 }) confirmations: number;
  @Column({ type: 'text', nullable: true }) failureReason: string | null;   // NEW: legacy lost error detail
}

// ─── PREDICTION MARKET ────────────────────────────────────────────────────────────────

@Entity({ name: 'markets' })
export class PredictionMarket extends BaseEntity {
  @Column({ type: 'text' }) title: string;
  @Column({ type: 'text', nullable: true }) description: string;
  @Column({ type: 'varchar', length: 100, nullable: true }) category: string;
  @Column({ type: 'numeric', precision: 40, scale: 18, default: '0' }) volume: string;
  @Column({ name: 'fee_basis_points', type: 'int', default: 30 }) feeBasisPoints: number;
  @Column({ name: 'resolution_source', type: 'text', nullable: true }) resolutionSource: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true }) resolvedAt: Date | null;
  @Column({ name: 'resolved_outcome', type: 'enum', enum: MarketOutcome, nullable: true }) resolvedOutcome: MarketOutcome | null;
  @Column({ name: 'liquidity_parameter_b', type: 'numeric', precision: 40, scale: 18, default: '250' }) liquidityParameterB: string;
  @Column({ name: 'current_yes_quantity', type: 'numeric', precision: 40, scale: 18, default: '0' }) currentYesQuantity: string;
  @Column({ name: 'current_no_quantity', type: 'numeric', precision: 40, scale: 18, default: '0' }) currentNoQuantity: string;
  @Column({ name: 'created_by' }) createdBy: string;                       // FK -> users.id
  @Column({ type: 'jsonb', nullable: true }) metadata: Record<string, unknown>;
}

@Entity({ name: 'prediction_positions' })
@Index('idx_positions_market', ['marketId'])
export class PredictionPosition {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' }) userId: string;
  @PrimaryColumn({ name: 'market_id', type: 'uuid' }) marketId: string;
  @Column({ name: 'yes_shares', type: 'numeric', precision: 40, scale: 18, default: '0' }) yesShares: string;
  @Column({ name: 'no_shares',   type: 'numeric', precision: 40, scale: 18, default: '0' }) noShares: string;
  @Column({ type: 'boolean', default: false }) claimed: boolean;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}

@Entity({ name: 'market_price_history' })
export class MarketPricePoint extends ImmutableBaseEntity {   // timestamp === createdAt
  @Index('idx_price_market_time') @Column({ name: 'market_id' }) marketId: string;
  @Column({ name: 'yes_price', type: 'numeric', precision: 40, scale: 18 }) yesPrice: string;
  @Column({ name: 'no_price',  type: 'numeric', precision: 40, scale: 18 }) noPrice: string;
}

@Entity({ name: 'market_comments' })
export class MarketComment extends BaseEntity {
  @Index() @Column({ name: 'market_id' }) marketId: string;
  @Index() @Column({ name: 'user_id' }) userId: string;
  @Column({ type: 'text' }) content: string;
  @Column({ name: 'parent_id', type: 'uuid', nullable: true }) parentId: string | null;  // self-ref replies
}

@Entity({ name: 'prediction_payouts' })   // append-only audit of claims
export class PredictionPayout extends ImmutableBaseEntity {
  @Column({ name: 'market_id' }) marketId: string;
  @Column({ name: 'user_id' }) userId: string;
  @Column({ type: 'numeric', precision: 40, scale: 18 }) amount: string;
  @Column({ type: 'enum', enum: MarketOutcome }) outcome: MarketOutcome;
}

// ─── PREDICTION COMBOS (PARLAYS) ─────────────────────────────────────────────

/** Maximum number of legs allowed on a single combo ticket. */
export const MAX_COMBO_LEGS = 6;

@Entity({ name: 'combos' })
@Index('idx_combos_user_status', ['userId', 'status'])
export class Combo extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' }) userId: string;              // FK -> users.id
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'user_id' }) user: User;

  @Column({ type: 'varchar', length: 20, enum: ComboStatus, default: ComboStatus.OPEN })
  status: ComboStatus | string;

  /** Up-front cost paid by the bettor (decimal string). */
  @Column({ type: 'numeric', precision: 40, scale: 18 }) stake: string;

  /** Product of the selected-outcome LMSR prices at ticket creation (0..1). */
  @Column({ name: 'entry_price', type: 'numeric', precision: 40, scale: 18 }) entryPrice: string;

  /** Gross payout if every leg wins: stake / entryPrice (before fee). */
  @Column({ name: 'potential_payout', type: 'numeric', precision: 40, scale: 18 }) potentialPayout: string;

  /** Platform fee basis points captured from the deepest-fee leg at creation. */
  @Column({ name: 'fee_basis_points', type: 'int', default: 30 }) feeBasisPoints: number;

  /** Fee charged against the gross payout at settlement time. */
  @Column({ name: 'settlement_fee', type: 'numeric', precision: 40, scale: 18, default: '0' }) settlementFee: string;

  /** Actual amount credited at settlement (payout, refund, or '0'). */
  @Column({ type: 'numeric', precision: 40, scale: 18, default: '0' }) payout: string;

  /** True once the payout/refund has been ledgered to the user balance. */
  @Column({ type: 'boolean', default: false }) claimed: boolean;

  /** Live cash-out value recorded when the ticket is sold back; '0' if never sold. */
  @Column({ name: 'cash_out_value', type: 'numeric', precision: 40, scale: 18, default: '0' }) cashOutValue: string;

  @Column({ name: 'settled_at', type: 'timestamptz', nullable: true }) settledAt: Date | null;

  @OneToMany(() => ComboLeg, (leg) => leg.combo, { cascade: true })
  legs: ComboLeg[];
}

@Entity({ name: 'combo_legs' })
@Index('idx_combo_legs_combo', ['comboId'])
@Index('idx_combo_legs_market', ['marketId'])
export class ComboLeg extends ImmutableBaseEntity {
  @Column({ name: 'combo_id', type: 'uuid' }) comboId: string;            // FK -> combos.id
  @ManyToOne(() => Combo, (c) => c.legs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'combo_id' }) combo: Combo;

  @Column({ name: 'market_id', type: 'uuid' }) marketId: string;          // FK -> markets.id
  @ManyToOne(() => PredictionMarket, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'market_id' }) market: PredictionMarket;

  @Column({ type: 'enum', enum: MarketOutcome }) outcome: MarketOutcome;  // selection

  /** Price of the selected outcome captured at ticket creation. */
  @Column({ name: 'selection_price', type: 'numeric', precision: 40, scale: 18 }) selectionPrice: string;

  @Column({ type: 'varchar', length: 20, enum: ComboLegStatus, default: ComboLegStatus.OPEN })
  status: ComboLegStatus | string;
}

@Entity({ name: 'combo_positions' })   // one row per user's open/settled ticket holding
@Index('idx_combo_positions_user', ['userId'])
export class ComboPosition {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' }) userId: string;
  @PrimaryColumn({ name: 'combo_id', type: 'uuid' }) comboId: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'user_id' }) user: User;
  @ManyToOne(() => Combo, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'combo_id' }) combo: Combo;
  @Column({ type: 'boolean', default: false }) claimed: boolean;          // mirrors Combo.claimed for batch queries
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}

@Entity({ name: 'evm_events' })           // chain cursor / crash recovery
export class EvmEventLog extends ImmutableBaseEntity {
  @Column({ name: 'log_index', type: 'varchar', length: 66, unique: true }) id_ : string; // blockHash+txHash+logIndex
  @Column({ name: 'tx_hash', type: 'varchar', length: 66 }) txHash: string;
  @Column({ name: 'contract_address', type: 'varchar', length: 42 }) contractAddress: string;
  @Column({ name: 'event_name' }) eventName: string;
  @Column({ type: 'jsonb' }) args: Record<string, unknown>;
  @Column({ name: 'block_number', type: 'bigint' }) blockNumber: string;
  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true }) processedAt: Date | null;
}

// ─── POKER ────────────────────────────────────────────────────────────────

@Entity({ name: 'game_sessions' })
export class GameSession extends BaseEntity {
  @Column({ name: 'table_type', type: 'int' })                    tableType: number;      // table/config index
  @Column({ name: 'buy_in', type: 'int' })                        buyIn: number;          // chips, plain number
  @Column({ name: 'blind_index', type: 'int' })                   blindIndex: number;     // matches observer blindIndex
  @Column({ name: 'dealer_position', type: 'int', nullable: true }) dealerPosition: number | null;
  @Column({ type: 'int', default: 0 })                            round: number;          // matches observer round
  @Column({ name: 'game_state', type: 'jsonb', nullable: true })  gameState: Record<string, unknown> | null; // observer.getState() snapshot
  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' }) startedAt: Date;
  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })           endedAt: Date | null;
  @Column({ type: 'varchar', length: 20, default: GameSessionStatus.ACTIVE })         status: GameSessionStatus;
}

@Entity({ name: 'game_players' })
export class GamePlayer extends ImmutableBaseEntity {
  @Index() @Column({ name: 'session_id' }) sessionId: string;                 // FK -> game_sessions.id
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId: string | null;  // null when isBot
  @Column({ type: 'int' }) seat: number;                                      // gop-engine chair index
  @Column({ name: 'is_bot', default: false }) isBot: boolean;
  @Column({ name: 'bot_type', type: 'int', nullable: true }) botType: number | null;
  @Column({ name: 'bot_level', type: 'int', nullable: true }) botLevel: number | null;
  @Column({ name: 'initial_chips', type: 'int' }) initialChips: number;       // new Player(seat, chips)
  @Column({ name: 'final_chips', type: 'int', nullable: true }) finalChips: number | null;
  @Column({ name: 'player_data', type: 'jsonb', nullable: true }) playerData: Record<string, unknown> | null;
}

@Entity({ name: 'hand_history' })
export class HandHistory extends ImmutableBaseEntity {
  @Index('idx_hand_history_session') @Column({ name: 'session_id' }) sessionId: string;
  @Column({ name: 'hand_number', type: 'int' }) handNumber: number;
  @Column({ name: 'community_cards', type: 'jsonb', nullable: true }) communityCards: unknown[] | null;
  @Column({ type: 'jsonb', nullable: true }) players: unknown[] | null;
  @Column({ name: 'winner_seats', type: 'jsonb', nullable: true }) winnerSeats: number[] | null;
  @Column({ type: 'jsonb', nullable: true }) winAmounts: number[] | null;     // parallel to winnerSeats
}

@Entity({ name: 'player_stats' })
export class PlayerStats {
  @PrimaryColumn('uuid') @OneToOne(() => User) @JoinColumn({ name: 'user_id' }) userId: string;
  @Column({ name: 'total_hands_played', type: 'int', default: 0 })        totalHandsPlayed: number;
  @Column({ name: 'total_hands_won', type: 'int', default: 0 })           totalHandsWon: number;
  @Column({ name: 'total_tournaments_played', type: 'int', default: 0 })  totalTournamentsPlayed: number;
  @Column({ name: 'total_tournaments_won', type: 'int', default: 0 })     totalTournamentsWon: number;
  @Column({ name: 'total_cash_games_played', type: 'int', default: 0 })   totalCashGamesPlayed: number;
  @Column({ name: 'total_profit', type: 'int', default: 0 })              totalProfit: number;   // chips delta
  @Column({ name: 'highest_chips', type: 'int', default: 0 })             highestChips: number;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}

// ─── SLOTS ────────────────────────────────────────────────────────────────

@Entity({ name: 'slot_jackpot' })
export class SlotJackpot {
  @PrimaryColumn('int') id: number;                                           // singleton, id = 1
  @Column({ type: 'numeric', precision: 20, scale: 2, default: '0' }) amount: string;  // real money -> decimal string
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}

@Entity({ name: 'slot_spins' })
export class SlotSpin extends ImmutableBaseEntity {
  @Index('slot_spins_user_idx') @Column({ name: 'user_id' }) userId: string;
  @Column({ name: 'bet_amount', type: 'numeric', precision: 12, scale: 2 }) betAmount: string;  // wallet money
  @Column({ name: 'bet_id', type: 'int' }) betId: number;                     // index into slot bet table (UI enum)
  @Column({ name: 'free_spin', default: false }) freeSpin: boolean;
  @Column({ type: 'jsonb' }) symbols: unknown[];
  @Column({ name: 'winning_lines', type: 'jsonb', nullable: true }) winningLines: unknown[] | null;
  @Column({ name: 'total_win', type: 'numeric', precision: 12, scale: 2, default: '0' }) totalWin: string;
  @Column({ name: 'jackpot_won', default: false }) jackpotWon: boolean;
  @Column({ name: 'free_spins_awarded', type: 'int', default: 0 }) freeSpinsAwarded: number;
  @Column({ name: 'balance_before', type: 'numeric', precision: 12, scale: 2 }) balanceBefore: string;
  @Column({ name: 'balance_after',  type: 'numeric', precision: 12, scale: 2 }) balanceAfter: string;
  @Column({ name: 'jackpot_before', type: 'numeric', precision: 20, scale: 2 }) jackpotBefore: string;
  @Column({ name: 'jackpot_after',  type: 'numeric', precision: 20, scale: 2 }) jackpotAfter: string;
}