import { Decimal } from 'decimal.js';
import { LmsrCalculator } from '@binyyds/lmsr-calculator';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  CreateMarketData,
  TradeResult,
  LedgerTransaction,
  MarketOutcome,
  MarketPricePoint,
  PredictionMarket,
  PredictionPayout,
  PredictionPosition,
  TransactionType,
  User,
  UserBalance,
  UserRoles,
} from '@project/shared-types';
import { ComboService } from './combo.service';

@Injectable()
export class PredictionMarketService {
  private readonly logger = new Logger(PredictionMarketService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly comboService: ComboService,
  ) {}

  // ---------- Market Creation (admin) ----------

  async createMarket(marketData: CreateMarketData, createdBy: string): Promise<PredictionMarket> {
    this.logger.log(`Creating market "${marketData.title}" by ${createdBy}`);

    const expiresAt =
      marketData.expiresAt instanceof Date ? marketData.expiresAt : new Date(marketData.expiresAt);
    if (Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('Invalid expiresAt');
    }

    const marketRepo = this.dataSource.getRepository(PredictionMarket);
    const market = marketRepo.create({
      title: marketData.title,
      description: marketData.description ?? null,
      category: marketData.category ?? null,
      resolutionSource: marketData.resolutionSource ?? null,
      expiresAt,
      liquidityParameterB: marketData.liquidityParameterB ?? '250',
      currentYesQuantity: '0',
      currentNoQuantity: '0',
      volume: '0',
      feeBasisPoints: marketData.feeBasisPoints ?? 30,
      resolvedOutcome: null,
      resolvedAt: null,
      createdBy,
    });

    const saved = await marketRepo.save(market);
    return saved;
  }

  // ---------- Queries ----------

  async getMarket(marketId: string): Promise<PredictionMarket> {
    const market = await this.dataSource
      .getRepository(PredictionMarket)
      .findOne({ where: { id: marketId } });
    if (!market) throw new NotFoundException(`Market ${marketId} not found`);
    return market;
  }

  async listMarkets(): Promise<PredictionMarket[]> {
    return this.dataSource
      .getRepository(PredictionMarket)
      .find({ order: { createdAt: 'DESC' } });
  }

  async getMarketPrices(marketId: string): Promise<{ yes: string; no: string }> {
    const market = await this.getMarket(marketId);
    const calculator = new LmsrCalculator(new Decimal(market.liquidityParameterB));
    const prices = calculator.calculateFairPrices(this.toInventory(market));
    return { yes: prices.priceYes.toString(), no: prices.priceNo.toString() };
  }

  async getMarketOrderBook(
    marketId: string,
    levels = 5,
    spreadBps = 50,
    amountPerLevel = 100,
  ): Promise<{ bids: unknown[]; asks: unknown[] }> {
    const market = await this.getMarket(marketId);
    const calculator = new LmsrCalculator(new Decimal(market.liquidityParameterB));
    const orderBook = calculator.generateOrderBook(this.toInventory(market), {
      liquidityParameterB: new Decimal(market.liquidityParameterB),
      orderDepthLevels: levels,
      orderSpreadPerLevel: spreadBps,
      orderAmountPerLevel: new Decimal(amountPerLevel),
      maxInventoryExposure: new Decimal(1000000),
    });
    return {
      bids: orderBook.bids.map((b: any) => ({
        price: b.price.toString(),
        quantity: b.quantity.toString(),
        outcome: b.outcome,
      })),
      asks: orderBook.asks.map((a: any) => ({
        price: a.price.toString(),
        quantity: a.quantity.toString(),
        outcome: a.outcome,
      })),
    };
  }

  async getUserPosition(userId: string, marketId: string) {
    const position = await this.dataSource
      .getRepository(PredictionPosition)
      .findOne({ where: { userId, marketId } });
    return position ?? { userId, marketId, yesShares: '0', noShares: '0', claimed: false };
  }

  async getPriceHistory(marketId: string, limit = 100) {
    return this.dataSource
      .getRepository(MarketPricePoint)
      .find({ where: { marketId }, order: { createdAt: 'DESC' }, take: limit });
  }

  // ---------- Buy Shares ----------

