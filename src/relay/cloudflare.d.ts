// Die wenigen Typen der Laufzeit von Cloudflare (workerd), die das Programm des Vermittlers (worker.ts) braucht, nach der
// Doku zu Durable Objects und der WebSocket-Hibernation-API. Bewusst ohne `@cloudflare/workers-types`: Dessen globale
// Typen stiessen mit denen von DOM und Node im übrigen THub zusammen. Die Namen beginnen deshalb mit `Cf`.
// `WebSocketPair` und `WebSocketRequestResponsePair` sind in workerd global; worker.ts holt sie über `globalThis`.

/** Eine WebSocket-Verbindung im Durable Object (serverseitig, mit Anhang, der das Ruhen übersteht). */
interface CfWebSocket {
  readonly readyState: number;
  send(data: string | ArrayBuffer | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}

interface CfSqlCursor {
  toArray(): Record<string, unknown>[];
}

interface CfDurableObjectStorage {
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number): Promise<void>;
  readonly sql: { exec(query: string, ...bindings: unknown[]): CfSqlCursor };
}

interface CfDurableObjectState {
  readonly storage: CfDurableObjectStorage;
  acceptWebSocket(ws: CfWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): CfWebSocket[];
  getTags(ws: CfWebSocket): string[];
  setWebSocketAutoResponse(pair?: unknown): void;
  getWebSocketAutoResponseTimestamp(ws: CfWebSocket): Date | null;
}

interface CfDurableObjectStub {
  fetch(request: Request): Promise<Response>;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): CfDurableObjectStub;
}

declare module 'cloudflare:workers' {
  export abstract class DurableObject<Env = unknown> {
    protected readonly ctx: CfDurableObjectState;
    protected readonly env: Env;
    constructor(ctx: CfDurableObjectState, env: Env);
  }
}
