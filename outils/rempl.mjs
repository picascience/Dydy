// node outils/rempl.mjs fichier <<< JSON [[ancien,nouveau],...]
import fs from 'node:fs';const f=process.argv[2];let s=fs.readFileSync(f,'utf8');const L=(new Function('return '+fs.readFileSync(0,'utf8')))();
for(const[a,b]of L){const n=s.split(a).length-1;if(n!==1){console.log('ECHEC',n,'x',a.slice(0,90));continue}s=s.replace(a,()=>b)}fs.writeFileSync(f,s);
