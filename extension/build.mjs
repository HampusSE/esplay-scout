import { build } from "esbuild";
import { readFile, writeFile, mkdir, copyFile, rm } from "node:fs/promises";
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
await build({
  entryPoints: ["extension/demo-worker.ts"],
  outdir,
  bundle: true,
  format: "esm",
  target: "chrome120",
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

const notices = [
  "cs2parser 3.1.1 | Hubert Walczak | MPL 2.0",
  "Unmodified source: https://github.com/osztenkurden/cs2parser/tree/f0b1934dbff28b5c972f714ce6064b3af595e143",
  "Packaged source: https://registry.npmjs.org/cs2parser/-/cs2parser-3.1.1.tgz",
  await readFile("node_modules/cs2parser/LICENSE", "utf8"),
  await readFile("node_modules/cs2parser/ACKNOWLEDGEMENTS", "utf8"),
  "@bufbuild/protobuf | Copyright 2021-2026 Buf Technologies, Inc. | Apache 2.0 and BSD-3-Clause",
  "https://github.com/bufbuild/protobuf-es",
  await readFile("extension/licenses/Apache-2.0.txt", "utf8"),
  (
    await readFile(
      "node_modules/@bufbuild/protobuf/dist/esm/wire/varint.js",
      "utf8",
    )
  ).split("/**")[0],
  "fzstd | https://github.com/101arrowz/fzstd",
  await readFile("node_modules/fzstd/LICENSE", "utf8"),
];
await writeFile(outdir + "/THIRD-PARTY.txt", notices.join("\n\n"));
