// Copies the PDF.js worker that matches the installed pdfjs-dist into /public,
// so the viewer loads it from this site (no CDN) and versions can never drift.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
try {
  const pdfjs = dirname(require.resolve("pdfjs-dist/package.json", { paths: [dirname(require.resolve("react-pdf/package.json"))] }));
  const source = join(pdfjs, "build", "pdf.worker.min.mjs");
  if (!existsSync(source)) throw new Error("worker not found at " + source);
  mkdirSync(join(root, "public"), { recursive: true });
  copyFileSync(source, join(root, "public", "pdf.worker.min.mjs"));
  console.log("PDF.js worker copied to public/pdf.worker.min.mjs");
} catch (error) {
  console.warn("Could not copy the PDF.js worker:", error.message);
}
