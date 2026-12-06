import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createBot, nearestMob } from "../src/bot.js";
import { connect } from "../src/connect.js";
import { runFarmLoop } from "../src/farm-loop.js";
import { startMockControlPlane, type MockPlane } from "../src/mock-control-plane.js";
import type { MapleSdk } from "../src/client.js";

describe("solo farm loop (mock)", () => {
  let plane: MockPlane;
  let sdk: MapleSdk;

  before(async () => {
    plane = await startMockControlPlane(0);
    sdk = await connect({ url: plane.url });
    await sdk.demo();
  });

  after(async () => {
    await sdk.detach().catch(() => undefined);
    await plane.close();
  });

  it("bot.navigateTo reaches a point", async () => {
    const bot = createBot(sdk);
    const state = await bot.getState();
    const targetX = state.player.x + 80;
    const moved = await bot.navigateTo(targetX, state.player.y);
    assert.equal(moved.ok, true);
    const after = await bot.getState();
    assert.equal(after.player.x, targetX);
  });

  it("bot.killMob + lootItem clears a snail and picks meso", async () => {
    const bot = createBot(sdk);
    let state = await bot.getState();
    const mob = nearestMob(state);
    assert.ok(mob, "expected a demo mob");
    const beforeMesos = state.player.mesos;
    const { attacks } = await bot.killMob({ objectId: mob.objectId, damage: 9999 });
    assert.ok(attacks.some((a) => a.ok && a.hpAfter === 0));
    state = await sdk.waitForCondition((s) => s.drops.length > 0, { timeoutMs: 2000 });
    const { loot, final } = await bot.lootItem();
    assert.equal(loot.ok, true);
    assert.ok(final.player.mesos >= beforeMesos);
  });

  it("runFarmLoop racks kills and loots over many ticks", async () => {
    // Fresh demo session so respawns + HP drain are clean
    await sdk.detach().catch(() => undefined);
    await sdk.demo();

    const result = await runFarmLoop(sdk, {
      ticks: 20,
      tickMs: 50,
      damage: 9999,
    });

    assert.ok(result.ticks >= 15, `expected many ticks, got ${result.ticks}`);
    assert.ok(result.kills >= 3, `expected several kills, got ${result.kills}`);
    assert.ok(result.loots >= 2, `expected loots, got ${result.loots}`);
    assert.ok(result.mesoDelta > 0, `expected meso gain, got ${result.mesoDelta}`);
    assert.ok(result.summaries.some((s) => s.action.startsWith("kill") || s.action.includes("kill#")));
  });

  it("rejects out-of-range loot (no vac) then loots after approach", async () => {
    await sdk.detach().catch(() => undefined);
    await sdk.demo();

    const bot = createBot(sdk);
    let state = await bot.getState();
    const mob = nearestMob(state);
    assert.ok(mob);
    await bot.killMob({ objectId: mob.objectId, damage: 9999, swingPauseMs: 0 });
    state = await sdk.waitForCondition((s) => s.drops.length > 0, { timeoutMs: 2000 });
    const drop = state.drops[0]!;
    await sdk.move(drop.x + 500, drop.y);

    const far = await sdk.loot({ objectId: drop.objectId });
    assert.equal(far.ok, false);
    assert.equal(far.error, "too_far");

    const { loot } = await bot.lootItem({ objectId: drop.objectId });
    assert.equal(loot.ok, true);
  });
});
