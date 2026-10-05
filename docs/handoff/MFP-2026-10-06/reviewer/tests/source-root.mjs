import {execFileSync} from 'node:child_process';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const selected=process.env.MFP_REVIEW_SOURCE;
if(!selected)throw new Error('Set MFP_REVIEW_SOURCE to the isolated source checkout to review.');
export const sourcePath=resolve(selected);
export const root=pathToFileURL(sourcePath+sep);
export const sourceSha=execFileSync('git',['-C',sourcePath,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(process.env.MFP_REVIEW_EXPECTED_SHA&&sourceSha!==process.env.MFP_REVIEW_EXPECTED_SHA)
 throw new Error('Source SHA differs from MFP_REVIEW_EXPECTED_SHA: '+sourceSha);
