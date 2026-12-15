/** Runs once when the Next.js server starts: validate the synthetic library in the background. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.ESM_ENVIRONMENT === "test") return;
  const { warmValidator } = await import("./lib/server/api");
  void warmValidator();
}
