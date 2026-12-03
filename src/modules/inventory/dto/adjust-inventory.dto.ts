import { IsInt, IsUUID, Min } from 'class-validator';

export class AdjustInventoryDto {
  @IsUUID()
  productId: string;

  /** Absolute quantity to set (not a delta) */
  @IsInt()
  @Min(0)
  quantity: number;
}
