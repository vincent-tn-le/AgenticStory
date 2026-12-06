/**
 * Smoke against a live or mock Mode A plane.
 *   npx tsx src/smoke-cli.ts --url http://127.0.0.1:8765
 *   npx tsx src/smoke-cli.ts --mock
 */
import { connect } from "./connect.js";
import { startMockControlPlane } from "./mock-control-plane.js";

async function main() {
  const args = process.argv.slice(2);
  const mock = args.includes("--mock");
  const urlIdx = args.indexOf("--url");
  let url = urlIdx >= 0 ? args[urlIdx + 1] : "http://127.0.0.1:8765";
  let closer: (() => Promise<void>) | null = null;

  if (mock) {
    const plane = await startMockControlPlane(0);
    url = plane.url;
    closer = () => plane.close();
    console.log(`started mock at ${url}`);
  }

  try {
    const sdk = await connect({ url });
    console.log("health ok", await sdk.health());
    console.log("login.helpers", await sdk.loginHelpers());

    const attachNameIdx = args.indexOf("--attach");
    if (attachNameIdx >= 0) {
      const name = args[attachNameIdx + 1];
      console.log("attach", await sdk.attach(name));
    } else {
      console.log("demo", await sdk.demo());
    }

    let state = await sdk.getState();
    console.log("state.player", state.player);
    console.log("mobs", state.mobs.length, "drops", state.drops.length);

    const moved = await sdk.move(state.player.x + 40, state.player.y);
    console.log("move", moved);

    if (state.mobs[0]) {
      const atk = await sdk.attack({ objectId: state.mobs[0].objectId, damage: 9999 });
      console.log("attack", atk);
    }

    state = await sdk.getState();
    if (state.drops[0]) {
      const drop = state.drops[0];
      await sdk.move(drop.x, drop.y);
      console.log("loot", await sdk.loot({ objectId: drop.objectId }));
    }

    console.log("inventory", await sdk.inventory());
    state = await sdk.getState();
    console.log("final mesos", state.player.mesos, "mode", state.mode);
    await sdk.detach();
    console.log("smoke ok");
  } finally {
    if (closer) {
      await closer();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
