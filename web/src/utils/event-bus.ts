/**
 * 极简事件总线(零依赖)
 * 用于跨组件、跨路由的轻量事件通信(如顶栏菜单触发页面内弹窗)
 * 注意:不持久化,刷新即丢
 */

type Handler = (...args: any[]) => void;

class EventBus {
  private handlers: Map<string, Set<Handler>> = new Map();

  on(event: string, handler: Handler): () => void {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return () => this.off(event, handler);
  }

  off(event: string, handler: Handler) {
    this.handlers.get(event)?.delete(handler);
  }

  emit(event: string, ...args: unknown[]) {
    this.handlers.get(event)?.forEach((h) => {
      try { h(...args); } catch (e) { /* 忽略单个监听器异常 */ }
    });
  }
}

/** 全局单例 */
export const bus = new EventBus();