import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  PaymentChargeRequest,
  PaymentChargeResult,
  PaymentProvider,
} from './payment-provider.interface';

@Injectable()
export class MockPaymentProvider extends PaymentProvider {
  private readonly logger = new Logger(MockPaymentProvider.name);

  async charge(request: PaymentChargeRequest): Promise<PaymentChargeResult> {
    const outcome = request.simulate ?? 'SUCCESS';
    const providerReference = `mock_${randomUUID()}`;

    this.logger.debug(
      `Mock payment ${outcome} amount=${request.amount} ref=${request.reference}`,
    );

    if (outcome === 'FAILED') {
      return {
        success: false,
        providerReference,
        failureReason: 'Mock payment provider declined the charge',
      };
    }

    return {
      success: true,
      providerReference,
    };
  }
}
