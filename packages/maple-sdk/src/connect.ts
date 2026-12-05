import { MapleSdk } from "./client.js";
import type { ConnectOptions } from "./types.js";

/**
 * Connect to a Mode A control-plane. Does not attach a session yet —
 * call `sdk.demo()` (headless) or `sdk.attach(name)` (live client).
 */
export async function connect(opts: ConnectOptions = {}): Promise<MapleSdk> {
  const sdk = new MapleSdk(opts);
  const health = await sdk.health();
  if (!health || health.ok !== true) {
    throw new Error(`Mode A control-plane unhealthy at ${sdk.url}`);
  }
  return sdk;
}

export { MapleSdk };
