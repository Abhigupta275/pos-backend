import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from './payment.entity';
import { PAYMENT_PROVIDER } from './payment-provider.interface';
import { MockPaymentProvider } from './mock-payment.provider';

@Module({
  imports: [TypeOrmModule.forFeature([Payment])],
  providers: [
    MockPaymentProvider,
    {
      provide: PAYMENT_PROVIDER,
      useExisting: MockPaymentProvider,
    },
  ],
  exports: [PAYMENT_PROVIDER, TypeOrmModule],
})
export class PaymentsModule {}
