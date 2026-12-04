export interface BatchProps {
  batchId: number;
  batchName: string;
  valueType: number;
  valueTypeName: string;
  discountValue: number;
  rewardTextValue: string;
  startAt: string;
  endAt: string;
  vouchers: VoucherProps[];
}

export interface VoucherProps {
  id: number;
  code: string;
  expiresAt: string;
  usageLimit: number;
}

export interface BatchVoucherProps {
  id: number;
  codePrefix: string;
  name: string;
  description: string;
  currencyCode: string;
  totalQuantity: number;
  usedCount: number;
  generatedQuantity: number;
  startAt: string;
  endAt: string;
  status: number;
  minOrderAmount: number;
  minTicketQuantity?: number;
  perCustomerLimit: number;
  createdBy: number;
  createdAt: string;
  valueType: number;
  discountValue: number;
  rewardTextValue: string;
  isDistributedByRule: boolean;
  isSystemVoucher: boolean;
  appliedMovieVersions: number[];
  appliedSalesChannels: number[];
  distributionRules: DistributionRuleProps[];
}

export interface DistributionRuleProps {
  memberTierId: number;
  memberTierName: string;
  percent: number;
}

export interface ConfigExchangePointsProps {
  id: number;
  baseAmount: number;
  basePoint: number;
  pointLifetimeMonths: number;
  isRoundPoint: boolean;
  isAutoAccumulate: boolean;
  minPointsForRedemption: number;
  /** % tối đa giá trị đơn được trừ bằng điểm; null/<= 0 hoặc >= 100 là không giới hạn thêm. */
  maxDiscountPercent?: number | null;
  createdAt: string;
}
