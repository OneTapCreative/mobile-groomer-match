// Only the existing public aggregate. No forwarding of cookies, headers, IPs, query strings, or bodies.
import {origin, cities} from './coverage.js';
export async function coverage(request,send=fetch){
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 if(request.method!=='GET')return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
 try{
  const res=await send(origin+'/api/coverage',{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(3000)});
  if(res.ok && res.headers.get('content-type')?.includes('application/json')){
   const data=await res.json();
   if(Array.isArray(data?.cities)&&data.cities.every(c=>typeof c==='string')){
     return new Response(JSON.stringify({cities:cities.filter(c=>data.cities.includes(c))}),{headers});
   }
  }
 } catch {}
 return new Response('{"cities":null}',{status:503,headers});
}
