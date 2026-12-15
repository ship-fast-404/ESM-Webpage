/**
 * Environment-driven server settings (no secrets in code). Read only by route handlers and the
 * instrumentation hook, never by the browser. All variables use the ``ESM_`` prefix.
 */
import path from "node:path";

export type ValidatorMode = "required" | "optional" | "off";

export interface Settings {
  environment: string;
  datasetDir: string;
  documentsDir: string;
  maxUploadBytes: number;               // per record
  rateLimitPerMinute: number;           // per client, public read endpoints
  evaluationRateLimitPerMinute: number;
  strictTerminology: boolean;
  /** HL7 FHIR validator with ndhm.in#6.5.0 (Stage 1a). required = refuse to evaluate if it cannot run;
   *  optional = fall back to the built-in checks with a warning; off = built-in checks only. */
  hl7Validator: ValidatorMode;
  javaPath: string;
  validatorJar: string;
  validatorIg: string;
  validatorTx: string;                  // terminology server; n/a keeps every record on this machine
  validatorTimeoutSeconds: number;
  /** A hosted HL7 validator service (the official validator-wrapper API, e.g. https://validator.fhir.org),
   *  used when validator_cli.jar cannot run on this server (serverless hosting). Empty = never. Records sent
   *  to it leave this server. */
  validatorServiceUrl: string;
  logLevel: string;
}

const APP_ROOT = process.cwd();          // the Next.js project directory (frontend/)

const env = (name: string, fallback: string): string => {
  const value = process.env[`ESM_${name}`];
  return value === undefined || value === "" ? fallback : value;
};
const int = (name: string, fallback: number): number => {
  const parsed = Number.parseInt(env(name, String(fallback)), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const resolve = (p: string) => path.resolve(/*turbopackIgnore: true*/ APP_ROOT, p);

function fromEnv(): Settings {
  const mode = env("HL7_VALIDATOR", "required").toLowerCase();
  return {
    environment: env("ENVIRONMENT", process.env.NODE_ENV === "test" ? "test" : "development"),
    datasetDir: resolve(env("DATASET_DIR", "../synthetic_dataset")),
    documentsDir: resolve(env("DOCUMENTS_DIR", "public/documents")),
    maxUploadBytes: int("MAX_UPLOAD_BYTES", 2_000_000),
    rateLimitPerMinute: int("RATE_LIMIT_PER_MINUTE", 60),
    evaluationRateLimitPerMinute: int("EVALUATION_RATE_LIMIT_PER_MINUTE", 20),
    strictTerminology: ["1", "true", "yes", "on"].includes(env("STRICT_TERMINOLOGY", "false").toLowerCase()),
    hl7Validator: (["required", "optional", "off"].includes(mode) ? mode : "required") as ValidatorMode,
    javaPath: env("JAVA_PATH", ""),
    validatorJar: resolve(env("VALIDATOR_JAR", "vendor/validator_cli.jar")),
    validatorIg: (() => {
      const ig = env("VALIDATOR_IG", "vendor/ndhm.in-6.5.0.tgz");
      return ig.startsWith("ndhm.in") ? ig : resolve(ig);
    })(),
    validatorTx: env("VALIDATOR_TX", "n/a"),
    validatorTimeoutSeconds: int("VALIDATOR_TIMEOUT_SECONDS", 240),
    validatorServiceUrl: env("VALIDATOR_SERVICE_URL", "").replace(/\/+$/, ""),
    logLevel: env("LOG_LEVEL", "INFO").toUpperCase(),
  };
}

const store = globalThis as typeof globalThis & { __esmSettings?: { cached: Settings | null; overrides: Partial<Settings> } };
const state = (store.__esmSettings ??= { cached: null, overrides: {} });

export function getSettings(): Settings {
  state.cached ??= fromEnv();
  return { ...state.cached, ...state.overrides };
}

/** Tests only: change settings for the rest of the process (pass ``{}`` to reset). */
export function overrideSettings(update: Partial<Settings>): void {
  state.overrides = update;
}
