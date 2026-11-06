// Run manually by the service owner. It prints a new member token once; never commit it.
import {randomBytes,createHash} from 'node:crypto';import {mkdir,writeFile} from 'node:fs/promises';import {dirname} from 'node:path';
const [id,scope='read',output='work/shared.member.sql']=process.argv.slice(2);
if(!id||!/^[A-Za-z0-9_-]{1,64}$/.test(id)||!['read','write'].includes(scope))throw Error('Använd: node cloud/create-member.mjs MEDLEMS_ID read|write [SQL-fil]');
const token=randomBytes(32).toString('base64url');const hash=createHash('sha256').update(token).digest('hex');await mkdir(dirname(output),{recursive:true});await writeFile(output,`INSERT INTO members(id,token_hash,can_write) VALUES('${id}','${hash}',${scope==='write'?1:0});\n`,{flag:'wx',mode:0o600});
console.log('Medlemstoken (spara lokalt; dela inte i Git eller chatt): '+token);console.log('SQL-filen innehåller endast tokenhash och medlemsbehörighet: '+output);
