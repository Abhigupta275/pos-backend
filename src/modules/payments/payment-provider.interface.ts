export type MockPaymentOutcome = 'SUCCESS' | 'FAILED';

export interface PaymentChargeRequest {
  amount: number;
  currency: string;
  merchantId: string;
  storeId: string;
  reference: string;
  /** Test hook: force provider outcome. Defaults to SUCCESS. */
  simulate?: MockPaymentOutcome;
}

export interface PaymentChargeResult {
  success: boolean;
  providerReference: string;
  failureReason?: string;
}

export abstract class PaymentProvider {
  abstract charge(request: PaymentChargeRequest): Promise<PaymentChargeResult>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
