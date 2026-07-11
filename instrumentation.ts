export async function register() {
  // Keep Node-only dependencies out of the Edge instrumentation bundle. This
  // is the runtime-specific structure Next recommends for instrumentation.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNodeInstrumentation } = await import("./instrumentation-node");
    await registerNodeInstrumentation();
  }
}
