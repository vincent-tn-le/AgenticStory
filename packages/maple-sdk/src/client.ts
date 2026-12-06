import type {
  AttackResult,
  AttachResult,
  ConnectOptions,
  GameState,
  JsonObject,
  JsonValue,
  LootResult,
  MoveResult,
} from "./types.js";

interface RpcResponse {
  jsonrpc: string;
  id: number | string | null;
  result?: JsonValue;
  error?: { code: number; message: string };
}

export class MapleSdk {
  readonly url: string;
  private readonly fetchImpl: typeof fetch;
  private token: string | null = null;
  private nextId = 1;

  constructor(opts: ConnectOptions = {}) {
    this.url = (opts.url ?? "http://127.0.0.1:8765").replace(/\/$/, "");
    this.fetchImpl = opts.fetch ?? fetch;
  }

  get sessionToken(): string | null {
    return this.token;
  }

  async health(): Promise<JsonObject> {
    const res = await this.fetchImpl(`${this.url}/health`);
    if (!res.ok) {
      throw new Error(`health failed: HTTP ${res.status}`);
    }
    return (await res.json()) as JsonObject;
  }

  async call<T = JsonValue>(method: string, params: JsonObject = {}): Promise<T> {
    const id = this.nextId++;
    const body = {
      jsonrpc: "2.0",
      id,
      method,
      params,
    };
    const res = await this.fetchImpl(`${this.url}/rpc`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`rpc HTTP ${res.status} for ${method}`);
    }
    const json = (await res.json()) as RpcResponse;
    if (json.error) {
      throw new Error(`rpc ${method}: [${json.error.code}] ${json.error.message}`);
    }
    return json.result as T;
  }

  /** Plumbing: open a headless demo session (no Maple client). */
  async demo(): Promise<AttachResult> {
    const result = await this.call<AttachResult>("session.demo", {});
    this.token = result.token;
    return result;
  }

  /** Plumbing: attach to an online Cosmic character (Windows client logged in). */
  async attach(characterName: string): Promise<AttachResult> {
    const result = await this.call<AttachResult>("session.attach", { characterName });
    this.token = result.token;
    return result;
  }

  async detach(): Promise<void> {
    if (!this.token) {
      return;
    }
    await this.call("session.detach", { token: this.token });
    this.token = null;
  }

  async listSessions(): Promise<JsonObject> {
    return this.call<JsonObject>("session.list", {});
  }

  async loginHelpers(): Promise<JsonObject> {
    return this.call<JsonObject>("login.helpers", {});
  }

  private requireToken(): string {
    if (!this.token) {
      throw new Error("no session — call sdk.demo() or sdk.attach(name) first");
    }
    return this.token;
  }

  async getState(): Promise<GameState> {
    return this.call<GameState>("state.get", { token: this.requireToken() });
  }

  async move(x: number, y: number): Promise<MoveResult> {
    return this.call<MoveResult>("action.move", { token: this.requireToken(), x, y });
  }

  async attack(opts: { objectId?: number; damage?: number } = {}): Promise<AttackResult> {
    const params: JsonObject = { token: this.requireToken() };
    if (opts.objectId != null) {
      params.objectId = opts.objectId;
    }
    if (opts.damage != null) {
      params.damage = opts.damage;
    }
    return this.call<AttackResult>("action.attack", params);
  }

  async loot(opts: { objectId?: number } = {}): Promise<LootResult> {
    const params: JsonObject = { token: this.requireToken() };
    if (opts.objectId != null) {
      params.objectId = opts.objectId;
    }
    return this.call<LootResult>("action.loot", params);
  }

  async inventory(): Promise<JsonObject> {
    return this.call<JsonObject>("action.inventory", { token: this.requireToken() });
  }

  /**
   * Thin wait helper — poll getState until predicate is true or timeout.
   * Porcelain-adjacent but useful for plumbing smoke.
   */
  async waitForCondition(
    predicate: (state: GameState) => boolean,
    opts: { timeoutMs?: number; intervalMs?: number } = {},
  ): Promise<GameState> {
    const timeoutMs = opts.timeoutMs ?? 10_000;
    const intervalMs = opts.intervalMs ?? 200;
    const start = Date.now();
    let last = await this.getState();
    while (!predicate(last)) {
      if (Date.now() - start > timeoutMs) {
        throw new Error("waitForCondition timed out");
      }
      await new Promise((r) => setTimeout(r, intervalMs));
      last = await this.getState();
    }
    return last;
  }
}
