/**
 * In-process Mode A mock for cloud smoke tests (no Cosmic / no Windows client).
 * Protocol-compatible with cosmic-hooks AgentControlPlane.
 */
import http from "node:http";
import { randomUUID } from "node:crypto";

type IncomingMessage = http.IncomingMessage;
type Server = http.Server;
type ServerResponse = http.ServerResponse;
const { createServer } = http;

export interface MockPlane {
  url: string;
  port: number;
  close(): Promise<void>;
}

type Session = {
  token: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  mesos: number;
  mobs: Array<{
    objectId: number;
    id: number;
    name: string;
    hp: number;
    maxHp: number;
    x: number;
    y: number;
    alive: boolean;
    respawnAt?: number;
  }>;
  drops: Array<{
    objectId: number;
    meso: number;
    itemId: number;
    quantity: number;
    x: number;
    y: number;
  }>;
  bag: Array<{ slot: number; itemId: number; quantity: number }>;
  nextOid: number;
};

/** Farm-loop friendly: dead snails respawn after this many ms. */
const MOB_RESPAWN_MS = 800;
/** Mild HP cost per swing so stay-alive logic can exercise in dry-run. */
const ATTACK_HP_COST = 12;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, code: number, body: unknown) {
  const data = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
  });
  res.end(data);
}

function newDemoSession(): Session {
  return {
    token: randomUUID(),
    x: 100,
    y: -100,
    hp: 500,
    maxHp: 500,
    mesos: 1000,
    nextOid: 1000,
    mobs: [
      { objectId: 1000, id: 100100, name: "Snail", hp: 8, maxHp: 8, x: 150, y: -100, alive: true },
      { objectId: 1001, id: 100101, name: "Blue Snail", hp: 15, maxHp: 15, x: 220, y: -100, alive: true },
      { objectId: 1002, id: 100100, name: "Snail", hp: 8, maxHp: 8, x: 280, y: -100, alive: true },
    ],
    drops: [],
    bag: [{ slot: 1, itemId: 2000000, quantity: 10 }],
  };
}

function tickRespawns(s: Session) {
  const now = Date.now();
  for (const m of s.mobs) {
    if (!m.alive && m.respawnAt != null && now >= m.respawnAt) {
      m.alive = true;
      m.hp = m.maxHp;
      m.respawnAt = undefined;
      // nudge x slightly so the farm loop keeps moving
      m.x = 140 + ((m.objectId * 37) % 200);
    }
  }
}

/** Soft regen so dry-run stay-alive can recover without a useItem RPC yet. */
function tickRegen(s: Session) {
  if (s.hp < s.maxHp) {
    s.hp = Math.min(s.maxHp, s.hp + 8);
  }
}

function snapshot(s: Session) {
  tickRespawns(s);
  tickRegen(s);
  return {
    mode: "demo",
    player: {
      id: 1,
      name: "DemoAgent",
      mapId: 100000000,
      x: s.x,
      y: s.y,
      foothold: 1,
      hp: s.hp,
      mp: 200,
      maxHp: s.maxHp,
      maxMp: 200,
      job: 0,
      level: 10,
      exp: 0,
      mesos: s.mesos,
    },
    inventory: {
      use: [...s.bag],
      equip: [],
      setup: [],
      etc: [],
      cash: [],
      equipped: [],
    },
    mobs: s.mobs.filter((m) => m.alive),
    npcs: [{ objectId: 9, id: 1010100, name: "Demo NPC", x: 300, y: -100 }],
    drops: [...s.drops],
    portals: [
      { id: 0, name: "sp", targetMap: 100000000, x: 0, y: -100 },
      { id: 1, name: "west00", targetMap: 100000001, x: -200, y: -100 },
    ],
  };
}

