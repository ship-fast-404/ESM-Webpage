/**
 * Minimal leveled logger. Callers log ids, hashes, sizes and statuses only - never record content.
 */
import { getSettings } from "./settings";

const LEVELS = { DEBUG: 10, INFO: 20, WARNING: 30, ERROR: 40 } as const;
type Level = keyof typeof LEVELS;

function emit(level: Level, name: string, message: string): void {
  const threshold = LEVELS[getSettings().logLevel as Level] ?? LEVELS.INFO;
  if (LEVELS[level] < threshold) return;
  const line = `${new Date().toISOString()} ${level} ${name}: ${message}`;
  (level === "ERROR" ? console.error : level === "WARNING" ? console.warn : console.log)(line);
}

export const logger = (name: string) => ({
  debug: (message: string) => emit("DEBUG", name, message),
  info: (message: string) => emit("INFO", name, message),
  warning: (message: string) => emit("WARNING", name, message),
  error: (message: string) => emit("ERROR", name, message),
});