  async buyShares(userId: string, marketId: string, outcome: MarketOutcome, quantity: string | number): Promise<TradeResult> {
    const qty = new Decimal(quantity);
    if (qty.lte(0)) throw new BadRequestException('Quantity must be positive');

    const result = await this.dataSource.transaction(async (manager) => {
      const market = await this.lockMarket(manager, marketId);
      const balance = await this.lockBalance(manager, userId);
      const position = await this.lockPosition(manager, userId, marketId);

      const calculator = new LmsrCalculator(new Decimal(market.liquidityParameterB));
      const inventory = this.toInventory(market);
      const cost = calculator.calculatePurchaseCost(inventory, outcome, qty);

      const admin = await this.getPlatformAdmin();
      const fee = admin ? this.calculateFee(cost, market.feeBasisPoints) : new Decimal(0);
      const totalDeduction = cost.plus(fee);

      if (new Decimal(balance.balance).lt(totalDeduction)) {
        throw new BadRequestException('Insufficient balance');
      }

      const yesDelta = outcome === MarketOutcome.YES ? qty : new Decimal(0);
      const noDelta = outcome === MarketOutcome.NO ? qty : new Decimal(0);

      // Post-trade inventory (computed here so price history is recorded atomically)
      const inventoryAfter = {
        yesQuantity: inventory.yesQuantity.plus(yesDelta),
        noQuantity: inventory.noQuantity.plus(noDelta),
      };

      await manager.getRepository(PredictionMarket).update(marketId, {
        currentYesQuantity: inventoryAfter.yesQuantity.toString(),
        currentNoQuantity: inventoryAfter.noQuantity.toString(),
        volume: new Decimal(market.volume).plus(cost).toString(),
      });

      await this.upsertPosition(manager, userId, marketId, yesDelta, noDelta, position);
      const newBalance = await this.applyLedgerEntry(
        manager, userId, totalDeduction.negated().toString(),
        TransactionType.PREDICTION_TRADE, marketId,
      );
      if (admin && fee.gt(0)) {
        await this.applyLedgerEntry(
          manager, admin.id, fee.toString(), TransactionType.FEE, marketId,
        );
      }
      await this.recordPriceHistory(manager, marketId, inventoryAfter, calculator);

      return {
        cost: cost.toString(),
        fee: fee.toString(),
        totalPaid: totalDeduction.toString(),
        newYesShares: inventoryAfter.yesQuantity.minus(inventory.yesQuantity)
          .plus(position?.yesShares ?? '0').toString(),
        newNoShares: new Decimal(position?.noShares ?? '0').plus(noDelta).toString(),
        newBalance,
      };
    });

    this.logger.log(`Buy ok user=${userId} market=${marketId} outcome=${outcome} qty=${qty} cost=${result.cost} fee=${result.fee}`);
    await this.broadcastOrderBook(marketId);
    return result;
  }

  // ---------- Sell Shares ----------

  async sellShares(userId: string, marketId: string, outcome: MarketOutcome, quantity: string | number): Promise<TradeResult> {
    const qty = new Decimal(quantity);
    if (qty.lte(0)) throw new BadRequestException('Quantity must be positive');

    const result = await this.dataSource.transaction(async (manager) => {
      const market = await this.lockMarket(manager, marketId);
      const position = await this.lockPosition(manager, userId, marketId);
      const balance = await this.lockBalance(manager, userId);

      const heldShares = outcome === MarketOutcome.YES
        ? new Decimal(position?.yesShares ?? '0')
        : new Decimal(position?.noShares ?? '0');
      if (heldShares.lt(qty)) throw new BadRequestException('Insufficient shares');

      const calculator = new LmsrCalculator(new Decimal(market.liquidityParameterB));
      const inventory = this.toInventory(market);
      const inventoryAfter = {
        yesQuantity: outcome === MarketOutcome.YES ? inventory.yesQuantity.minus(qty) : inventory.yesQuantity,
        noQuantity: outcome === MarketOutcome.NO ? inventory.noQuantity.minus(qty) : inventory.noQuantity,
      };
      const credit = calculator
        .calculateMarketScore(inventory)
        .minus(calculator.calculateMarketScore(inventoryAfter)); // positive

      const admin = await this.getPlatformAdmin();
      const fee = admin ? this.calculateFee(credit, market.feeBasisPoints) : new Decimal(0);
      const netCredit = credit.minus(fee);

      const yesDelta = outcome === MarketOutcome.YES ? qty.negated() : new Decimal(0);
      const noDelta = outcome === MarketOutcome.NO ? qty.negated() : new Decimal(0);

      await manager.getRepository(PredictionMarket).update(marketId, {
        currentYesQuantity: inventoryAfter.yesQuantity.toString(),
        currentNoQuantity: inventoryAfter.noQuantity.toString(),
        volume: new Decimal(market.volume).plus(credit).toString(),
      });

      await this.upsertPosition(manager, userId, marketId, yesDelta, noDelta, position);
      const newBalance = await this.applyLedgerEntry(
        manager, userId, netCredit.toString(),
        TransactionType.PREDICTION_TRADE, marketId,
      );
      if (admin && fee.gt(0)) {
        await this.applyLedgerEntry(
          manager, admin.id, fee.toString(), TransactionType.FEE, marketId,
        );
      }
      await this.recordPriceHistory(manager, marketId, inventoryAfter, calculator);

      return { credit: credit.toString(), fee: fee.toString(), netCredit: netCredit.toString(), newBalance };
    });

    this.logger.log(`Sell ok user=${userId} market=${marketId} outcome=${outcome} qty=${qty} credit=${result.credit}`);
    await this.broadcastOrderBook(marketId);
    return result;
  }