export async function startMockControlPlane(port = 0): Promise<MockPlane> {
  const sessions = new Map<string, Session>();

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1`);
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "Content-Type",
      });
      res.end();
      return;
    }

    if (req.method === "GET" && url.pathname === "/health") {
      const addr = server.address();
      const p = typeof addr === "object" && addr ? addr.port : port;
      send(res, 200, { ok: true, service: "mode-a", port: p, mock: true });
      return;
    }

    if (req.method === "POST" && url.pathname === "/rpc") {
      let id: number | string | null = null;
      try {
        const raw = await readBody(req);
        const reqJson = JSON.parse(raw) as {
          id?: number | string | null;
          method?: string;
          params?: Record<string, unknown>;
        };
        id = reqJson.id ?? null;
        const method = reqJson.method ?? "";
        const params = (reqJson.params ?? {}) as Record<string, unknown>;

        const requireSession = (): Session => {
          const token = String(params.token ?? "");
          const s = sessions.get(token);
          if (!s) {
            throw Object.assign(new Error("invalid or missing session token"), { code: -32002 });
          }
          return s;
        };

        let result: unknown;
        switch (method) {
          case "ping":
            result = { pong: true, service: "mode-a", mock: true };
            break;
          case "session.list":
            result = { characters: [] };
            break;
          case "session.demo": {
            const s = newDemoSession();
            sessions.set(s.token, s);
            result = { token: s.token, mode: "demo", character: "DemoAgent" };
            break;
          }
          case "session.attach":
            throw Object.assign(
              new Error("mock plane has no live characters — use session.demo"),
              { code: -32001 },
            );
          case "session.detach": {
            const token = String(params.token ?? "");
            sessions.delete(token);
            result = { ok: true };
            break;
          }
          case "state.get":
          case "getState":
            result = snapshot(requireSession());
            break;
          case "action.move":
          case "move": {
            const s = requireSession();
            s.x = Number(params.x ?? 0);
            s.y = Number(params.y ?? 0);
            result = { ok: true, x: s.x, y: s.y, mode: "demo" };
            break;
          }
          case "action.attack":
          case "attack": {
            const s = requireSession();
            tickRespawns(s);
            const objectId = params.objectId != null ? Number(params.objectId) : undefined;
            // Match live Mode A: omit damage → modest basic swing (not a silent one-shot).
            const damage = params.damage != null ? Number(params.damage) : 5;
            const target =
              s.mobs.find((m) => m.alive && (objectId == null || m.objectId === objectId)) ?? null;
            if (!target) {
              result = { ok: false, error: "no_monster" };
              break;
            }
            const before = target.hp;
            target.hp = Math.max(0, target.hp - damage);
            // Dry-run stay-alive: each swing costs a little HP.
            s.hp = Math.max(1, s.hp - ATTACK_HP_COST);
            if (target.hp === 0) {
              target.alive = false;
              target.respawnAt = Date.now() + MOB_RESPAWN_MS;
              s.drops.push({
                objectId: ++s.nextOid,
                meso: 50,
                itemId: 0,
                quantity: 0,
                x: target.x,
                y: target.y,
              });
            }
            const faceLeft = target.x < s.x;
            result = {
              ok: true,
              objectId: target.objectId,
              mobId: target.id,
              damage,
              hpBefore: before,
              hpAfter: target.hp,
              ranged: false,
              skill: 0,
              stance: faceLeft ? 5 : 4,
              visible: true,
              mode: "demo",
            };
            break;
          }
          case "action.loot":
          case "loot": {
            const s = requireSession();
            const objectId = params.objectId != null ? Number(params.objectId) : undefined;
            const idx = s.drops.findIndex((d) => objectId == null || d.objectId === objectId);
            if (idx < 0) {
              result = { ok: false, error: "no_drop" };
              break;
            }
            const drop = s.drops[idx]!;
            if (Math.abs(s.x - drop.x) > 100 || Math.abs(s.y - drop.y) > 80) {
              result = {
                ok: false,
                error: "too_far",
                objectId: drop.objectId,
                dx: Math.abs(s.x - drop.x),
                dy: Math.abs(s.y - drop.y),
              };
              break;
            }
            s.drops.splice(idx, 1);
            if (drop.meso > 0) {
              s.mesos += drop.meso;
            }
            result = { ok: true, objectId: drop.objectId, mode: "demo" };
            break;
          }
          case "action.inventory":
          case "inventory": {
            const s = requireSession();
            result = {
              tabs: {
                use: [...s.bag],
                equip: [],
                setup: [],
                etc: [],
                cash: [],
                equipped: [],
              },
              mode: "demo",
            };
            break;
          }
          case "login.helpers":
            result = {
              defaultGm: {
                username: "admin",
                password: "admin",
                pin: "0000",
                pic: "000000",
              },
              notes: ["mock control-plane — no Cosmic"],
              agentPort: typeof server.address() === "object" && server.address()
                ? (server.address() as { port: number }).port
                : port,
              maplePorts: { login: 8484, channels: "7575+" },
            };
            break;
          default:
            throw Object.assign(new Error(`method not found: ${method}`), { code: -32601 });
        }

        send(res, 200, { jsonrpc: "2.0", id, result });
      } catch (e) {
        const err = e as Error & { code?: number };
        send(res, 200, {
          jsonrpc: "2.0",
          id,
          error: { code: err.code ?? -32603, message: err.message },
        });
      }
      return;
    }

    send(res, 404, { error: "not found" });
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("failed to bind mock control-plane");
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    port: addr.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

