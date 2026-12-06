/**
 * One solo overnight-style farm loop: loot → kill → stay alive.
 * Works against mock control-plane or live Mode A Cosmic (:8765).
 *
 * Live: prefers visible move + Ctrl/basic attack. Failed / unavailable loots are
 * skipped (cooldown) and the loop prefers kill instead of loot-spam.
 */
import { createBot, hpRatio, nearestDrop, nearestMob, type Bot } from "./bot.js";
import type { MapleSdk } from "./client.js";
import type { GameState } from "./types.js";

export interface FarmLoopOptions {
  /** Max iterations (ticks). Ignored when durationMs is set and ticks omitted. */
  ticks?: number;
  /** Wall-clock budget (ms). Loop stops when either ticks or duration hits. */
  durationMs?: number;
  /** Pause between ticks */
  tickMs?: number;
  /** Pause attacking / prefer loot when HP ratio below this */
  healThreshold?: number;
  /**
   * Optional damage override per swing.
   * Omit on live Cosmic so Mode A rolls Ctrl/basic damage from character WATK.
   * Mock/tests may pass an explicit value (e.g. 9999) to finish quickly.
   */
  damage?: number;
  /** How long to skip a failed drop objectId before retrying (ms). */
  lootSkipMs?: number;
  /** Melee stand-off used by killMob (bowman: pass ~120 via CLI later if needed). */
  approachDist?: number;
  /** Called after each tick with a summary line */
  onTick?: (summary: FarmTickSummary) => void;
  /** Abort signal for graceful stop */
  signal?: AbortSignal;
}

export interface FarmTickSummary {
  tick: number;
  action: string;
  player: { hp: number; maxHp: number; mesos: number; x: number; y: number; mapId: number };
  mobs: number;
  drops: number;
  kills: number;
  loots: number;
  mode: string;
}

export interface FarmLoopResult {
  ticks: number;
  kills: number;
  loots: number;
  startMesos: number;
  endMesos: number;
  mesoDelta: number;
  final: GameState;
  summaries: FarmTickSummary[];
}