  // ---------- Resolve Market (admin) ----------

  async resolveMarket(marketId: string, outcome: MarketOutcome): Promise<PredictionMarket> {
    const market = await this.getMarket(marketId);
    if (market.resolvedAt) throw new BadRequestException('Market already resolved');

    await this.dataSource.getRepository(PredictionMarket).update(marketId, {
      resolvedAt: new Date(),
      resolvedOutcome: outcome,
    });
    const resolved = await this.getMarket(marketId);

    // Event-driven combo settlement: transition any OPEN parlay tickets that contain a leg on this market (payouts compound, losses void, refunds on cancelled legs).
    try {
      await this.comboService.settleCombosForMarket(marketId, outcome);
    } catch (err: any) {
      this.logger.error(`Combo settlement failed for market ${marketId}: ${err.message}`);
    }

    this.logger.log(`Market ${marketId} resolved as ${outcome}`);
    return resolved;
  }

  // ---------- Process Payouts for All Winners (admin) ----------

  async processPayouts(marketId: string): Promise<{ totalPayout: string; count: number; payouts: Array<{ userId: string; amount: string }> }> {
    const market = await this.getMarket(marketId);
    if (!market.resolvedAt || !market.resolvedOutcome) {
      throw new BadRequestException('Market not resolved yet');
    }
    const winningOutcome = market.resolvedOutcome;

    return this.dataSource.transaction(async (manager) => {
      // Lock all candidate positions at once to prevent double-claim races
      const positions = await manager.getRepository(PredictionPosition).find({
        where: { marketId, claimed: false },
      });
      const winners = positions.filter((p) =>
        new Decimal(winningOutcome === MarketOutcome.YES ? p.yesShares : p.noShares).gt(0),
      );

      let totalPayout = new Decimal(0);
      const payouts: Array<{ userId: string; amount: string }> = [];
      const payoutRepo = manager.getRepository(PredictionPayout);

      for (const pos of winners) {
        const amount = new Decimal(winningOutcome === MarketOutcome.YES ? pos.yesShares : pos.noShares);
        await this.applyLedgerEntry(manager, pos.userId, amount.toString(), TransactionType.PREDICTION_PAYOUT, marketId);
        await manager.getRepository(PredictionPosition).update(
          { userId: pos.userId, marketId }, { claimed: true },
        );
        await payoutRepo.save(payoutRepo.create({ marketId, userId: pos.userId, amount: amount.toString(), outcome: winningOutcome }));
        totalPayout = totalPayout.plus(amount);
        payouts.push({ userId: pos.userId, amount: amount.toString() });
      }

      this.logger.log(`Payouts processed market=${marketId} count=${payouts.length} total=${totalPayout}`);
      return { totalPayout: totalPayout.toString(), count: payouts.length, payouts };
    });
  }

  // ---------- Individual Claim ----------

  async claimWinnings(userId: string, marketId: string): Promise<{ amount: string }> {
    const market = await this.getMarket(marketId);
    if (!market.resolvedAt || !market.resolvedOutcome) {
      throw new BadRequestException('Market not resolved');
    }
    const winningOutcome = market.resolvedOutcome;

    const amount = await this.dataSource.transaction(async (manager) => {
      const position = await this.lockPosition(manager, userId, marketId);
      if (!position || position.claimed) throw new BadRequestException('No claimable shares');

      const shares = new Decimal(winningOutcome === MarketOutcome.YES ? position.yesShares : position.noShares);
      if (shares.lte(0)) throw new BadRequestException('No winning shares');

      await this.applyLedgerEntry(manager, userId, shares.toString(), TransactionType.PREDICTION_PAYOUT, marketId);
      await manager.getRepository(PredictionPosition).update({ userId, marketId }, { claimed: true });
      const payoutRepo = manager.getRepository(PredictionPayout);
      await payoutRepo.save(payoutRepo.create({ marketId, userId, amount: shares.toString(), outcome: winningOutcome }));
      return shares;
    });

    this.logger.log(`Claim ok user=${userId} market=${marketId} amount=${amount}`);
    return { amount: amount.toString() };
  }

