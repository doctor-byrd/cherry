import EventEmitter from 'events';
import { DatabaseUtils } from '../models/database.js';
import { getEVMService, EVMService } from './evm.service.js';
import { ENV } from '../utils/env.js';
import { db } from '../utils/db.js';
import { eq, and } from 'drizzle-orm';
import * as schema from '../models/schema.js';


const log = {
  info: (...args) => console.log('[WithdrawalProcessorService]', ...args),
  error: (...args) => console.error('[WithdrawalProcessorService]', ...args),
  debug: (...args) => console.debug('[WithdrawalProcessorService]', ...args),
  warn: (...args) => console.warn('[WithdrawalProcessorService]', ...args),
};

/**
 * WithdrawalProcessorService - Handles user withdrawal requests:
 * - Picks up pending withdrawals
 * - Sends stablecoin transfer transaction
 * - Updates status based on confirmation
 */
export class WithdrawalProcessorService extends EventEmitter {
  /**
   * @param {Object} options
   * @param {EVMService} options.evmService - EVMService instance
   * @param {string} options.platformAddress - Platform's wallet address (source of funds)
   * @param {number} options.processingIntervalMs - How often to check for pending withdrawals (default 10s)
   * @param {number} options.confirmationCheckIntervalMs - How often to check confirmations of sent withdrawals (default 30s)
   * @param {number} options.requiredConfirmations - Confirmations needed to mark completed (default 12)
   */
  constructor(options = {}) {
    super();
    this.evmService = options.evmService;
    this.platformAddress = options.platformAddress || ENV.PLATFORM_WALLET_ADDRESS;
    this.processingIntervalMs = options.processingIntervalMs || 10000; // 10 seconds
    this.confirmationCheckIntervalMs = options.confirmationCheckIntervalMs || 30000; // 30 seconds
    this.requiredConfirmations = options.requiredConfirmations || 12;

    this.processingInterval = null;
    this.confirmationInterval = null;

    log.info('Initialized WithdrawalProcessorService', {
      platformAddress: this.platformAddress,
      processingIntervalMs: this.processingIntervalMs,
      confirmationCheckIntervalMs: this.confirmationCheckIntervalMs,
      requiredConfirmations: this.requiredConfirmations,
      evmServiceAvailable: !!this.evmService,
    });

    // Start loops
    this._startProcessingLoop();
    this._startConfirmationLoop();

    // Also check for any stuck withdrawals on startup
    this._checkPendingConfirmations();
  }

  /**
   * Main loop: pick up pending withdrawals and process them.
   */
  _startProcessingLoop() {
    log.debug('Starting processing loop', { interval: this.processingIntervalMs });
    this.processingInterval = setInterval(() => {
      this._processPendingWithdrawals().catch(err => {
        log.error('Processing loop error', { error: err.message });
        this.emit('error', { type: 'processingLoop', error: err });
      });
    }, this.processingIntervalMs);
  }

  async _processPendingWithdrawals() {
    log.debug('Checking for pending withdrawals');
    // Find withdrawals with status 'pending'
    const pending = await db.select()
      .from(schema.withdrawals)
      .where(eq(schema.withdrawals.status, 'pending'));

    if (pending.length > 0) {
      log.info(`Found ${pending.length} pending withdrawals to process`);
    } else {
      log.debug('No pending withdrawals found');
    }

    for (const withdrawal of pending) {
      await this._processSingleWithdrawal(withdrawal);
    }
  }

  /**
   * Process a single withdrawal: update status to 'processing', send tx, record txHash.
   */
  async _processSingleWithdrawal(withdrawal) {
    log.info('Processing single withdrawal', { withdrawalId: withdrawal.id, userId: withdrawal.userId, amount: withdrawal.amount, toAddress: withdrawal.toAddress });

    // Use a transaction to atomically update status and ensure we don't double-process
    await DatabaseUtils.withTransaction(async (tx) => {
      // Lock the withdrawal row
      const [locked] = await tx.select()
        .from(schema.withdrawals)
        .where(eq(schema.withdrawals.id, withdrawal.id))
        .for('update');

      if (!locked || locked.status !== 'pending') {
        log.warn('Withdrawal already processed or status changed', { withdrawalId: withdrawal.id, status: locked?.status });
        return;
      }

      // Update status to 'processing' (no txHash yet)
      await tx.update(schema.withdrawals)
        .set({ status: 'processing', updatedAt: new Date() })
        .where(eq(schema.withdrawals.id, withdrawal.id));
      log.debug('Withdrawal status updated to processing', { withdrawalId: withdrawal.id });
    });

    // Now, outside the transaction (so we don't hold the lock during RPC), send the transaction.
    try {
      const stablecoin = this.evmService.getContract('stablecoin');
      const { toAddress, amount, id } = withdrawal;

      log.debug('Sending withdrawal transaction', { withdrawalId: id, toAddress, amount });

      // Build and send transfer transaction (from platform to user)
      const txHash = await this.evmService.writeContract(
        'stablecoin',
        'transfer',
        [toAddress, amount], // amount is in wei (stablecoin units)
        { account: this.evmService.account } // platform account
      );

      log.info('Withdrawal transaction sent', { withdrawalId: id, txHash });

      // After successful broadcast, update the withdrawal with txHash and keep status 'processing'
      await db.update(schema.withdrawals)
        .set({
          txHash,
          updatedAt: new Date(),
        })
        .where(eq(schema.withdrawals.id, id));

      log.debug('Withdrawal record updated with txHash', { withdrawalId: id, txHash });

      this.emit('withdrawalSent', { withdrawalId: id, txHash, toAddress, amount });
    } catch (error) {
      log.error('Withdrawal transaction failed', { withdrawalId: withdrawal.id, error: error.message });
      // Transaction failed to broadcast – mark as failed
      await db.update(schema.withdrawals)
        .set({
          status: 'failed',
          updatedAt: new Date(),
        })
        .where(eq(schema.withdrawals.id, withdrawal.id));

      log.warn('Withdrawal marked as failed', { withdrawalId: withdrawal.id });

      this.emit('withdrawalFailed', { withdrawalId: withdrawal.id, error: error.message });
    }
  }

