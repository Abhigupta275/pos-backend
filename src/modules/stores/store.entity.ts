import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Merchant } from '../merchants/merchant.entity';
import { Product } from '../products/product.entity';
import { User } from '../users/user.entity';
import { Sale } from '../sales/sale.entity';

@Entity('stores')
@Index(['merchantId', 'code'], { unique: true })
export class Store {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 150 })
  name: string;

  @Column({ length: 50 })
  code: string;

  @Column({ type: 'uuid' })
  @Index()
  merchantId: string;

  @ManyToOne(() => Merchant, (merchant) => merchant.stores, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'merchantId' })
  merchant: Merchant;

  @Column({ default: true })
  isActive: boolean;

  @OneToMany(() => Product, (product) => product.store)
  products: Product[];

  @OneToMany(() => User, (user) => user.store)
  users: User[];

  @OneToMany(() => Sale, (sale) => sale.store)
  sales: Sale[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