export async function runFarmLoop(
  sdk: MapleSdk,
  opts: FarmLoopOptions = {},
): Promise<FarmLoopResult> {
  const bot = createBot(sdk);
  const tickMs = opts.tickMs ?? 250;
  const healThreshold = opts.healThreshold ?? 0.35;
  const lootSkipMs = opts.lootSkipMs ?? 8_000;
  const approachDist = opts.approachDist ?? 40;
  const maxTicks = opts.ticks ?? (opts.durationMs != null ? Number.POSITIVE_INFINITY : 40);
  const durationMs = opts.durationMs ?? Number.POSITIVE_INFINITY;
  const startWall = Date.now();

  /** objectId → earliest time we may retry loot */
  const lootSkipUntil = new Map<number, number>();

  let state = await bot.getState();
  const startMesos = state.player.mesos;
  let kills = 0;
  let loots = 0;
  let tick = 0;
  const summaries: FarmTickSummary[] = [];

  const pruneLootSkips = (now: number) => {
    for (const [oid, until] of lootSkipUntil) {
      if (until <= now) lootSkipUntil.delete(oid);
    }
  };

  const skipSet = () => new Set(lootSkipUntil.keys());

  const tryLoot = async (
    dropObjectId: number,
  ): Promise<{ ok: boolean; error?: string }> => {
    const { loot } = await bot.lootItem({ objectId: dropObjectId });
    if (loot.ok) {
      lootSkipUntil.delete(dropObjectId);
      return { ok: true };
    }
    lootSkipUntil.set(dropObjectId, Date.now() + lootSkipMs);
    return { ok: false, error: loot.error ?? "fail" };
  };

  const tryKill = async (mobObjectId: number, mobName: string): Promise<string> => {
    const killOpts: {
      objectId: number;
      damage?: number;
      approachDist: number;
      timeoutMs: number;
    } = {
      objectId: mobObjectId,
      approachDist,
      timeoutMs: 18_000,
    };
    if (opts.damage != null) {
      killOpts.damage = opts.damage;
    }
    const { attacks, final } = await bot.killMob(killOpts);
    const killed =
      attacks.some((a) => a.ok && a.hpAfter === 0) ||
      !final.mobs.some((m) => m.objectId === mobObjectId && m.alive);
    if (killed) {
      kills += 1;
      return `kill#${mobObjectId}:${mobName}`;
    }
    if (attacks.length === 0) {
      return `attack-empty:${mobName}`;
    }
    const last = attacks[attacks.length - 1]!;
    return `attack#${mobObjectId} hp→${last.hpAfter ?? "?"}`;
  };

  while (tick < maxTicks && Date.now() - startWall < durationMs) {
    if (opts.signal?.aborted) {
      break;
    }
    tick += 1;
    const now = Date.now();
    pruneLootSkips(now);
    state = await bot.getState();
    let action = "idle";

    try {
      if (bot.needsHeal(state, healThreshold)) {
        // Mode A has no useItem yet — stay alive by pausing combat and prioritizing loot.
        const drop = nearestDrop(state, { skipObjectIds: skipSet() });
        if (drop) {
          const result = await tryLoot(drop.objectId);
          if (result.ok) {
            loots += 1;
            action = `heal-pause:loot#${drop.objectId}`;
          } else {
            action = `heal-pause:loot-skip (${result.error})`;
            await sleep(Math.max(tickMs, 400));
          }
        } else {
          action = `heal-pause:hp=${state.player.hp}/${state.player.maxHp} (${(hpRatio(state) * 100).toFixed(0)}%)`;
          await sleep(Math.max(tickMs, 400));
        }
      } else {
        const drop = nearestDrop(state, { skipObjectIds: skipSet() });
        const mob = nearestMob(state);

        if (drop) {
          const result = await tryLoot(drop.objectId);
          if (result.ok) {
            loots += 1;
            action = `loot#${drop.objectId}`;
          } else if (mob) {
            // Prefer kill when loot fails — avoid loot-spam loops on locked/too-far drops.
            action = `loot-skip→${await tryKill(mob.objectId, mob.name)} (${result.error})`;
          } else {
            action = `loot-skip (${result.error})`;
          }
        } else if (mob) {
          action = await tryKill(mob.objectId, mob.name);
        } else {
          // No targets — small wander so live maps can repopulate in view.
          const wanderX = state.player.x + (tick % 2 === 0 ? 40 : -40);
          await bot.navigateTo(wanderX, state.player.y, { timeoutMs: 2_000 }).catch(() => undefined);
          action = "wander:no-targets";
        }
      }
    } catch (err) {
      action = `error:${err instanceof Error ? err.message : String(err)}`;
    }

    state = await bot.getState();
    const summary: FarmTickSummary = {
      tick,
      action,
      player: {
        hp: state.player.hp,
        maxHp: state.player.maxHp,
        mesos: state.player.mesos,
        x: state.player.x,
        y: state.player.y,
        mapId: state.player.mapId,
      },
      mobs: state.mobs.length,
      drops: state.drops.length,
      kills,
      loots,
      mode: state.mode,
    };
    summaries.push(summary);
    opts.onTick?.(summary);

    if (tickMs > 0) {
      await sleep(tickMs);
    }
  }

  state = await bot.getState();
  return {
    ticks: tick,
    kills,
    loots,
    startMesos,
    endMesos: state.player.mesos,
    mesoDelta: state.player.mesos - startMesos,
    final: state,
    summaries,
  };
}

export async function attachFarmSession(
  sdk: MapleSdk,
  opts: { attach?: string; demo?: boolean } = {},
): Promise<{ mode: string; character: string }> {
  if (opts.attach) {
    const res = await sdk.attach(opts.attach);
    return { mode: res.mode, character: res.character };
  }
  const res = await sdk.demo();
  return { mode: res.mode, character: res.character };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export type { Bot };
