// Generates narrowly scoped SQL for the operator to run with Wrangler.
// A player erasure also prevents future contributions from reintroducing that ID.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
export function administrationSql(action, id) {
  if (action === "revoke-member" && /^[A-Za-z0-9_-]{1,64}$/.test(id))
    return `UPDATE members SET revoked=1 WHERE id='${id}';`;
  if (action === "erase-player" && /^\d{17}$/.test(id))
    return `
 INSERT OR IGNORE INTO excluded_players(player_id) VALUES('${id}');
 UPDATE matches SET restricted=1,observations=(SELECT json_group_array(json(value)) FROM json_each(matches.observations) WHERE json_extract(value,'$.player_id')!='${id}') WHERE id IN (SELECT match_id FROM match_players WHERE player_id='${id}');
 DELETE FROM match_players WHERE player_id='${id}';
 DELETE FROM identities WHERE steam_id='${id}';
 DELETE FROM matches WHERE id NOT IN (SELECT match_id FROM match_players);`;
  throw Error("Använd revoke-member MEDLEM eller erase-player STEAMID64");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [action, id] = process.argv.slice(2);
  const sql = administrationSql(action, id);
  await mkdir("data/cloud", { recursive: true });
  const path = resolve("data/cloud", action + "-" + id + ".member.sql");
  await writeFile(path, sql, { flag: "wx", mode: 0o600 });
  console.log(path);
}
