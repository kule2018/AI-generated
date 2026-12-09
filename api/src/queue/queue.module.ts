/**
 * BullMQ 队列模块(全局)
 */

import { Global, Module } from '@nestjs/common';
import { QueueService } from './queue.service.js';

@Global()
@Module({
  providers: [QueueService],
  exports: [QueueService],
})
export class QueueModule {}
