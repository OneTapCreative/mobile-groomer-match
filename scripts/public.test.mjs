import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {coverage} from '../shared/handler.js';
import cfg from '../public/config.js';
import {destination,message} from '../public/routes.js';
const read=k=>readFileSync('public/'+k,'utf8');
const html=read('index.html'),join=read('join.html');
test('public directory has only expected assets; no internal dashboards or seeds',()=>{
 assert.deepEqual(readdirSync('public').sort(),['404.html','config.js','grooming.webp','index.html','join.html','paw.svg','robots.txt','routes.js','style.css']);
 assert.match(cfg.origin,/^https:\/\/mobile-groomer-match\.[a-z0-9-]+\.chatgpt\.site$/);
 for(const file of ['index.html','404.html','join.html']){
  const page=read(file);
  assert(!/__[A-Z_]+__|@gmail|owner@example|\/api\/admin|\/mcp|<iframe|<script>|<input|<textarea/.test(page));
  for (const [_,url] of page.matchAll(/(?:src|href|action)="([^"]+)"/g)){
   if(url.startsWith('#')) assert(page.includes('id="'+url.slice(1)+'"'));
   else if(url.startsWith('/')) assert(url==='/'||url==='/join'||readdirSync('public').includes(url.slice(1)));
   else assert.equal(new URL(url).origin,cfg.origin);
  }
 }
 assert(join.includes('$15')&&join.includes('$20')&&join.includes('first 3')&&join.includes('First 10'));
 assert.match(join,/\/join#application/);assert.match(html,/#request/);
 assert(!html.includes('type="email"'));assert(!join.includes('type="email"'));
});
test('all service cities, five city forms, invalid city fallback, no personal or token forwarding',()=>{
 assert.equal(cfg.cities.length,10);assert.equal(Object.keys(cfg.pages).length,5);
 for(const name of cfg.cities){
  assert(html.includes('<option>'+name+'</option>'));
  const d=new URL(destination(name,'?utm_campaign=route_1&utm_source=Instagram&email=user@example.org&token=private'));
  assert.equal(d.pathname,cfg.pages[name]?'/mobile-grooming/'+cfg.pages[name]:'/');
  assert.equal(d.origin,cfg.origin);assert.equal(d.search,'?utm_source=instagram&utm_campaign=route_1');assert.equal(d.hash,'#request');
 }
 for(const x of ['Other','constructor','https://evil.example','//not-a-city','__proto__','']){
  const d=new URL(destination(x,'?utm_source=owner%40example.org&utm_campaign=hi%20bob&next=evil'));
  assert.equal(d.origin,cfg.origin);assert.equal(d.pathname,'/');assert.equal(d.search,'?utm_source=referral&utm_campaign=local_match');
 }
 assert.equal(new URL(destination('','?utm_source=fb','/join')).pathname,'/join');
 assert.match(message('Stockton',[]),/waitlist/);assert.match(message('Lodi',['Lodi']),/still need confirmation/);
 assert.match(message('Modesto',null),/next page/);assert.match(message('Other',[]),/Other/);
});
test('availability uses only the fixed public read endpoint and whitelisted city names',async()=>{
 const req=new Request('https://preview.example/api/coverage?token=never',{headers:{Cookie:'secret','oai-authenticated-user-id':'spoof'}});
 const res=await coverage(req,async (url,opts)=>{
  assert.equal(url,cfg.origin+'/api/coverage');assert.deepEqual(opts.headers,{Accept:'application/json'});assert.equal(opts.redirect,'error');
  return Response.json({cities:['Stockton','Stockton','Fake City','Other'],private:'hidden'});
 });
 assert.equal(res.status,200);assert.deepEqual(await res.json(),{cities:['Stockton']});
 assert.equal((await coverage(new Request(req.url,{method:'POST'}),()=>assert.fail())).status,405);
 for(const fake of [()=>Response.json({cities:[null]}),()=>new Response('login'),()=>{throw Error('not reachable')}]){
  const r=await coverage(req,fake);assert.equal(r.status,503);assert.deepEqual(await r.json(),{cities:null});
 }
});

test('app handoff paths exist on the linked application in the isolated build', async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const local=new DatabaseSync(':memory:');
 const {default:app}=await import('../dist/server/index.js');
 for(const sql of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())local.exec(readFileSync('drizzle/'+sql,'utf8'));
 const DB={prepare(q){return {bind(...p){return {first:async()=>local.prepare(q).get(...p),all:async()=>({results:local.prepare(q).all(...p)})}}}}};
 try{
  for(const city of cfg.cities){
   const rsp=await app.fetch(new Request(destination(city)),{DB});assert.equal(rsp.status,200);
   const body=await rsp.text();assert.match(body,/id="request"/);
   if(cfg.pages[city])assert(body.includes('<option selected>'+city+'</option>'));
  }
  const application=await app.fetch(new Request(destination('','','/join')),{DB});
  assert.equal(application.status,200);assert.match(await application.text(),/id="application"/);
  for(const route of ['/partner','/privacy','/api/coverage'])assert.equal((await app.fetch(new Request(cfg.origin+route),{DB})).status,200);
  for(const route of ['/growth','/dashboard','/api/admin/growth/month'])assert.equal((await app.fetch(new Request(cfg.origin+route),{DB})).status,403);
 } finally{local.close()}
});
