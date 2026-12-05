// Service-owner enrollment. Tokens are written only to private files, never stdout.
import { randomBytes, createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const [id, scope, service, directory = "data/cloud"] = process.argv.slice(2);
if (
  !id ||
  !/^[A-Za-z0-9_-]{1,64}$/.test(id) ||
  !["read", "write"].includes(scope)
)
  throw Error(
    "Använd: node cloud/create-member.mjs MEDLEM read|write HTTPS_TJÄNST [privat mapp]",
  );
const url = new URL(service);
if (
  url.protocol !== "https:" ||
  url.username ||
  url.password ||
  url.pathname !== "/" ||
  url.search ||
  url.hash
)
  throw Error("Ange tjänstens HTTPS-ursprung");
const token = randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
await mkdir(directory, { recursive: true });
const sql = resolve(directory, id + ".member.sql"),
  connection = resolve(directory, id + ".connection.json");
await writeFile(
  connection,
  JSON.stringify({ service_url: url.origin, token, scope }, null, 2) + "\n",
  { flag: "wx", mode: 0o600 },
);
await writeFile(
  sql,
  `INSERT INTO members(id,token_hash,can_write) VALUES('${id}','${hash}',${scope === "write" ? 1 : 0});\n`,
  { flag: "wx", mode: 0o600 },
);
console.log(JSON.stringify({ member: id, scope, sql, connection }));
