import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  LedgerTransaction, MarketPricePoint, PredictionMarket,
  PredictionPayout, PredictionPosition, User, UserBalance,
  Combo, ComboLeg, ComboPosition,
} from '@project/shared-types';
import { ComboService } from './combo.service';
import { PredictionMarketService } from './prediction.service';
import { PredictionController } from './prediction.controller';
import { CoreModule } from '../core/core.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PredictionMarket, PredictionPosition, PredictionPayout,
      MarketPricePoint, UserBalance, LedgerTransaction, User,
       Combo, ComboLeg, ComboPosition,
    ]),
    CoreModule,
  ],
  controllers: [PredictionController],
  providers: [PredictionMarketService, ComboService],
  exports: [PredictionMarketService, ComboService],
})
export class PredictionModule {}