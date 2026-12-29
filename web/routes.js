import cfg from './config.js';
export function destination(city,query='',target='/'){
 const slug=Object.hasOwn(cfg.pages,city)?cfg.pages[city]:null;
 const out=new URL(target==='/join'?'/join':slug?'/mobile-grooming/'+slug:'/',cfg.origin);
 const p=new URLSearchParams(query);
 const tag=(k,fallback)=>{const v=(p.get(k)||'').toLowerCase();return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(v)?v:fallback};
 out.searchParams.set('utm_source',tag('utm_source','referral'));
 out.searchParams.set('utm_campaign',tag('utm_campaign',target==='/join'?'founding_pilot':'local_match'));
 if(tag('utm_medium',''))out.searchParams.set('utm_medium',tag('utm_medium',''));
 out.hash=target==='/join'?'':'request';
 return out.href;
}
export function message(city,cities){
 if(!city)return 'Free to request. You decide whether to book.';
 if(!cfg.cities.includes(city))return 'Select “Other” on the request form to ask about a nearby city.';
 const prep=cfg.pages[city]?'':' Choose '+city+' on the next page.';
 if(!Array.isArray(cities))return 'Availability is checked when you request a match.'+prep;
 return (cities.includes(city)?'A groomer covers '+city+'. Your service and timing still need confirmation.':'No open routes listed in '+city+' right now. You can join the free waitlist.')+prep;
}
if(typeof document!=='undefined'){
 const q=location.search;
 for(const a of document.querySelectorAll('[data-route]')){
  const url=new URL(a.href);
  if(url.origin===cfg.origin){const dst=new URL(destination('',q,'/join'));dst.hash=url.hash;a.href=dst.href}
  else if(url.origin===location.origin&&url.pathname==='/join')a.href='/join'+new URL(destination('',q,'/join')).search;
 }
 const finder=document.querySelector('#finder');
 if(finder){
  const select=document.querySelector('#city'),notice=document.querySelector('#coverage');
  let cities;
  function update(){notice.textContent=message(select.value,cities)}
  select.addEventListener('change',update);
  finder.addEventListener('submit',e=>{e.preventDefault();location.assign(destination(select.value,q))});
  update();
  fetch('/api/coverage',{credentials:'omit',cache:'no-store'}).then(r=>r.ok?r.json():null)
    .then(data=>{cities=data?.cities;update()}).catch(update);
 }
}
