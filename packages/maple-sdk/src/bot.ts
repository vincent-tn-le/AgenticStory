/**
 * Porcelain helpers on top of Mode A plumbing.
 * Effects are waited for via getState — not fire-and-forget RPC spam.
 *
 * Live Cosmic: move syncs the client sprite; attack uses Ctrl/basic-attack
 * opcode packets (face mob → swing) instead of silent vac kill-all.
 */
import type { MapleSdk } from "./client.js";
import type {
  AttackResult,
  DropState,
  GameState,
  LootResult,
  MobState,
  MoveResult,
  PortalState,
} from "./types.js";

export type Bot = ReturnType<typeof createBot>;

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.hypot(dx, dy);
}

export function nearestMob(state: GameState, opts: { maxDist?: number } = {}): MobState | null {
  const maxDist = opts.maxDist ?? Infinity;
  let best: MobState | null = null;
  let bestD = Infinity;
  for (const m of state.mobs) {
    if (!m.alive) continue;
    const d = dist(state.player.x, state.player.y, m.x, m.y);
    if (d <= maxDist && d < bestD) {
      best = m;
      bestD = d;
    }
  }
  return best;
}

export function nearestDrop(
  state: GameState,
  opts: { maxDist?: number; skipObjectIds?: ReadonlySet<number> } = {},
): DropState | null {
  const maxDist = opts.maxDist ?? Infinity;
  const skip = opts.skipObjectIds;
  let best: DropState | null = null;
  let bestD = Infinity;
  for (const drop of state.drops) {
    if (skip?.has(drop.objectId)) continue;
    const d = dist(state.player.x, state.player.y, drop.x, drop.y);
    if (d <= maxDist && d < bestD) {
      best = drop;
      bestD = d;
    }
  }
  return best;
}

export function hpRatio(state: GameState): number {
  const max = Math.max(1, state.player.maxHp);
  return state.player.hp / max;
}

/** Stand slightly beside the mob so facing + melee range look natural. */
function approachPoint(playerX: number, mob: MobState, gap: number): { x: number; y: number } {
  const side = playerX <= mob.x ? -1 : 1;
  return { x: mob.x + side * gap, y: mob.y };
}

