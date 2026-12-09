// Typen zu relayRuntime.mjs für die Tests in TypeScript (Teststelle 3).
import type { Miniflare } from 'miniflare';

export declare const RELAY_SCRIPT: string;
export declare function newAccessKey(): string;
export declare function startRelay(options?: {
  port?: number;
  accessKey?: string;
  bindings?: Record<string, string>;
}): Promise<{
  mf: Miniflare;
  address: string;
  port: number;
  accessKey: string;
  hibernate(): Promise<void>;
  dispose(): Promise<void>;
}>;
