// Copies browser builds of front-end libraries into public/vendor (no build step).
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/vendor", { recursive: true });
const files = [
  ["node_modules/chart.js/dist/chart.umd.min.js", "public/vendor/chart.umd.min.js"],
  ["node_modules/client-zip/index.js", "public/vendor/client-zip.js"],
  ["node_modules/exifr/dist/lite.esm.mjs", "public/vendor/exifr-lite.js"],
];
for (const [from, to] of files) copyFileSync(from, to);
console.log("vendored", files.length, "files");
