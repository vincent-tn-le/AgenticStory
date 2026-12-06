import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { connect } from "../src/connect.js";
import { startMockControlPlane, type MockPlane } from "../src/mock-control-plane.js";
import type { MapleSdk } from "../src/client.js";

describe("Mode A maple-sdk smoke (mock control-plane)", () => {
  let plane: MockPlane;
  let sdk: MapleSdk;

  before(async () => {
    plane = await startMockControlPlane(0);
    sdk = await connect({ url: plane.url });
  });

  after(async () => {
    await sdk.detach().catch(() => undefined);
    await plane.close();
  });

  it("connects and pings via health", async () => {
    const health = await sdk.health();
    assert.equal(health.ok, true);
    assert.equal(health.service, "mode-a");
  });

  it("demo session → getState → move → attack → loot → inventory", async () => {
    const demo = await sdk.demo();
    assert.ok(demo.token);
    assert.equal(demo.mode, "demo");

    let state = await sdk.getState();
    assert.equal(state.mode, "demo");
    assert.equal(state.player.name, "DemoAgent");
    assert.ok(state.mobs.length >= 1);

    const targetX = state.player.x + 55;
    const moved = await sdk.move(targetX, state.player.y);
    assert.equal(moved.ok, true);
    assert.equal(moved.x, targetX);

    state = await sdk.getState();
    assert.equal(state.player.x, targetX);

    const mob = state.mobs[0]!;
    const atk = await sdk.attack({ objectId: mob.objectId, damage: 9999 });
    assert.equal(atk.ok, true);
    assert.equal(atk.hpAfter, 0);

    state = await sdk.waitForCondition((s) => s.drops.length > 0, { timeoutMs: 2000 });
    const drop = state.drops[0]!;
    const beforeMesos = state.player.mesos;
    await sdk.move(drop.x, drop.y);
    const loot = await sdk.loot({ objectId: drop.objectId });
    assert.equal(loot.ok, true);
    assert.equal(atk.visible, true);

    state = await sdk.getState();
    assert.ok(state.player.mesos >= beforeMesos);

    const inv = await sdk.inventory();
    assert.ok(inv.tabs);

    const helpers = await sdk.loginHelpers();
    assert.ok(helpers.defaultGm);
  });
});
