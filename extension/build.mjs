import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('extension/dist',{recursive:true});
await build({entryPoints:['extension/content.ts','extension/popup.ts','extension/inspect.ts'],outdir:'extension/dist',bundle:true,format:'iife',target:'chrome120'});
for(const file of ['manifest.json','popup.html'])await copyFile('extension/'+file,'extension/dist/'+file);
