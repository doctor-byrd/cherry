import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PredictionMarketService } from './prediction.service';
import { ComboService } from './combo.service';
import {
  MarketOutcome,
  PredictionMarket,
  TradeResult,
  UserRoles,
  CreateMarketDto, 
  ResolveMarketDto, 
  TradeSharesDto,
  CreateComboDto,
  ComboPurchaseResult,
  ComboSellResult,
  ComboQuote,
  ComboStatus,
} from '@project/shared-types';

/** Request shape populated by JwtStrategy.validate() */
interface AuthenticatedRequest {
  user: { email: string; userId: string; role: UserRoles };
}

@Controller('prediction')
export class PredictionController {
  constructor(
    private readonly predictionService: PredictionMarketService,
    private readonly comboService: ComboService,
) {}

  // ---------- Public market data ----------

  @Get('markets')
  listMarkets(): Promise<PredictionMarket[]> {
    return this.predictionService.listMarkets();
  }

  @Get('markets/:id')
  getMarket(@Param('id', ParseUUIDPipe) id: string): Promise<PredictionMarket> {
    return this.predictionService.getMarket(id);
  }

  @Get('markets/:id/prices')
  getMarketPrices(@Param('id', ParseUUIDPipe) id: string) {
    return this.predictionService.getMarketPrices(id);
  }

  @Get('markets/:id/order-book')
  getMarketOrderBook(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('levels') levels?: string,
    @Query('spreadBps') spreadBps?: string,
    @Query('amountPerLevel') amountPerLevel?: string,
  ) {
    return this.predictionService.getMarketOrderBook(
      id,
      levels ? parseInt(levels, 10) : undefined,
      spreadBps ? parseInt(spreadBps, 10) : undefined,
      amountPerLevel ? parseInt(amountPerLevel, 10) : undefined,
    );
  }

  @Get('markets/:id/price-history')
  getPriceHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: string,
  ) {
    return this.predictionService.getPriceHistory(id, limit ? parseInt(limit, 10) : undefined);
  }

  // ---------- Trading (authenticated) ----------

  @Post('markets/:id/buy')
  @UseGuards(JwtAuthGuard)
  buyShares(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TradeSharesDto,
  ): Promise<TradeResult> {
    return this.predictionService.buyShares(req.user.userId, id, dto.outcome, dto.quantity);
  }

  @Post('markets/:id/sell')
  @UseGuards(JwtAuthGuard)
  sellShares(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TradeSharesDto,
  ): Promise<TradeResult> {
    return this.predictionService.sellShares(req.user.userId, id, dto.outcome, dto.quantity);
  }

  @Get('markets/:id/position')
  @UseGuards(JwtAuthGuard)
  getMyPosition(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.predictionService.getUserPosition(req.user.userId, id);
  }

  @Post('markets/:id/claim')
  @UseGuards(JwtAuthGuard)
  claimWinnings(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.predictionService.claimWinnings(req.user.userId, id);
  }

  // ---------- Admin operations ----------

  @Post('markets')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRoles.ADMIN)
  createMarket(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateMarketDto,
  ): Promise<PredictionMarket> {
    return this.predictionService.createMarket(dto, req.user.userId);
  }

  @Post('markets/:id/resolve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRoles.ADMIN)
  resolveMarket(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveMarketDto,
  ): Promise<PredictionMarket> {
    return this.predictionService.resolveMarket(id, dto.outcome as MarketOutcome);
  }

  @Post('markets/:id/payouts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRoles.ADMIN)
  processPayouts(@Param('id', ParseUUIDPipe) id: string) {
    return this.predictionService.processPayouts(id);
  }

  // ---------- Combos / Parlays (authenticated) ----------

  @Post('combos')
  @UseGuards(JwtAuthGuard)
  purchaseCombo(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateComboDto,
  ): Promise<ComboPurchaseResult> {
    return this.comboService.purchaseCombo(req.user.userId, {
      legs: dto.legs.map((l) => ({ marketId: l.marketId, outcome: l.outcome as MarketOutcome })),
      stake: dto.stake,
    });
  }

  @Get('combos/mine')
  @UseGuards(JwtAuthGuard)
  listMyCombos(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: ComboStatus,
  ) {
    return this.comboService.getUserCombos(req.user.userId, status);
  }

  @Get('combos/:id')
  getCombo(@Param('id', ParseUUIDPipe) id: string) {
    return this.comboService.getCombo(id);
  }

  @Get('combos/:id/legs')
  getComboLegs(@Param('id', ParseUUIDPipe) id: string) {
    return this.comboService.getComboLegs(id);
  }

  @Get('combos/:id/quote')
  getComboQuote(@Param('id', ParseUUIDPipe) id: string): Promise<ComboQuote> {
    return this.comboService.getComboQuote(id);
  }

  @Post('combos/:id/sell')
  @UseGuards(JwtAuthGuard)
  sellCombo(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ComboSellResult> {
    return this.comboService.sellCombo(req.user.userId, id);
  }

  // ---------- Combo admin operations ----------

  @Post('combos/settle-pending')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRoles.ADMIN)
  settlePendingCombos() {
    return this.comboService.settleAllPending();
  }
}
