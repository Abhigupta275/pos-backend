import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis;
  private readonly defaultTtlSeconds: number;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('REDIS_HOST', '127.0.0.1');
    const port = this.config.get<number>('REDIS_PORT', 6379);
    this.defaultTtlSeconds = Math.floor(
      this.config.get<number>('REDIS_TTL_MS', 60_000) / 1000,
    );
    this.client = new Redis({ host, port, lazyConnect: true, maxRetriesPerRequest: 1 });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
      this.logger.log('Redis connected');
    } catch (error) {
      this.logger.warn(
        `Redis unavailable — caching disabled (${(error as Error).message})`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'ready' || this.client.status === 'connecting') {
      await this.client.quit();
    }
  }

  private get enabled(): boolean {
    return this.client.status === 'ready';
  }

  async get<T>(key: string): Promise<T | undefined> {
    if (!this.enabled) return undefined;
    const raw = await this.client.get(key);
    if (!raw) return undefined;
    return JSON.parse(raw) as T;
  }

  async set<T>(key: string, value: T, ttlMs?: number): Promise<void> {
    if (!this.enabled) return;
    const ttlSeconds = ttlMs
      ? Math.max(1, Math.floor(ttlMs / 1000))
      : this.defaultTtlSeconds;
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async del(key: string): Promise<void> {
    if (!this.enabled) return;
    await this.client.del(key);
  }

  productsByStoreKey(storeId: string): string {
    return `store:${storeId}:products`;
  }
}
