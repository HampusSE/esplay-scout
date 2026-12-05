import { build } from "esbuild";
import { mkdir, copyFile, rm } from "node:fs/promises";
import { resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const outdir = resolve(root, "extension/dist");
if (
  dirname(outdir) !== resolve(root, "extension") ||
  basename(outdir) !== "dist"
)
  throw Error("Unsafe build destination");
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await build({
  entryPoints: [
    "extension/content.ts",
    "extension/popup.ts",
    "extension/background.ts",
    "extension/onboarding.ts",
    "extension/dashboard.ts",
  ],
  outdir,
  bundle: true,
  format: "iife",
  target: "chrome120",
  loader: { ".css": "text" },
});
for (const file of [
  "manifest.json",
  "popup.html",
  "popup.css",
  "onboarding.html",
  "onboarding.css",
  "dashboard.html",
  "dashboard.css",
])
  await copyFile("extension/" + file, outdir + "/" + file);
await copyFile("shared/design.css", outdir + "/design.css");
await copyFile("LICENSE", outdir + "/LICENSE");
await mkdir(outdir + "/icons");
for (const size of [16, 32, 48, 128])
  await copyFile(
    `extension/icons/icon${size}.png`,
    `${outdir}/icons/icon${size}.png`,
  );
