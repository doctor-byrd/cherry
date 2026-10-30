import EventEmitter from 'events';
import { DatabaseUtils } from '../models/database.js';
import { getEVMService, EVMService } from './evm.service.js';
import { ENV } from '../utils/env.js';
import { db } from '../utils/db.js';
import { eq } from 'drizzle-orm';
import * as schema from '../models/schema.js';
import Decimal from 'decimal.js';

const log = {
  info: (...args) => console.log('[DepositMonitorService]', ...args),
  error: (...args) => console.error('[DepositMonitorService]', ...args),
  debug: (...args) => console.debug('[DepositMonitorService]', ...args),
};

export class DepositMonitorService extends EventEmitter {
  constructor(options = {}) {
    super();
    this.evmService = options.evmService || getEVMService();
    this.platformAddress = options.platformAddress || ENV.PLATFORM_WALLET_ADDRESS;
    this.requiredConfirmations = options.requiredConfirmations || 12;
    this.confirmationCheckIntervalMs = options.confirmationCheckIntervalMs || 30000;

    log.info('Initializing DepositMonitorService', {
      platformAddress: this.platformAddress,
      requiredConfirmations: this.requiredConfirmations,
      checkIntervalMs: this.confirmationCheckIntervalMs,
      evmServiceAvailable: !!this.evmService,
    });

    this.unwatch = null;
    this.confirmationInterval = null;

    this._startEventListener();
    this._startConfirmationChecker();
    this._checkPendingDeposits();
  }

  _startEventListener() {
    log.info('Starting event listener for stablecoin transfers');
    const stablecoin = this.evmService.getContract('stablecoin');
    if (!stablecoin) {
      log.error('Stablecoin contract not registered in EVMService');
      throw new Error('Stablecoin contract not registered in EVMService');
    }

    this.unwatch = this.evmService.publicClient.watchContractEvent({
      address: stablecoin.address,
      abi: stablecoin.abi,
      eventName: 'Transfer',
      args: { to: this.platformAddress },
      onLogs: async (logs) => {
        log.info(`Received ${logs.length} new transfer log(s)`);
        for (const logEntry of logs) {
          await this._handleTransferLog(logEntry);
        }
      },
      onError: (error) => {
        log.error('Event listener error:', error);
        this.emit('error', { type: 'eventListener', error });
      },
    });
    log.info('Event listener started');
  }

  async _handleTransferLog(transferLog) {
    try {
      const { transactionHash, blockNumber, args } = transferLog;
      const { from, to, value } = args;

      const decimals = await this.evmService.getStablecoinDecimals();
      const amountInDollars = new Decimal(value.toString()).div(10 ** decimals).toString();

      log.info('Processing transfer', { txHash: transactionHash, from, to, value: value.toString(), blockNumber });

      // Check if already exists (quick check, but race condition still possible)
      const existing = await DatabaseUtils.getDepositByTxHash(transactionHash);
      if (existing) {
        log.debug('Deposit already recorded, skipping', { txHash: transactionHash });
        return;
      }

      // Get or create user
      let user = await DatabaseUtils.getUserByWallet(from);
      if (!user) {
        log.info('User not found, creating new user', { walletAddress: from });
        user = await DatabaseUtils.createUser(from);
        this.emit('userCreated', { userId: user.id, walletAddress: from });
        log.info('User created', { userId: user.id, walletAddress: from });
      } else {
        log.debug('User found', { userId: user.id, walletAddress: from });
      }

      // Insert deposit – handle duplicate key gracefully
      let deposit;
      try {
        deposit = await DatabaseUtils.createDeposit({
          userId: user.id,
          txHash: transactionHash,
          fromAddress: from,
          amount: amountInDollars,
          blockNumber: Number(blockNumber),
          status: 'pending',
          confirmations: 0,
        });
      } catch (err) {
        // PostgreSQL duplicate key error code = 23505
        if (err.cause?.code === '23505') {
          log.debug('Duplicate deposit (race condition), skipping', { txHash: transactionHash });
          return;
        }
        throw err;
      }

      log.info('Deposit recorded', { depositId: deposit.id, userId: user.id, amount: amountInDollars, txHash: transactionHash });
      this.emit('depositReceived', { depositId: deposit.id, userId: user.id, amount: amountInDollars, txHash: transactionHash });
    } catch (err) {
      log.error('Error handling transfer log:', err);
      this.emit('error', { type: 'handleTransfer', error: err, log: transferLog });
    }
  }

  _startConfirmationChecker() {
    log.info('Starting confirmation checker', { intervalMs: this.confirmationCheckIntervalMs });
    this.confirmationInterval = setInterval(() => {
      this._checkPendingDeposits().catch(err => {
        log.error('Confirmation checker error:', err);
        this.emit('error', { type: 'confirmationChecker', error: err });
      });
    }, this.confirmationCheckIntervalMs);
  }

  async _checkPendingDeposits() {
    const currentBlock = await this.evmService.publicClient.getBlockNumber();
    log.debug('Checking pending deposits', { currentBlock });

    const pendingDeposits = await db.select()
      .from(schema.deposits)
      .where(eq(schema.deposits.status, 'pending'));

    log.debug(`Found ${pendingDeposits.length} pending deposits`);

    for (const deposit of pendingDeposits) {
      const depositBlock = deposit.blockNumber;
      if (!depositBlock) {
        log.debug('Deposit missing block number, skipping', { depositId: deposit.id });
        continue;
      }

      const confirmations = Number(currentBlock) - depositBlock;
      log.debug('Deposit confirmations', { depositId: deposit.id, confirmations, required: this.requiredConfirmations });

      if (confirmations >= this.requiredConfirmations) {
        log.info('Deposit reached required confirmations, confirming', { depositId: deposit.id, confirmations });
        await this._confirmDeposit(deposit);
      } else {
        await db.update(schema.deposits)
          .set({ confirmations })
          .where(eq(schema.deposits.id, deposit.id));
        log.debug('Updated deposit confirmations', { depositId: deposit.id, confirmations });
      }
    }
  }

  async _confirmDeposit(deposit) {
    log.info('Confirming deposit', { depositId: deposit.id, userId: deposit.userId, amount: deposit.amount, txHash: deposit.txHash });
    await DatabaseUtils.withTransaction(async (tx) => {
      await tx.update(schema.deposits)
        .set({ status: 'confirmed', updatedAt: new Date() })
        .where(eq(schema.deposits.id, deposit.id));

      await DatabaseUtils.updateBalanceWithTransaction(tx, deposit.userId, deposit.amount, 'deposit', deposit.id);
    });

    log.info('Deposit confirmed and user credited', { depositId: deposit.id, userId: deposit.userId, amount: deposit.amount });
    this.emit('depositConfirmed', {
      depositId: deposit.id,
      userId: deposit.userId,
      amount: deposit.amount,
      txHash: deposit.txHash,
    });
  }

  shutdown() {
    log.info('Shutting down DepositMonitorService');
    if (this.unwatch) {
      this.unwatch();
      this.unwatch = null;
    }
    if (this.confirmationInterval) {
      clearInterval(this.confirmationInterval);
      this.confirmationInterval = null;
    }
  }
}

let depositMonitor = null;

export async function getDepositMonitorService() {
  if (!depositMonitor) {
    const evmService = await getEVMService();
    depositMonitor = new DepositMonitorService({
      evmService,
      platformAddress: ENV.PLATFORM_WALLET_ADDRESS,
      requiredConfirmations: 1,
    });
  }
  return depositMonitor;
}