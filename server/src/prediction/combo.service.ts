import { Decimal } from 'decimal.js';
import { LmsrCalculator } from '@binyyds/lmsr-calculator';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import {
  Combo,
  ComboLeg,
  ComboLegSpec,
  ComboLegStatus,
  ComboPosition,
  ComboPurchaseResult,
  ComboQuote,
  ComboSellResult,
  ComboSettlementResult,
  ComboStatus,
  CreateComboData,
  LedgerTransaction,
  MarketOutcome,
  MAX_COMBO_LEGS,
  PredictionMarket,
  TransactionType,
  UserBalance,
} from '@project/shared-types';
import { NotificationGateway } from '../core/notification.gateway';

/** Minimum accepted price for a leg selection when pricing a combo (avoids divide-by-zero / free lotteries). */
const MIN_LEG_PRICE = new Decimal('0.001');

/**
 * ComboService — Parlay ("combo") betting across distinct binary prediction markets.
 *
 * Model:
 *  - A Combo ticket contains 2..MAX_COMBO_LEGS legs, each on a DISTINCT open market.
 *  - At purchase the selected-outcome LMSR price of every leg is captured; the ticket's
 *    entry price is the product of those prices. The bettor pays `stake` up-front and
 *    wins `stake / entryPrice` if EVERY leg resolves in favor of its selection.
 *  - If any leg resolves against its selection the ticket LOSES immediately (stake forfeited).
 *  - If a leg's market is cancelled/voided before resolution the whole ticket VOIDs and the
 *    stake is refunded.
 *  - Open tickets can be sold back (cash out) at the current compounded price minus fee.
 *  - Settlement is event-driven: resolveMarket() in PredictionMarketService triggers
 *    settleCombosForMarket(), which walks all OPEN combos containing that market's leg(s),
 *    updates leg/ticket status, and credits payouts/refunds to the ledger exactly once.
 */
@Injectable()
export class ComboService {
  private readonly logger = new Logger(ComboService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly notificationGateway: NotificationGateway,
  ) {}

  // ---------- Purchase ----------

  async purchaseCombo(userId: string, data: CreateComboData): Promise<ComboPurchaseResult> {
    const stake = new Decimal(data.stake);
    if (stake.lte(0)) throw new BadRequestException('Stake must be positive');

    if (!data.legs || data.legs.length < 2) {
      throw new BadRequestException('A combo requires at least 2 legs');
    }
    if (data.legs.length > MAX_COMBO_LEGS) {
      throw new BadRequestException(`A combo supports at most ${MAX_COMBO_LEGS} legs`);
    }
    const marketIds = data.legs.map((l) => l.marketId);
    if (new Set(marketIds).size !== marketIds.length) {
      throw new BadRequestException('Combo legs must reference distinct markets');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      // Lock all referenced markets deterministically to avoid deadlocks between concurrent purchases.
      const sortedIds = [...marketIds].sort();
      const markets = await manager
        .getRepository(PredictionMarket)
        .createQueryBuilder('m')
        .setLock('pessimistic_write')
        .where({ id: In(sortedIds) })
        .orderBy('m.id', 'ASC')
        .getMany();

      if (markets.length !== marketIds.length) {
        throw new NotFoundException('One or more combo markets not found');
      }

      // Capture entry prices & determine the deepest fee across legs.
      let entryPrice = new Decimal(1);
      let feeBasisPoints = 0;
      const legSpecs: Array<ComboLegSpec & { selectionPrice: Decimal }> = [];

      for (const spec of data.legs) {
        const market = markets.find((m) => m.id === spec.marketId)!;
        if (market.resolvedAt) {
          throw new BadRequestException(`Market ${market.id} is already resolved`);
        }
        const price = this.selectedOutcomePrice(market, spec.outcome);
        if (price.lt(MIN_LEG_PRICE)) {
          throw new BadRequestException(
            `Selection price on market ${market.id} is too low for combo inclusion`,
          );
        }
        entryPrice = entryPrice.mul(price);
        feeBasisPoints = Math.max(feeBasisPoints, market.feeBasisPoints);
        legSpecs.push({ ...spec, selectionPrice: price });
      }

      const potentialPayout = stake.div(entryPrice);
      const fee = potentialPayout.mul(feeBasisPoints).div(10000);

      // Debit the stake up-front (throws if insufficient balance).
      const newBalance = await this.applyLedgerEntry(
        manager, userId, stake.negated().toString(),
        TransactionType.COMBO_TRADE, 'combo-purchase',
      );

      // Persist ticket + legs + position row.
      const comboRepo = manager.getRepository(Combo);
      const combo = await comboRepo.save(comboRepo.create({
        userId,
        status: ComboStatus.OPEN,
        stake: stake.toString(),
        entryPrice: entryPrice.toString(),
        potentialPayout: potentialPayout.toString(),
        feeBasisPoints,
        settlementFee: '0',
        payout: '0',
        claimed: false,
        cashOutValue: '0',
        settledAt: null,
      }));

      const legRepo = manager.getRepository(ComboLeg);
      await legRepo.save(legSpecs.map((l) =>
        legRepo.create({
          comboId: combo.id,
          marketId: l.marketId,
          outcome: l.outcome,
          selectionPrice: l.selectionPrice.toString(),
          status: ComboLegStatus.OPEN,
        }),
      ));

      const posRepo = manager.getRepository(ComboPosition);
      await posRepo.save(posRepo.create({ userId, comboId: combo.id, claimed: false }));

      return {
        comboId: combo.id,
        cost: stake.toString(),
        fee: fee.toString(),
        entryPrice: entryPrice.toString(),
        potentialPayout: potentialPayout.toString(),
        newBalance,
        combo,
      };
    });

