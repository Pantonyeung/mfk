import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
export function outputPath(name){
 const folder=resolve(process.env.MFP_REVIEW_OUTPUT||'.reviewer-local-results');
 mkdirSync(folder,{recursive:true});return resolve(folder,name);
}
