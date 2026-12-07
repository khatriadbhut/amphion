import type { BridgeErrorCode } from '../../shared/bridge.js';
export class ConnectionError extends Error {
  constructor(public code: BridgeErrorCode, message: string, public status = 403) { super(message); }
}
