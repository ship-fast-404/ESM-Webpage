/** Read-only access to the synthetic case library (synthetic_dataset/catalogue.json). */
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Unknown case or variant (message is safe to show). */
export class DatasetError extends Error {}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Catalogue = { notice?: string; cases: any[] };

export class DatasetService {
  readonly root: string;
  constructor(root: string) { this.root = path.resolve(root); }

  catalogue(): Catalogue {
    const file = path.join(this.root, "catalogue.json");
    if (!existsSync(file)) return { cases: [], notice: "No synthetic dataset has been built yet." };
    return JSON.parse(readFileSync(file, "utf8"));
  }

  read(relative: string): string {
    const file = path.resolve(this.root, relative);
    const inside = file.startsWith(this.root + path.sep);
    if (!inside || !existsSync(file) || !statSync(file).isFile()) throw new DatasetError("Record file is not available.");   // no path traversal
    return readFileSync(file, "utf8");
  }

  listCases() {
    const catalogue = this.catalogue();
    const cases = (catalogue.cases ?? []).map((c) => {
      const { ground_truth_file: _hidden, ...rest } = c;
      return { ...rest, variants: c.variants.map(({ file: _file, ...variant }: any) => variant) };
    });
    const categories = [...new Set<string>(cases.flatMap((c: any) => c.variants.map((v: any) => v.perturbation_category)))].sort();
    return { notice: catalogue.notice ?? "", cases, perturbation_categories: categories };
  }

  getCase(caseId: string): any {
    const found = (this.catalogue().cases ?? []).find((c) => c.case_id === caseId);
    if (!found) throw new DatasetError(`Unknown case '${caseId}'.`);
    return found;
  }

  getVariant(caseId: string, variantId: string): [any, any] {
    const found = this.getCase(caseId);
    const variant = found.variants.find((v: any) => v.variant_id === variantId);
    if (!variant) throw new DatasetError(`Unknown variant '${variantId}' for case '${caseId}'.`);
    return [found, variant];
  }

  /** Return [case, variant, ground-truth text, generated text]. Text is raw: it may be invalid JSON. */
  loadPair(caseId: string, variantId: string): [any, any, string, string] {
    const [found, variant] = this.getVariant(caseId, variantId);
    return [found, variant, this.read(found.ground_truth_file), this.read(variant.file)];
  }
}