    this.logger.log(
      `Combo purchased user=${userId} id=${result.comboId} legs=${data.legs.length} ` +
      `stake=${stake} entryPrice=${result.entryPrice} potential=${result.potentialPayout}`,
    );
    this.emitComboEvent(userId, 'combo.created', {
      comboId: result.comboId,
      stake: result.cost,
      entryPrice: result.entryPrice,
      potentialPayout: result.potentialPayout,
    });
    return {
      comboId: result.comboId,
      cost: result.cost,
      fee: result.fee,
      entryPrice: result.entryPrice,
      potentialPayout: result.potentialPayout,
      newBalance: result.newBalance,
    };
  }

  // ---------- Live Pricing / Quotes ----------

  async getComboQuote(comboId: string): Promise<ComboQuote> {
    const combo = await this.getCombo(comboId);
    const legs = await this.dataSource.getRepository(ComboLeg).find({ where: { comboId } });
    const markets = await this.dataSource.getRepository(PredictionMarket).find({
      where: { id: In(legs.map((l) => l.marketId)) },
    });

    let livePrice = new Decimal(1);
    const quoteLegs = legs.map((leg) => {
      const market = markets.find((m) => m.id === leg.marketId)!;
      const currentPrice = this.selectedOutcomePrice(market, leg.outcome);
      if (leg.status === ComboLegStatus.OPEN) livePrice = livePrice.mul(currentPrice);
      return {
        marketId: leg.marketId,
        title: market.title,
        outcome: leg.outcome,
        status: leg.status as ComboLegStatus,
        selectionPrice: leg.selectionPrice,
        currentPrice: currentPrice.toString(),
      };
    });

    const stake = new Decimal(combo.stake);
    const grossCashOut = combo.status === ComboStatus.OPEN ? stake.div(new Decimal(combo.entryPrice)).mul(livePrice) : new Decimal(0);
    const fee = grossCashOut.mul(combo.feeBasisPoints).div(10000);

    return {
      comboId: combo.id,
      stake: combo.stake,
      entryPrice: combo.entryPrice,
      potentialPayout: combo.potentialPayout,
      impliedOdds: new Decimal(1).minus(combo.entryPrice).div(combo.entryPrice).toString(),
      fee: fee.toString(),
      legs: quoteLegs,
    };
  }

  // ---------- Cash Out (Sell) ----------

  async sellCombo(userId: string, comboId: string): Promise<ComboSellResult> {
    const result = await this.dataSource.transaction(async (manager) => {
      const combo = await this.lockCombo(manager, comboId);
      if (combo.userId !== userId) throw new ForbiddenException('You do not own this combo');
      if (combo.status !== ComboStatus.OPEN) {
        throw new BadRequestException('Only open combos can be sold');
      }

      const legs = await manager.getRepository(ComboLeg).find({ where: { comboId } });
      const markets = await manager.getRepository(PredictionMarket).find({
        where: { id: In(legs.map((l) => l.marketId)) },
      });

      // Any leg whose market has since resolved blocks cash-out; settlement handles it instead.
      for (const leg of legs) {
        const market = markets.find((m) => m.id === leg.marketId)!;
        if (market.resolvedAt) {
          throw new BadRequestException('Combo partially resolved and cannot be sold; awaiting settlement');
        }
      }

      let livePrice = new Decimal(1);
      for (const leg of legs) {
        const market = markets.find((m) => m.id === leg.marketId)!;
        livePrice = livePrice.mul(this.selectedOutcomePrice(market, leg.outcome));
      }

      const grossCredit = new Decimal(combo.stake)
        .div(new Decimal(combo.entryPrice))
        .mul(livePrice);
      const fee = grossCredit.mul(combo.feeBasisPoints).div(10000);
      const netCredit = grossCredit.minus(fee);

      const newBalance = await this.applyLedgerEntry(
        manager, userId, netCredit.toString(),
        TransactionType.COMBO_TRADE, comboId,
      );

      await manager.getRepository(Combo).update(comboId, {
        status: ComboStatus.SETTLED,
        cashOutValue: grossCredit.toString(),
        settlementFee: fee.toString(),
        payout: netCredit.toString(),
        claimed: true,
        settledAt: new Date(),
      });
      await manager.getRepository(ComboPosition).update(
        { userId, comboId }, { claimed: true },
      );

      return { credit: grossCredit.toString(), fee: fee.toString(), netCredit: netCredit.toString(), newBalance };
    });

    this.logger.log(`Combo sold user=${userId} id=${comboId} credit=${result.netCredit}`);
    this.emitComboEvent(userId, 'combo.settled', { comboId, status: ComboStatus.SETTLED, reason: 'cash_out', amount: result.netCredit });
    return { comboId, ...result };
  }

  // ---------- Queries ----------

  async getCombo(comboId: string): Promise<Combo> {
    const combo = await this.dataSource.getRepository(Combo).findOne({ where: { id: comboId } });
    if (!combo) throw new NotFoundException(`Combo ${comboId} not found`);
    return combo;
  }

  async getUserCombos(userId: string, status?: ComboStatus): Promise<Combo[]> {
    return this.dataSource.getRepository(Combo).find({
      where: status ? { userId, status } : { userId },
      order: { createdAt: 'DESC' },
    });
  }

  async getComboLegs(comboId: string): Promise<ComboLeg[]> {
    return this.dataSource.getRepository(ComboLeg).find({ where: { comboId } });
  }

  // ---------- Event-Driven Settlement ----------

  /**
   * Called by PredictionMarketService after a market resolves. Finds every OPEN combo
   * with a leg on this market, marks the leg WON/LOST, transitions the ticket status,
   * and credits payouts (or void refunds) exactly once inside a single transaction.
   */
  async settleCombosForMarket(marketId: string, resolvedOutcome: MarketOutcome | null): Promise<ComboSettlementResult[]> {
    const results = await this.dataSource.transaction(async (manager) => {
      const legs = await manager
        .getRepository(ComboLeg)
        .find({ where: { marketId, status: ComboLegStatus.OPEN } });
      if (legs.length === 0) return [];

      const comboIds = [...new Set(legs.map((l) => l.comboId))];
      const outcomes = new Map<string, MarketOutcome | null>(legs.map((l) => [l.comboId, resolvedOutcome]));

      // Deterministic lock ordering prevents deadlocks with concurrent purchases/settlements.
      const combos = await manager
        .getRepository(Combo)
        .createQueryBuilder('c')
        .setLock('pessimistic_write')
        .where({ id: In(comboIds), status: ComboStatus.OPEN })
        .orderBy('c.id', 'ASC')
        .getMany();

      const settled: ComboSettlementResult[] = [];
      const legRepo = manager.getRepository(ComboLeg);
      const comboRepo = manager.getRepository(Combo);
      const posRepo = manager.getRepository(ComboPosition);

      for (const combo of combos) {
        const comboLegs = await legRepo.find({ where: { comboId: combo.id } });

        // Update this market's leg(s) status based on the resolution.
        for (const leg of comboLegs) {
          if (leg.marketId !== marketId || leg.status !== ComboLegStatus.OPEN) continue;
          if (!resolvedOutcome) {
            leg.status = ComboLegStatus.VOID;               // market cancelled/voided
          } else {
            leg.status = leg.outcome === resolvedOutcome
              ? ComboLegStatus.WON
              : ComboLegStatus.LOST;
          }
          await legRepo.update(leg.id, { status: leg.status });
        }

        const refreshed = await legRepo.find({ where: { comboId: combo.id } });
        const anyLost = refreshed.some((l) => l.status === ComboLegStatus.LOST);
        const anyVoid = refreshed.some((l) => l.status === ComboLegStatus.VOID);
        const allWon = refreshed.every((l) => l.status === ComboLegStatus.WON);

        let newStatus: ComboStatus | null = null;
        if (anyLost) newStatus = ComboStatus.LOST;
        else if (anyVoid) newStatus = ComboStatus.VOID;
        else if (allWon) newStatus = ComboStatus.WON;
        // else: still some OPEN legs -> ticket remains OPEN

        if (!newStatus) continue;

        const gross = newStatus === ComboStatus.WON ? new Decimal(combo.potentialPayout)
          : newStatus === ComboStatus.VOID ? new Decimal(combo.stake)
          : new Decimal(0);
        const fee = newStatus === ComboStatus.WON ? gross.mul(combo.feeBasisPoints).div(10000) : new Decimal(0);
        const net = gross.minus(fee);

        let newBalance = '';
        if (net.gt(0)) {
          const type = newStatus === ComboStatus.WON ? TransactionType.COMBO_PAYOUT : TransactionType.COMBO_REFUND;
          newBalance = await this.applyLedgerEntry(manager, combo.userId, net.toString(), type, combo.id);
        } else {
          const bal = await manager.getRepository(UserBalance).findOne({ where: { userId: combo.userId } });
          newBalance = bal?.balance ?? '0';
        }

        await comboRepo.update(combo.id, {
          status: newStatus,
          settlementFee: fee.toString(),
          payout: net.toString(),
          claimed: true,
          settledAt: new Date(),
        });
        await posRepo.update({ comboId: combo.id }, { claimed: true });

        settled.push({
          comboId: combo.id,
          userId: combo.userId,
          status: newStatus,
          amount: net.toString(),
          newBalance,
        });
      }

      void outcomes; // map retained for future per-leg audit hooks
      return settled;
    });

    for (const r of results) {
      this.logger.log(`Combo settled id=${r.comboId} user=${r.userId} status=${r.status} amount=${r.amount}`);
      this.emitComboEvent(r.userId, 'combo.status_changed', {
        comboId: r.comboId, status: r.status, amount: r.amount, newBalance: r.newBalance,
      });
    }
    return results;
  }

  /** Convenience wrapper used by admin batch jobs. */
  async settleAllPending(): Promise<number> {
    const openCombos = await this.dataSource.getRepository(Combo).find({
      where: { status: Not(In([ComboStatus.SETTLED, ComboStatus.LOST])) },
    });
    let count = 0;
    for (const combo of openCombos) {
      const legs = await this.getComboLegs(combo.id);
      const markets = await this.dataSource.getRepository(PredictionMarket).find({
        where: { id: In(legs.map((l) => l.marketId)) },
      });
      for (const market of markets) {
        if (market.resolvedAt && market.resolvedOutcome) {
          const res = await this.settleCombosForMarket(market.id, market.resolvedOutcome);
          count += res.length;
        }
      }
    }
    return count;
  }

  // ---------- Internals ----------

  /** Current LMSR fair price of the selected outcome on a market. */
  private selectedOutcomePrice(market: PredictionMarket, outcome: MarketOutcome): Decimal {
    const calculator = new LmsrCalculator(new Decimal(market.liquidityParameterB));
    const prices = calculator.calculateFairPrices({
      yesQuantity: new Decimal(market.currentYesQuantity),
      noQuantity: new Decimal(market.currentNoQuantity),
    });
    const price = outcome === MarketOutcome.YES ? prices.priceYes : prices.priceNo;
    return new Decimal(price.toString());
  }

  private async lockCombo(manager: EntityManager, comboId: string): Promise<Combo> {
    const combo = await manager.getRepository(Combo).findOne({
      where: { id: comboId }, lock: { mode: 'pessimistic_write' },
    });
    if (!combo) throw new NotFoundException(`Combo ${comboId} not found`);
    return combo;
  }

  /** Inline ledger entry (mirrors PredictionMarketService internals). */
  private async applyLedgerEntry(
    manager: EntityManager, userId: string, signedAmount: string,
    type: TransactionType, referenceId: string,
  ): Promise<string> {
    const balanceRepo = manager.getRepository(UserBalance);
    let balance = await balanceRepo.findOne({ where: { userId }, lock: { mode: 'pessimistic_write' } });
    if (!balance) {
      balance = await balanceRepo.save(balanceRepo.create({ userId, balance: '0' }));
      balance = await balanceRepo.findOne({ where: { userId }, lock: { mode: 'pessimistic_write' } });
    }
    const newBalance = new Decimal(balance!.balance).plus(signedAmount);
    if (newBalance.lt(0)) throw new BadRequestException('Insufficient balance');

    await balanceRepo.update({ userId }, { balance: newBalance.toString() });
    const txRepo = manager.getRepository(LedgerTransaction);
    await txRepo.save(txRepo.create({
      userId, type, amount: signedAmount, balanceAfter: newBalance.toString(),
      referenceType: 'combo', referenceId,
    }));
    return newBalance.toString();
  }

  private emitComboEvent(userId: string, event: string, payload: Record<string, unknown>): void {
    try {
      this.notificationGateway.sendToUser(userId, event, payload);
    } catch (err: any) {
      this.logger.warn(`Failed to emit ${event} to user ${userId}: ${err.message}`);
    }
  }
}
