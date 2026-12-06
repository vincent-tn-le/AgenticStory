/**
 * Solo farm CLI — one bot, overnight-style loop.
 *
 * Dry-run (no Windows / no Cosmic):
 *   npm run farm -- --mock --ticks 30
 *
 * Headless Mode A demo on Cosmic (no Maple client):
 *   npm run farm -- --url http://127.0.0.1:8765 --ticks 50
 *
 * Live character (Cosmic-client logged in) — visible move + Ctrl/basic attack:
 *   npm run farm -- --url http://127.0.0.1:8765 --attach Admin --duration 3600
 *   (omit --damage on live so Mode A rolls real WATK swings)
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./connect.js";
import { attachFarmSession, runFarmLoop } from "./farm-loop.js";
import { startMockControlPlane } from "./mock-control-plane.js";

function argValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function knowledgeDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // src/ during tsx; dist/ after build — knowledge lives next to package root
  const candidates = [
    join(here, "..", "knowledge"),
    join(here, "knowledge"),
    join(process.cwd(), "knowledge"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0]!;
}

function printKnowledgeStub() {
  const dir = knowledgeDir();
  const starter = join(dir, "starter-henesys.md");
  if (!existsSync(starter)) {
    console.log(`(knowledge stub missing at ${starter})`);
    return;
  }
  const text = readFileSync(starter, "utf8").trim();
  console.log("--- knowledge: starter-henesys ---");
  console.log(text.split("\n").slice(0, 24).join("\n"));
  console.log("---");
}

async function main() {
  const args = process.argv.slice(2);
  const mock = args.includes("--mock");
  const quiet = args.includes("--quiet");
  const urlArg = argValue(args, "--url");
  const attach = argValue(args, "--attach");
  const ticksArg = argValue(args, "--ticks");
  const durationArg = argValue(args, "--duration");
  const tickMsArg = argValue(args, "--tick-ms");
  const damageArg = argValue(args, "--damage");
  const approachArg = argValue(args, "--approach");

  let url = urlArg ?? "http://127.0.0.1:8765";
  let closer: (() => Promise<void>) | null = null;

  if (mock) {
    const plane = await startMockControlPlane(0);
    url = plane.url;
    closer = () => plane.close();
    console.log(`mock control-plane ${url}`);
  }

  const ticks = ticksArg != null ? Number(ticksArg) : durationArg != null ? undefined : 25;
  const durationMs = durationArg != null ? Number(durationArg) * 1000 : undefined;

  try {
    if (!args.includes("--no-knowledge")) {
      printKnowledgeStub();
    }

    const sdk = await connect({ url });
    console.log("health", await sdk.health());

    const session = await attachFarmSession(sdk, {
      attach,
      demo: !attach,
    });
    console.log(`session mode=${session.mode} character=${session.character}`);

    const start = await sdk.getState();
    console.log(
      `start map=${start.player.mapId} hp=${start.player.hp}/${start.player.maxHp} mesos=${start.player.mesos} mobs=${start.mobs.length}`,
    );

    // Live attach: omit damage so Cosmic rolls Ctrl/basic WATK. Mock/demo defaults to 1000 for fast ticks.
    const damage =
      damageArg != null
        ? Number(damageArg)
        : attach
          ? undefined
          : 1000;

    const result = await runFarmLoop(sdk, {
      ticks,
      durationMs,
      tickMs: tickMsArg != null ? Number(tickMsArg) : 200,
      damage,
      approachDist: approachArg != null ? Number(approachArg) : 40,
      onTick: quiet
        ? undefined
        : (s) => {
            console.log(
              `[${s.tick}] ${s.action} | hp=${s.player.hp}/${s.player.maxHp} meso=${s.player.mesos} mobs=${s.mobs} drops=${s.drops} kills=${s.kills} loots=${s.loots}`,
            );
          },
    });

    console.log(
      `farm done ticks=${result.ticks} kills=${result.kills} loots=${result.loots} mesoΔ=${result.mesoDelta} (${result.startMesos}→${result.endMesos})`,
    );
    await sdk.detach();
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