  // ---------- Internals ----------

  private toInventory(market: PredictionMarket) {
    return {
      yesQuantity: new Decimal(market.currentYesQuantity),
      noQuantity: new Decimal(market.currentNoQuantity),
    };
  }

  private calculateFee(amount: Decimal, feeBasisPoints: number): Decimal {
    return amount.mul(feeBasisPoints).div(10000);
  }

  private async getPlatformAdmin(): Promise<User | null> {
    return this.dataSource.getRepository(User).findOne({ where: { role: UserRoles.ADMIN } });
  }

  private async lockMarket(manager: EntityManager, marketId: string): Promise<PredictionMarket> {
    const market = await manager.getRepository(PredictionMarket).findOne({
      where: { id: marketId }, lock: { mode: 'pessimistic_write' },
    });
    if (!market) throw new NotFoundException(`Market ${marketId} not found`);
    if (market.resolvedAt) throw new BadRequestException('Market already resolved');
    return market;
  }

  private async lockBalance(manager: EntityManager, userId: string): Promise<UserBalance> {
    const repo = manager.getRepository(UserBalance);
    let balance = await repo.findOne({ where: { userId }, lock: { mode: 'pessimistic_write' } });
    if (!balance) {
      balance = await repo.save(repo.create({ userId, balance: '0' }));
      balance = await repo.findOne({ where: { userId }, lock: { mode: 'pessimistic_write' } });
    }
    return balance!;
  }

  private async lockPosition(manager: EntityManager, userId: string, marketId: string): Promise<PredictionPosition | null> {
    return manager.getRepository(PredictionPosition).findOne({
      where: { userId, marketId }, lock: { mode: 'pessimistic_write' },
    });
  }

  private async upsertPosition(
    manager: EntityManager, userId: string, marketId: string,
    yesDelta: Decimal, noDelta: Decimal, existing: PredictionPosition | null,
  ): Promise<void> {
    const repo = manager.getRepository(PredictionPosition);
    if (existing) {
      await repo.update(
        { userId, marketId },
        {
          yesShares: new Decimal(existing.yesShares).plus(yesDelta).toString(),
          noShares: new Decimal(existing.noShares).plus(noDelta).toString(),
        },
      );
    } else {
      await repo.save(repo.create({
        userId, marketId,
        yesShares: yesDelta.gt(0) ? yesDelta.toString() : '0',
        noShares: noDelta.gt(0) ? noDelta.toString() : '0',
      }));
    }
  }

  /** Inline replacement for DatabaseUtils.updateBalanceWithTransaction */
  private async applyLedgerEntry(
    manager: EntityManager, userId: string, signedAmount: string,
    type: TransactionType, referenceId: string,
  ): Promise<string> {
    const balanceRepo = manager.getRepository(UserBalance);
    const balance = await this.lockBalance(manager, userId);
    const newBalance = new Decimal(balance.balance).plus(signedAmount);
    if (newBalance.lt(0)) throw new BadRequestException('Insufficient balance');

    await balanceRepo.update({ userId }, { balance: newBalance.toString() });
    const txRepo = manager.getRepository(LedgerTransaction);
    await txRepo.save(txRepo.create({
      userId,
      type,
      amount: signedAmount,
      balanceAfter: newBalance.toString(),
      referenceType: 'market',
      referenceId,
    }));
    return newBalance.toString();
  }

  private async recordPriceHistory(
    manager: EntityManager, marketId: string,
    inventory: { yesQuantity: Decimal; noQuantity: Decimal }, calculator: LmsrCalculator,
  ): Promise<void> {
    const prices = calculator.calculateFairPrices(inventory);
    const repo = manager.getRepository(MarketPricePoint);
    await repo.save(repo.create({
      marketId,
      yesPrice: prices.priceYes.toString(),
      noPrice: prices.priceNo.toString(),
    }));
  }

  private async broadcastOrderBook(marketId: string): Promise<void> {
    try {
      const orderBook = await this.getMarketOrderBook(marketId);
    } catch (err: any) {
      this.logger.error(`Failed to broadcast order book for ${marketId}: ${err.message}`);
    }
  }
}