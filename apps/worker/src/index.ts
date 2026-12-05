import { loadWorkerEnv } from "./env";

// Environment must be loaded before Prisma (inside the worker module) is
// imported, so the dynamic import below stays after loadWorkerEnv().
const env = loadWorkerEnv();
const { runWorker } = await import("./main");

await runWorker(env);