export function createBot(sdk: MapleSdk) {
  return {
    sdk,

    async getState(): Promise<GameState> {
      return sdk.getState();
    },

    /**
     * Best-effort same-map walk: step toward (x, y) until close or timeout.
     * Live Mode A syncs the Cosmic-client sprite via same-map warp (visible relocate).
     */
    async navigateTo(
      x: number,
      y: number,
      opts: { tolerance?: number; timeoutMs?: number; stepPauseMs?: number } = {},
    ): Promise<MoveResult> {
      const tolerance = opts.tolerance ?? 8;
      const timeoutMs = opts.timeoutMs ?? 8_000;
      const stepPauseMs = opts.stepPauseMs ?? 80;
      const start = Date.now();
      let last: MoveResult = { ok: false, x: 0, y: 0, mode: "unknown" };

      while (Date.now() - start < timeoutMs) {
        const state = await sdk.getState();
        if (dist(state.player.x, state.player.y, x, y) <= tolerance) {
          return { ok: true, x: state.player.x, y: state.player.y, mode: state.mode };
        }
        last = await sdk.move(x, y);
        if (stepPauseMs > 0) {
          await new Promise((r) => setTimeout(r, stepPauseMs));
        }
        const after = await sdk.getState();
        if (dist(after.player.x, after.player.y, x, y) <= tolerance) {
          return last;
        }
      }
      throw new Error(`navigateTo timed out heading to (${x}, ${y})`);
    },

    /**
     * Move onto a portal by name or target map. Mode A does not yet force a warp —
     * on live Cosmic you may still need to stand on the portal / press up in-client.
     */
    async portalTo(
      target: { name?: string; targetMap?: number },
      opts: { timeoutMs?: number } = {},
    ): Promise<{ moved: MoveResult; portal: PortalState }> {
      const state = await sdk.getState();
      const portal =
        state.portals.find(
          (p) =>
            (target.name != null && p.name === target.name) ||
            (target.targetMap != null && p.targetMap === target.targetMap),
        ) ?? null;
      if (!portal) {
        throw new Error(
          `portalTo: no portal matching ${JSON.stringify(target)} on map ${state.player.mapId}`,
        );
      }
      const moved = await this.navigateTo(portal.x, portal.y, { timeoutMs: opts.timeoutMs });
      return { moved, portal };
    },

    /**
     * Move beside a mob (face it) and swing basic attack until dead or timeout.
     * Omitting `damage` lets Mode A roll Ctrl/basic damage from character WATK.
     */
    async killMob(
      opts: {
        objectId?: number;
        damage?: number;
        /** Horizontal stand-off from mob before swinging (melee ~40, bow ~120). */
        approachDist?: number;
        timeoutMs?: number;
        maxSwings?: number;
        swingPauseMs?: number;
      } = {},
    ): Promise<{ attacks: AttackResult[]; final: GameState }> {
      const approachDist = opts.approachDist ?? 40;
      const timeoutMs = opts.timeoutMs ?? 20_000;
      const maxSwings = opts.maxSwings ?? 40;
      const swingPauseMs = opts.swingPauseMs ?? 350;
      const start = Date.now();
      const attacks: AttackResult[] = [];

      while (Date.now() - start < timeoutMs && attacks.length < maxSwings) {
        let state = await sdk.getState();
        let mob: MobState | null =
          opts.objectId != null
            ? (state.mobs.find((m) => m.objectId === opts.objectId && m.alive) ?? null)
            : nearestMob(state);

        if (!mob) {
          if (attacks.length > 0) {
            return { attacks, final: state };
          }
          throw new Error("killMob: no alive mob in state");
        }

        const stand = approachPoint(state.player.x, mob, approachDist);
        if (dist(state.player.x, state.player.y, stand.x, stand.y) > 12) {
          await this.navigateTo(stand.x, stand.y, {
            timeoutMs: Math.min(5_000, timeoutMs),
            tolerance: 10,
          });
          state = await sdk.getState();
          mob =
            opts.objectId != null
              ? (state.mobs.find((m) => m.objectId === opts.objectId && m.alive) ?? null)
              : nearestMob(state);
          if (!mob) {
            return { attacks, final: state };
          }
        }

        const atk =
          opts.damage != null
            ? await sdk.attack({ objectId: mob.objectId, damage: opts.damage })
            : await sdk.attack({ objectId: mob.objectId });
        attacks.push(atk);
        if (!atk.ok) {
          break;
        }
        if (atk.hpAfter === 0) {
          const final = await sdk
            .waitForCondition(
              (s) => !s.mobs.some((m) => m.objectId === mob!.objectId && m.alive),
              { timeoutMs: 2_000 },
            )
            .catch(() => sdk.getState());
          return { attacks, final };
        }
        if (swingPauseMs > 0) {
          await new Promise((r) => setTimeout(r, swingPauseMs));
        }
      }

      return { attacks, final: await sdk.getState() };
    },

    /** Walk to a drop and loot it (nearest if objectId omitted). Skips when too far / unavailable. */
    async lootItem(
      opts: { objectId?: number; approachDist?: number; timeoutMs?: number } = {},
    ): Promise<{ loot: LootResult; final: GameState }> {
      const approachDist = opts.approachDist ?? 35;
      const timeoutMs = opts.timeoutMs ?? 8_000;
      let state = await sdk.getState();
      let drop =
        opts.objectId != null
          ? (state.drops.find((d) => d.objectId === opts.objectId) ?? null)
          : nearestDrop(state);
      if (!drop) {
        return { loot: { ok: false, error: "no_drop" }, final: state };
      }
      if (dist(state.player.x, state.player.y, drop.x, drop.y) > approachDist) {
        await this.navigateTo(drop.x, drop.y, { timeoutMs, tolerance: 10 });
        state = await sdk.getState();
        drop =
          opts.objectId != null
            ? (state.drops.find((d) => d.objectId === opts.objectId) ?? null)
            : nearestDrop(state);
        if (!drop) {
          return { loot: { ok: false, error: "no_drop" }, final: state };
        }
      }
      const loot = await sdk.loot({ objectId: drop.objectId });
      return { loot, final: await sdk.getState() };
    },

    /** True when HP is below the stay-alive threshold. */
    needsHeal(state: GameState, threshold = 0.35): boolean {
      return hpRatio(state) < threshold;
    },
  };
}
