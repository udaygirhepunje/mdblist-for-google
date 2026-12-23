import type { AuthStatus } from './types';

export type ExtensionMessage =
  | { type: 'PING' }
  | { type: 'AUTH_GET_STATUS' };

export interface PingResponse {
  ok: true;
  source: 'background';
}

export type ExtensionResponse<M extends ExtensionMessage> = M extends { type: 'PING' }
  ? PingResponse
  : M extends { type: 'AUTH_GET_STATUS' }
    ? AuthStatus
    : never;

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false;
  }
  const { type } = value as { type: unknown };
  return type === 'PING' || type === 'AUTH_GET_STATUS';
}
