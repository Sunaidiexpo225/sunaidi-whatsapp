import { Global, Module } from "@nestjs/common";
import { CacheService } from "./cache.service";

// Global so any service can inject CacheService. Depends on REDIS_CONNECTION,
// which the (also global) QueueModule provides.
@Global()
@Module({
  providers: [CacheService],
  exports: [CacheService],
})
export class CacheModule {}
