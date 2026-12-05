// Operator tool. The secret is written to ignored private files, never stdout.
import { randomBytes, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const [id] = process.argv.slice(2);
if (!/^[A-Za-z0-9_-]{1,64}$/.test(id || ""))
  throw Error("Ange ett separat inbjudnings-ID");
const directory = resolve("data/cloud");
await mkdir(directory, { recursive: true });
const code = randomBytes(16).toString("hex").toUpperCase();
const hash = createHash("sha256").update(code).digest("hex");
const expires = Math.floor(Date.now() / 1000) + 7 * 86400;
await writeFile(
  resolve(directory, id + ".invite.txt"),
  code.match(/.{4}/g).join("-") + "\n",
  { flag: "wx", mode: 0o600 },
);
await writeFile(
  resolve(directory, id + ".member.sql"),
  `INSERT INTO access_invites(code_hash,expires_at) VALUES('${hash}',${expires});\n`,
  { flag: "wx", mode: 0o600 },
);
console.log(JSON.stringify({ invitation: id, expires_at: expires, directory }));
