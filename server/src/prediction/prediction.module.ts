import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  LedgerTransaction, MarketPricePoint, PredictionMarket,
  PredictionPayout, PredictionPosition, User, UserBalance,
} from '@project/shared-types';
import { PredictionMarketService } from './prediction.service';
import { PredictionController } from './prediction.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PredictionMarket, PredictionPosition, PredictionPayout,
      MarketPricePoint, UserBalance, LedgerTransaction, User,
    ]),
  ],
  controllers: [PredictionController],
  providers: [PredictionMarketService],
  exports: [PredictionMarketService],
})
export class PredictionModule {}