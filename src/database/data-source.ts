import 'dotenv/config';
import { DataSource } from 'typeorm';
import { typeOrmEntities } from '../config/typeorm.config';

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 5435),
  username: process.env.DB_USER || 'pos',
  password: process.env.DB_PASSWORD || 'pos',
  database: process.env.DB_NAME || 'pos',
  entities: typeOrmEntities,
  migrations: ['src/database/migrations/*{.ts,.js}'],
  synchronize: false,
});
