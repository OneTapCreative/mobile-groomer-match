import {readFileSync as read, mkdirSync, writeFileSync as write, rmSync,copyFileSync as copy} from 'node:fs';
import assert from 'node:assert/strict';
const source = f=>read('worker/'+f,'utf8');
const origin=source('engine.js').match(/const APP_ORIGIN='(https:\/\/[a-z0-9.-]+)'/)[1];
const cities=JSON.parse(source('index.js').match(/const CITIES=(\[.*?\]);/)[1].replaceAll("'",'"')).filter(c=>c!=='Other');
const pages=[...source('growth.js').matchAll(/^ (\w+):\{city:'([^']+)'/gm)].map(([,slug,city])=>[city,slug]);
assert(pages.length && pages.every(([c])=>cities.includes(c)));
const config={origin,cities,pages:Object.fromEntries(pages)};
const opts=cities.map(c=>'<option>'+c+'</option>').join('');
const pricing=source('referrals.js').match(/PLAN_LIMIT=(\d+), INTRO=(\d+), RATES=\{founding:(\d+),standard:(\d+)\}/);
assert(pricing);
const values={ORIGIN:origin,CITIES:opts,COUNT:pricing[1],CREDITS:pricing[2],FOUNDING:pricing[3]/100,STANDARD:pricing[4]/100};
rmSync('public',{force:true,recursive:true});
mkdirSync('public');
for(const page of ['index','join','404']){
 const html=read('web/'+page+'.html','utf8').replace(/__([A-Z]+)__/g,(_,k)=>{assert(Object.hasOwn(values,k));return String(values[k])});
 write('public/'+page+'.html',html);
}
write('public/config.js','export default '+JSON.stringify(config,null,2)+';\n');
mkdirSync('shared',{recursive:true});
write('shared/coverage.js','export const '+['origin','cities'].map(k=>k+'='+JSON.stringify(config[k])).join(',')+';\n');
for(const name of ['style.css','routes.js','paw.svg']) copy('web/'+name,'public/'+name);
copy('worker/grooming.webp','public/grooming.webp');
write('public/robots.txt','User-agent: *\nDisallow: /\n');
console.log('Built public pages for '+cities.length+' cities; no customer or owner records exported.');
