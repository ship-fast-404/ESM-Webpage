/**
 * Runs the HL7 FHIR validator (validator_cli.jar + ndhm.in#6.5.0) over every record of the synthetic library
 * and the additional upload pairs, and stores the reports in lib/server/validator-reports.json.
 *
 * The server answers these records from that file, so library evaluations need no Java at run time (which is
 * what makes serverless hosting possible) and match a live run exactly. Re-run whenever a record changes:
 *     npm run setup:validator && npm run validator:precompute
 * The test suite fails if any library record is missing from the file.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sha256Text } from "@/lib/esm/engine";
import { parseJson } from "@/lib/esm/resource";
import { DatasetService } from "@/lib/server/dataset";
import { Hl7Validator } from "@/lib/server/hl7-validator";
import { getSettings } from "@/lib/server/settings";

const settings = getSettings();
const validator = new Hl7Validator(settings.validatorJar, settings.validatorIg, settings.javaPath, "n/a", 900);
const problem = validator.problem();
if (problem) { console.error(`Cannot precompute: ${problem}`); process.exit(1); }

const texts: string[] = [];
const add = (text: string) => { if (parseJson(text)[1] === null && !texts.includes(text)) texts.push(text); };
const dataset = new DatasetService(settings.datasetDir);
for (const c of dataset.catalogue().cases) {
  add(dataset.read(c.ground_truth_file));
  for (const v of c.variants) add(dataset.read(v.file));
}
const extra = path.join(settings.datasetDir, "additional_emrs");
for (const folder of readdirSync(extra, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const file of readdirSync(path.join(extra, folder.name)).filter((f) => f.endsWith(".json"))) add(readFileSync(path.join(extra, folder.name, file), "utf8"));
}

const banner = spawnSync(validator.java, ["-jar", settings.validatorJar], { encoding: "utf8", timeout: 120_000 });
const version = /Version (\d+\.\d+\.\d+)/.exec(`${banner.stdout}${banner.stderr}`)?.[1] ?? "unknown";

async function main() {
  console.log(`Validating ${texts.length} records with validator_cli ${version} …`);
  const reports = await validator.validateMany(texts);
  const out: Record<string, unknown> = {};
  texts.forEach((text, i) => { const { cached: _cached, ...report } = reports[i]; out[sha256Text(text)] = report; });
  const file = path.join(process.cwd(), "lib/server/validator-reports.json");
  writeFileSync(file, JSON.stringify({ description: validator.description, validator_version: version, reports: out }) + "\n");
  console.log(`Wrote ${texts.length} reports to ${path.relative(process.cwd(), file)}`);
}

void main();
