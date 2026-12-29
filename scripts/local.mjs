import {createServer} from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {coverage} from '../shared/handler.js';
const port=Number(process.env.PORT||4174);
const origin='http://127.0.0.1:'+port;
const mime={html:'text/html',webp:'image/webp',js:'text/javascript',css:'text/css',svg:'image/svg+xml',txt:'text/plain'};
createServer(async(req,res)=>{
 const path=new URL(req.url,origin).pathname;
 if(path==='/api/coverage'){
  const result=await coverage(new Request(origin+path,{method:req.method}),async()=>new Response(null,{status:503}));
  res.writeHead(result.status,Object.fromEntries(result.headers));return res.end(await result.text())
 }
 let file=path==='/'?'index.html':path==='/join'||path==='/join/'?'join.html':path.slice(1);
 const missing=!/^[a-z0-9.-]+\.[a-z]+$/.test(file)||!existsSync('public/'+file);
 if(missing)file='404.html';
 res.writeHead(missing?404:200,{'Content-Type':mime[file.split('.').pop()]||'application/octet-stream'});
 res.end(readFileSync('public/'+file));
}).listen(port,'127.0.0.1',()=>console.log('Public preview (coverage offline): '+origin));
