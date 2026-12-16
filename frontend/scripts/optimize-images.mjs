// Writes the web versions of the header logos and the slideshow images (WebP, sized for display) from the
// originals in assets/source/. Re-run after replacing an original:  npm run images:optimize
// Uses the local Chrome (the same one the browser tests use; set CHROME_PATH if not on macOS).
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "assets/source");
const jobs = [
  // Logos are shown 44–48 px tall; 3× that stays sharp on high-density screens.
  ...readdirSync(path.join(source, "logos")).map((file) => ({ file: `logos/${file}`, out: `logos/${file.replace(/\.\w+$/, "").toLowerCase().replace(/_logo$/, "")}.webp`, height: 144, quality: 0.92 })),
  // Slides are shown at most about 1100 px wide; 1600 × 900 keeps them crisp on high-density screens.
  ...readdirSync(path.join(source, "slides")).filter((f) => f.endsWith(".jpg")).map((file) => ({ file: `slides/${file}`, out: `slides/${file.replace(".jpg", ".webp")}`, width: 1600, quality: 0.8 })),
];

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const page = await browser.newPage();
for (const job of jobs) {
  const input = path.join(source, job.file);
  const mime = job.file.endsWith(".svg") ? "image/svg+xml" : job.file.endsWith(".png") ? "image/png" : "image/jpeg";
  const dataUrl = `data:${mime};base64,${readFileSync(input).toString("base64")}`;
  const webp = await page.evaluate(async ({ dataUrl, height, width, quality }) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const scale = height ? height / image.naturalHeight : width / image.naturalWidth;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL("image/webp", quality).split(",")[1], w: canvas.width, h: canvas.height };
  }, { dataUrl, height: job.height, width: job.width, quality: job.quality });
  const output = path.join(root, "public/images", job.out);
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, Buffer.from(webp.data, "base64"));
  console.log(`${job.file} (${Math.round(statSync(input).size / 1024)} kB) → ${job.out} ${webp.w}×${webp.h} (${Math.round(statSync(output).size / 1024)} kB)`);
}
await browser.close();
