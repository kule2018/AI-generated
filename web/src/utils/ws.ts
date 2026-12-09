/**
 * WebSocket 实时推送客户端(零依赖,socket.io-client 由 public/vendor/socket.io.min.js 提供全局 io)
 * - 连接同源 /ws 路径(后端 QuotesGateway)
 * - 事件:quotes:alert(告警触发)、quotes:anomalies(异动检测)、quotes:collect(采集完成)
 * - connect() 才创建连接(后端未启时不要调用,避免 socket.io 内部自动重连刷屏)
 * - 断线自动重连由 socket.io 内部处理
 */

// socket.io-client UMD 注入的全局 io
declare const io: any;

export interface WsHandlers {
  onAlert?: (data: { symbol: string; name: string; message: string; triggered_at: string }) => void;
  onAnomalies?: (data: any[]) => void;
  onCollect?: (data: { snapshots: number; klines: number; elapsedMs: number }) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

class WsClient {
  private socket: any = null;
  private handlers: WsHandlers = {};
  private connected = false;

  /** 注册事件处理回调(可独立于连接调用) */
  register(handlers: WsHandlers) {
    this.handlers = { ...this.handlers, ...handlers };
    // 若已连接,立即绑定
    if (this.socket) this.bindEvents();
  }

  /** 创建并连接(后端健康时才调用;失败由 socket.io 内部自动重连) */
  connect() {
    if (this.socket || typeof io === 'undefined') return;
    try {
      this.socket = io('/', { path: '/ws', transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 3000, timeout: 8000 });
      this.bindEvents();
    } catch {
      this.socket = null;
    }
  }

  private bindEvents() {
    this.socket.on('connect', () => {
      this.connected = true;
      this.handlers.onConnected?.();
    });
    this.socket.on('disconnect', () => {
      this.connected = false;
      this.handlers.onDisconnected?.();
    });
    this.socket.on('quotes:alert', (data: any) => this.handlers.onAlert?.(data));
    this.socket.on('quotes:anomalies', (data: any[]) => this.handlers.onAnomalies?.(data));
    this.socket.on('quotes:collect', (data: any) => this.handlers.onCollect?.(data));
  }

  isConnected() {
    return this.connected;
  }

  /** 主动断开(页面注销时) */
  destroy() {
    try { this.socket?.disconnect(); } catch { /* ignore */ }
    this.socket = null;
    this.connected = false;
  }
}

/** 全局单例 */
export const wsClient = new WsClient();