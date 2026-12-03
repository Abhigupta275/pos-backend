import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SaleStatus } from '../../common/enums/sale-status.enum';
import { Store } from '../stores/store.entity';
import { User } from '../users/user.entity';
import { SaleItem } from './sale-item.entity';
import { Payment } from '../payments/payment.entity';

@Entity('sales')
@Index(['storeId', 'createdAt'])
@Index(['merchantId', 'createdAt'])
export class Sale {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  @Index()
  storeId: string;

  @ManyToOne(() => Store, (store) => store.sales, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storeId' })
  store: Store;

  @Column({ type: 'uuid' })
  @Index()
  merchantId: string;

  @Column({ type: 'uuid' })
  cashierId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'cashierId' })
  cashier: User;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  totalAmount: string;

  @Column({ type: 'enum', enum: SaleStatus, default: SaleStatus.PENDING })
  status: SaleStatus;

  @Column({ type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey: string | null;

  @OneToMany(() => SaleItem, (item) => item.sale, { cascade: true })
  items: SaleItem[];

  @OneToOne(() => Payment, (payment) => payment.sale)
  payment: Payment;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
