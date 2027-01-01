import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** Connects job queues to Redis. A feature adds its own with BullModule.registerQueue(). */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const url: string = config.get('REDIS_URL', { infer: true });
        return {
          connection: { url },
          defaultJobOptions: {
            attempts: 5,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: true,
            // Kept for a while to look into.
            removeOnFail: 1000,
          },
        };
      },
    }),
  ],
})
export class JobsModule {}
