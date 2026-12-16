import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The synthetic case library lives beside the app (../synthetic_dataset), so the trace root is the
  // repository root and the files the API reads at run time are listed explicitly. Without this, a
  // serverless deployment (Vercel) ships the route handlers without the records or the PDFs.
  outputFileTracingRoot: path.join(here, ".."),
  turbopack: { root: path.join(here, "..") },
  outputFileTracingIncludes: {
    "/api/datasets/**": ["../synthetic_dataset/catalogue.json", "../synthetic_dataset/ground_truth/*.json", "../synthetic_dataset/generated_variants/**/*.json"],
    "/api/evaluations/**": ["../synthetic_dataset/catalogue.json", "../synthetic_dataset/ground_truth/*.json", "../synthetic_dataset/generated_variants/**/*.json", "./data/validator-reports/*.json"],
    "/api/config": ["./data/validator-reports/_meta.json"],
    "/api/documents": ["./public/documents/*.pdf"],
  },
};

export default nextConfig;
