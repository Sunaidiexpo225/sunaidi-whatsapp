import { Inject, Injectable, Logger } from "@nestjs/common";
import type IORedis from "ioredis";
import { REDIS_CONNECTION } from "../queue/queue.constants";

/**
 * Thin read-through cache over the shared Redis connection. Every call is
 * fail-open: if Redis is unavailable or returns bad data, we fall back to the
 * live loader so the API keeps working — caching is an optimisation, never a
 * dependency.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@Inject(REDIS_CONNECTION) private readonly redis: IORedis) {}

  async wrap<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    try {
      const hit = await this.redis.get(key);
      if (hit !== null) {
        return JSON.parse(hit) as T;
      }
    } catch (err) {
      this.logger.warn(`cache read failed for ${key}: ${String(err)}`);
    }

    const value = await loader();

    try {
      await this.redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch (err) {
      this.logger.warn(`cache write failed for ${key}: ${String(err)}`);
    }
    return value;
  }

  async invalidate(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (err) {
      this.logger.warn(`cache invalidate failed for ${key}: ${String(err)}`);
    }
  }
}
