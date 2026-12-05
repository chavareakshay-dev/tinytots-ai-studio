/**
 * Next.js instrumentation entry. The worker imports Node built-ins, so the
 * actual implementation lives in a separate module that is only loaded for the
 * Node runtime. This guard is the pattern Next documents for dual-runtime
 * instrumentation and keeps the Edge compilation from bundling `node:*`.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNodeInstrumentation } = await import("./instrumentation-node");
    await registerNodeInstrumentation();
  }
}
