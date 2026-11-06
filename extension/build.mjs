import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('extension/dist',{recursive:true});
await build({entryPoints:['extension/content.ts','extension/popup.ts','extension/background.ts','extension/onboarding.ts'],outdir:'extension/dist',bundle:true,format:'iife',target:'chrome120',loader:{'.css':'text'}});
for(const file of ['manifest.json','popup.html','popup.css','onboarding.html','onboarding.css'])await copyFile('extension/'+file,'extension/dist/'+file);
await copyFile('shared/design.css','extension/dist/design.css');
