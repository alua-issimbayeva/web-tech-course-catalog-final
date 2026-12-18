// Runs once when the Next.js server starts (not during the build). The check
// itself lives in a Node.js-only file: process.exit does not exist on the Edge.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