  /**
   * Loop to check confirmations of 'processing' withdrawals.
   */
  _startConfirmationLoop() {
    log.debug('Starting confirmation loop', { interval: this.confirmationCheckIntervalMs });
    this.confirmationInterval = setInterval(() => {
      this._checkPendingConfirmations().catch(err => {
        log.error('Confirmation loop error', { error: err.message });
        this.emit('error', { type: 'confirmationLoop', error: err });
      });
    }, this.confirmationCheckIntervalMs);
  }

  async _checkPendingConfirmations() {
    log.debug('Checking confirmations for processing withdrawals');
    // Find withdrawals with status 'processing' that have a txHash
    const processing = await db.select()
      .from(schema.withdrawals)
      .where(and(
        eq(schema.withdrawals.status, 'processing'),
        // txHash is not null (implicitly)
      ));

    if (processing.length === 0) {
      log.debug('No processing withdrawals found');
      return;
    }

    log.info(`Checking confirmations for ${processing.length} withdrawals`);

    const currentBlock = await this.evmService.publicClient.getBlockNumber();
    log.debug('Current block number', { block: currentBlock });

    for (const w of processing) {
      if (!w.txHash) {
        log.warn('Processing withdrawal missing txHash, skipping', { withdrawalId: w.id });
        continue;
      }

      try {
        const receipt = await this.evmService.publicClient.getTransactionReceipt({ hash: w.txHash });
        if (!receipt) {
          log.debug('Transaction not yet mined', { withdrawalId: w.id, txHash: w.txHash });
          continue;
        }

        const confirmations = Number(currentBlock) - receipt.blockNumber;
        log.debug('Transaction receipt', { withdrawalId: w.id, blockNumber: receipt.blockNumber, confirmations });

        if (confirmations >= this.requiredConfirmations) {
          log.info('Withdrawal confirmed', { withdrawalId: w.id, txHash: w.txHash, confirmations });
          // Sufficient confirmations – mark as completed
          await db.update(schema.withdrawals)
            .set({
              status: 'completed',
              updatedAt: new Date(),
            })
            .where(eq(schema.withdrawals.id, w.id));

          this.emit('withdrawalCompleted', { withdrawalId: w.id, txHash: w.txHash });
        } else {
          log.debug('Not enough confirmations yet', { withdrawalId: w.id, confirmations, required: this.requiredConfirmations });
          // Optionally update confirmations count if we had a column
        }
      } catch (err) {
        log.error('Error fetching transaction receipt', { withdrawalId: w.id, txHash: w.txHash, error: err.message });
        // Receipt fetch might fail if tx not found – ignore and retry later
      }
    }
  }

  /**
   * Graceful shutdown.
   */
  shutdown() {
    log.info('Shutting down WithdrawalProcessorService');
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }
    if (this.confirmationInterval) {
      clearInterval(this.confirmationInterval);
      this.confirmationInterval = null;
    }
  }
}

// Singleton Instance
let withdrawalProcessor = null;

export async function getWithdrawalProcessorService(options = {}) {
  if (!withdrawalProcessor) {
    const evmService = await getEVMService();
    withdrawalProcessor = new WithdrawalProcessorService({
      evmService,
      platformAddress: options.platformAddress || ENV.PLATFORM_WALLET_ADDRESS,
      processingIntervalMs: options.processingIntervalMs || 10000,
      confirmationCheckIntervalMs: options.confirmationCheckIntervalMs || 30000,
      requiredConfirmations: options.requiredConfirmations || 1,
    });
  }
  return withdrawalProcessor;
}