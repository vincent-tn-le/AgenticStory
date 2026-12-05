import { startMockControlPlane } from "./mock-control-plane.js";

const port = Number(process.argv[2] ?? 8765);
const plane = await startMockControlPlane(port);
console.log(`Mode A mock listening on ${plane.url}/rpc`);
console.log(`Health: ${plane.url}/health`);
