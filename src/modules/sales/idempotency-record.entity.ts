import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('idempotency_records')
@Index(['key', 'storeId'], { unique: true })
export class IdempotencyRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 128 })
  key: string;

  @Column({ type: 'uuid' })
  @Index()
  storeId: string;

  @Column({ type: 'uuid' })
  merchantId: string;

  @Column({ type: 'uuid', nullable: true, default: null })
  saleId: string | null;

  @Column({ type: 'int' })
  responseStatusCode: number;

  @Column({ type: 'jsonb' })
  responseBody: Record<string, unknown>;

  @CreateDateColumn()
  createdAt: Date;
}
