/**
 * 行情 WebSocket 网关
 * - 路径 /ws(前端 new WebSocket(`ws://host/ws`) 连接)
 * - 事件:quotes:collect(采集完成广播)、quotes:alert(告警触发广播)
 *
 * 注:socket.io 为 @nestjs/platform-socket.io 的间接依赖,此处用结构类型避免直接 import
 */

import { Injectable, Logger } from '@nestjs/common';
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';

/** socket.io Server 的最小结构类型(运行时由 platform-socket.io 提供真实实例) */
interface WsServerLike {
  emit: (event: string, ...args: any[]) => boolean;
}
/** socket.io Socket 的最小结构类型 */
interface WsClientLike {
  id: string;
}

@WebSocketGateway({
  cors: { origin: '*' },
  path: '/ws',
})
@Injectable()
export class QuotesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(QuotesGateway.name);

  @WebSocketServer()
  server: WsServerLike | undefined;

  handleConnection(client: WsClientLike) {
    this.logger.log(`[WS] 客户端连接: ${client.id}`);
  }

  handleDisconnect(client: WsClientLike) {
    this.logger.log(`[WS] 客户端断开: ${client.id}`);
  }

  /** 广播采集完成事件 */
  broadcastCollect(result: { snapshots: number; klines: number; elapsedMs: number }) {
    this.server?.emit('quotes:collect', result);
  }

  /** 广播告警触发事件 */
  broadcastAlert(alert: { symbol: string; name: string; message: string; triggered_at: string }) {
    this.server?.emit('quotes:alert', alert);
  }

  /** 广播异动检测结果 */
  broadcastAnomalies(anomalies: any[]) {
    this.server?.emit('quotes:anomalies', anomalies);
  }
}
