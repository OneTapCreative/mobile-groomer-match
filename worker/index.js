const OWNER_EMAIL='owner@example.invalid';
const STATUS=['Received','Matched','Booked','Completed','Cancelled','Unmatched'];
const SIZES=['Under 20 lbs','20–50 lbs','51–80 lbs','Over 80 lbs','Unsure'];
const SERVICES=['Full groom','Bath & brush','Nail trim','Deshedding','Matting or other care'];
const NEEDS=['None / not sure','Senior pet','Anxious or sensitive pet','Special handling needs','Other (discuss with groomer)'];
const TIMES=['As soon as available','Within a week','Within a month','Flexible / recurring'];
const CITIES=['Stockton','Manteca','Lathrop','Tracy','Mountain House','Lodi','Ripon','French Camp','Escalon','Modesto','Other'];
const PETS=['Dog','Cat'];const PARTNER_STATUS=['Pending','Approved','Paused','Declined'];
const PAY=['Not due','Unpaid','Paid','Waived'];
const RECRUIT=['Not contacted','Contacted','Follow-up','Interested','Qualified','Applied','Not interested','No capacity','Do not contact'];
const PRIORITY=['High','Normal','Low'];
const seedProspects=PROSPECTS.map(p=>({...p,status:'Not contacted',capacity:null,followup:'',notes:'',updated_at:''}));
function validProspect(b){return b&&validText(b.business,160)&&validText(b.phone,30,0)&&(!b.phone||phone(b.phone))&&validText(b.email,254,0)&&(!b.email||email(b.email))&&validText(b.website,600,0)&&(!b.website||/^https?:\/\//i.test(b.website))&&validText(b.area,450,0)&&validText(b.specialty,400,0)&&validText(b.signal,700,0)&&validText(b.source,600,0)&&(!b.source||/^https?:\/\//i.test(b.source))&&PRIORITY.includes(b.priority)&&RECRUIT.includes(b.status)&&(b.capacity===null||(Number.isInteger(b.capacity)&&b.capacity>=0&&b.capacity<=100))&&validText(b.followup,10,0)&&(!b.followup||/^\d{4}-\d{2}-\d{2}$/.test(b.followup))&&validText(b.notes,1500,0)}
async function prospectRows(db){const rows=(await db.prepare('SELECT * FROM recruitment').bind().all()).results;const map=new Map(seedProspects.map(p=>[p.id,p]));for(const r of rows)map.set(r.id,r);return [...map.values()]}
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com",'X-Robots-Tag':'noindex, nofollow'};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}})}
function page(html,discoverable=false){return new Response(html,{headers:{...headers,'X-Robots-Tag':discoverable?'index, follow':'noindex, nofollow','Content-Type':'text/html; charset=utf-8'}})}
function clean(x,max=200){return typeof x==='string'?x.trim().slice(0,max):''}
function validText(x,max,min=1){return typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max}
function email(x){return typeof x==='string'&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)}
function phone(x){return typeof x==='string'&&/^[+\d().\s-]{7,25}$/.test(x)&&x.replace(/\D/g,'').length>=7}
function choices(x,options){return Array.isArray(x)&&x.length>0&&x.every(v=>options.includes(v))&&new Set(x).size===x.length}
function leadValid(b){return b&&/^\d{5}$/.test(b.zip||'')&&CITIES.includes(b.city)&&PETS.includes(b.pet)&&validText(b.pet_name,80,0)&&validText(b.breed,80,0)&&SIZES.includes(b.size)&&SERVICES.includes(b.service)&&NEEDS.includes(b.needs)&&TIMES.includes(b.timing)&&validText(b.customer_name,100)&&email(b.email)&&(!b.phone||phone(b.phone))&&['Email','Phone'].includes(b.contact_pref)&&(b.contact_pref!=='Phone'||phone(b.phone))&&validText(b.notes,700,0)&&b.consent===true}
function partnerValid(b){return b&&validText(b.business,120)&&validText(b.contact,100)&&email(b.email)&&phone(b.phone)&&validText(b.website,250,0)&&(!b.website||/^https?:\/\//i.test(b.website))&&choices(b.cities,CITIES)&&choices(b.pets,PETS)&&choices(b.sizes,SIZES.slice(0,4))&&choices(b.services,SERVICES)&&Array.isArray(b.specialties)&&b.specialties.every(v=>NEEDS.slice(1).includes(v))&&Number.isInteger(b.capacity)&&b.capacity>=0&&b.capacity<=100&&validText(b.notes,700,0)&&b.consent===true}
async function body(request){if(!request.headers.get('content-type')?.startsWith('application/json'))throw new Error('JSON required');const s=await request.text();if(s.length>12000)throw new Error('Too large');const data=JSON.parse(s);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Expected an object');return data}
function parsePartner(p){if(!p)return null;return {...p,cities:JSON.parse(p.cities),pets:JSON.parse(p.pets),sizes:JSON.parse(p.sizes),services:JSON.parse(p.services),specialties:JSON.parse(p.specialties)}}
function leadDetails(r){const {owner_id,verification_hash,...safe}=r;return safe}
function partnerLead(r){const {customer_name,email,phone,contact_pref,pet_name,pet,breed,size,service,needs,notes,timing,city,zip,id,status,partner_status,appointment,fee_cents,payment_status,offer_expires_at,invoice_number,fee_due_at,verified_at}=r;
 const offered=status==='Matched'&&['Offered',''].includes(partner_status);
 return {customer_name:offered?'':customer_name,email:offered?'':email,phone:offered?'':phone,contact_pref:offered?'':contact_pref,pet_name:offered?'':pet_name,pet,breed,size,service,needs,notes:offered?'':notes,timing,city,zip,id,status,partner_status,appointment,fee_cents,payment_status,offer_expires_at,invoice_number,fee_due_at,verified_at,offered,offer_rate:r.offer_sent_at?r.fee_snapshot_cents:null,billing_state:r.billing_state}}
function match(l,p){return p.status==='Approved'&&p.capacity>0&&p.cities.includes(l.city)&&p.pets.includes(l.pet)&&(l.size==='Unsure'||p.sizes.includes(l.size))&&p.services.includes(l.service)&&(l.needs==='None / not sure'||p.specialties.includes(l.needs))}
export default {async fetch(request,env){
 const u=new URL(request.url),m=request.method,path=u.pathname,id=request.headers.get('oai-authenticated-user-id'),userEmail=(request.headers.get('oai-authenticated-user-email')||'').trim().toLowerCase(),admin=!!id&&userEmail===OWNER_EMAIL;
 if(m==='GET'&&path==='/grooming.webp')return new Response(Uint8Array.fromBase64?Uint8Array.fromBase64(GROOMING):Uint8Array.from(atob(GROOMING),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});
 if(m==='GET'&&path==='/')return page(HOME.replace('<!--ADMIN_LINK-->',admin?'<a href="/dashboard">Dashboard</a>':'').replace('<!--CANONICAL-->','<link rel="canonical" href="'+APP_ORIGIN+'/">').replace('<!--LOCAL_INFO-->',''),true);
 if(m==='GET'&&path.startsWith('/mobile-grooming/')){const html=cityPage(path.slice('/mobile-grooming/'.length),admin);if(html)return page(html,true);return new Response('Not found',{status:404,headers})}
 if(m==='GET'&&path==='/sitemap.xml'){
  const paths=['/','/join',...Object.keys(LOCAL_PAGES).map(city=>'/mobile-grooming/'+city)];
  return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(p=>'<url><loc>'+APP_ORIGIN+p+'</loc></url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=600'}})
 }
 if(m==='GET'&&path==='/robots.txt')return new Response('User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /mcp\nDisallow: /dashboard\nDisallow: /operations\nDisallow: /verify\nDisallow: /partner\nDisallow: /billing\nDisallow: /growth\nDisallow: /recruitment\nSitemap: '+APP_ORIGIN+'/sitemap.xml\n',{headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
 if(m==='GET'&&path==='/billing')return admin?page(BILLING):new Response('Owner access only',{status:403,headers});
 if(m==='GET'&&path==='/partner/billing')return page(PARTNER_BILLING);
 if(m==='GET'&&path==='/growth')return admin?page(GROWTH):new Response('Owner access only',{status:403,headers});
 if(m==='GET'&&path==='/join'){
  try{return page(joinOffer(JOIN.replace('<!--JOIN_URL-->',APP_ORIGIN+'/join'),await referralOffer(env.DB)),true)}
  catch{return new Response('Partner pricing unavailable. Please try again shortly.',{status:503,headers})}
 }
 if(m==='GET'&&path==='/privacy')return page(PRIVACY);
 if(m==='GET'&&path==='/dashboard')return admin?page(DASH.replace('<!--SHARE_JOIN_URL-->',APP_ORIGIN+'/join?utm_source=referral&utm_campaign=founding_pilot')):new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Restricted</title><h1>Owner access only</h1><p><a href="/signin-with-chatgpt?return_to=%2Fdashboard" target="_top">Sign in</a> or <a href="/">return home</a>.</p>',{status:403,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 if(m==='GET'&&path==='/partner')return page(PORTAL);
 if(m==='GET'&&path==='/verify')return page(VERIFY);
 if(m==='GET'&&path==='/operations')return admin?page(OPERATIONS):new Response('Owner access only',{status:403,headers});
 if(m==='POST'&&path==='/mcp'){if(!env.DB)return json({error:'Storage unavailable'},503);return rpc(request,env.DB,admin)}
 if(m==='GET'&&path==='/recruitment')return admin?page(RECRUITMENT):new Response('Owner access only',{status:403,headers});
 if(m==='GET'&&path==='/api/health'){try{const ok=await env.DB.prepare('SELECT 1 AS ok FROM leads LIMIT 1').bind().first();await env.DB.prepare('SELECT capacity,referral_plan FROM partners LIMIT 1').bind().first();await env.DB.prepare('SELECT status FROM billing_statements LIMIT 1').bind().first();return json({status:'ready'})}catch{return json({status:'unavailable'},503)}}
 if(!path.startsWith('/api/'))return new Response('Not found',{status:404,headers});
 if(!['GET','POST','PATCH','DELETE'].includes(m))return json({error:'Method not allowed'},405);
 if(m!=='GET'&&request.headers.get('origin')!==u.origin)return json({error:'Invalid request origin.'},403);
 if(!env.DB)return json({error:'Storage unavailable. Please try again later.'},503);
 if(Number(request.headers.get('content-length'))>24000)return json({error:'Please shorten your submission.'},413);
 let b=null;if(m!=='GET'&&m!=='DELETE'){try{b=await body(request)}catch{return json({error:'Invalid request.'},400)}}
 const db=env.DB,now=new Date().toISOString();
 try {
  if(path==='/api/help'&&m==='POST'){
   if(b.company_website||!email(b.email)||!validText(b.message,600,10)||!['Request help','Partner support','Privacy request'].includes(b.topic)||b.consent!==true)return json({error:'Choose a topic and provide a contact email, a message and consent.'},400);
   const to=b.email.trim().toLowerCase();
   const recent=await db.prepare("SELECT COUNT(*) n FROM notifications WHERE event_type='Help request' AND recipient=? AND created_at>=?").bind(to,new Date(Date.now()-86400000).toISOString()).first();
   if(recent.n>=3)return json({error:'Your request is on file. Please wait until tomorrow to submit another.'},429);
   const ref=crypto.randomUUID();
   await notice(db,{id:ref},'Help request',to,b.topic+' · '+ref.slice(0,8).toUpperCase(),clean(b.message,600));
   return json({received:true,reference:ref.slice(0,8).toUpperCase()},201)
  }
  if(path==='/api/coverage'&&m==='GET'){
   const available=await db.prepare("SELECT cities FROM partners p WHERE p.status='Approved' AND p.capacity>(SELECT COUNT(*) FROM leads l WHERE l.partner_id=p.id AND l.test=0 AND l.status IN ('Matched','Booked'))").bind().all();
   return json({cities:[...new Set(available.results.flatMap(row=>JSON.parse(row.cities)))].filter(city=>CITIES.includes(city)&&city!=='Other')})
  }
  if(path==='/api/funnel'&&m==='POST'){if(!await recordSession(db,b||{}))return json({error:'Invalid event'},400);return json({ok:true})}
  if(path==='/api/request'&&m==='POST'){
   if(b?.company_website)return json({error:'Unable to submit. Check your entries.'},400);
   if(!leadValid(b)||typeof b.zip!=='string'||b.zip==='00000'||(b.phone&&!phone(b.phone)))return json({error:'Please check your contact details, city, pet and consent.'},400);
   const contact=b.email.trim().toLowerCase();
   const dup=await db.prepare("SELECT id,verification_hash FROM leads WHERE email=? AND zip=? AND pet_name=? AND pet=? AND service=? AND test=0 AND created_at>=? AND status NOT IN ('Cancelled','Completed')").bind(contact,b.zip,clean(b.pet_name,80),b.pet,b.service,new Date(Date.now()-86400000).toISOString()).first();
   if(dup){
    const known=typeof b.previous_token==='string'&&/^[a-f0-9]{64}$/.test(b.previous_token)&&await hash(b.previous_token)===dup.verification_hash;
    return json({status:'Received',duplicate:true,...(known?{id:dup.id,verification_url:APP_ORIGIN+'/verify#'+b.previous_token}:{})},200)
   }
   const recent=await db.prepare("SELECT COUNT(*) n FROM leads WHERE email=? AND created_at>=?").bind(contact,new Date(Date.now()-86400000).toISOString()).first();
   if(recent.n>=8)return json({error:'Too many recent requests. Please try again tomorrow.'},429);
   const lid=crypto.randomUUID(),a=await leadAttribution(db,b);
   await db.prepare('INSERT INTO leads(id,owner_id,created_at,updated_at,zip,pet,breed,size,service,needs,timing,test,customer_name,email,phone,city,pet_name,contact_pref,consent_at,notes,source_channel,campaign,landing_page,visit_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(lid,id||'public',now,now,b.zip,b.pet,clean(b.breed,80),b.size,b.service,b.needs,b.timing,0,clean(b.customer_name,100),contact,clean(b.phone,25),b.city,clean(b.pet_name,80),b.contact_pref,now,clean(b.notes,700),a.channel,a.campaign,a.landing,a.visit).run();
   let link='',matched=false;
   try{const saved=await readLead(db,lid);link=await customerLink(db,saved);await notice(db,saved,'Owner request',OWNER_EMAIL,'New grooming request '+reference(saved),saved.city+' · '+saved.pet+' · '+saved.service+'. Review the matching dashboard.');matched=await offerNext(db,lid)}catch(e){console.error('Matching follow-up pending',e?.name||'Error')}
   return json({id:lid,status:matched?'Matched':'Received',verification_url:link},201);
  }
  if(path==='/api/apply'&&m==='POST'){
   if(b?.company_website)return json({error:'Unable to submit.'},400);
   if(!partnerValid(b)||b.website&&!/^https?:\/\/[^\s]+$/i.test(b.website))return json({error:'Please complete all required business and coverage details.'},400);
   const contact=b.email.trim().toLowerCase();
   if(await db.prepare('SELECT id FROM partners WHERE email=?').bind(contact).first())return json({error:'An application with this email already exists. Sign in to the partner portal or contact the operator.'},409);
   const pid=crypto.randomUUID();
   await db.prepare('INSERT INTO partners(id,created_at,updated_at,business,contact,email,phone,website,cities,pets,sizes,services,specialties,capacity,notes,fee_cents,free_allowance,referral_plan) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(pid,now,now,clean(b.business,120),clean(b.contact,100),contact,clean(b.phone,25),clean(b.website,250),JSON.stringify(b.cities),JSON.stringify(b.pets),JSON.stringify(b.sizes),JSON.stringify(b.services),JSON.stringify(b.specialties),b.capacity,clean(b.notes,700),0,INTRO,'applicant').run();
   const channel=CHANNELS.includes(b.channel)?b.channel:'Unattributed',campaign=campaignId(b.campaign);
   await notice(db,{id:pid},'Partner application',OWNER_EMAIL,'Review a groomer application','A new application needs a coverage and terms check. Open the Partners tab in the dashboard. Source: '+channel+(campaign?' / '+campaign:''),APP_ORIGIN+'/dashboard#partners');
   return json({id:pid,status:'Pending'},201);
  }
  if(path==='/api/customer/status'&&m==='POST'){
   const l=await customerInfo(db,b?.token);if(!l)return json({error:'This private link is not valid. Contact Mobile Groomer Match for assistance.'},404);
   if(b.action==='status'){
    const v=publicStatus(l);
    if(v.business&&l.partner_id){const contact=await db.prepare('SELECT phone FROM partners WHERE id=?').bind(l.partner_id).first();v.business_phone=contact?.phone||''}
    return json(v)
   }
   if(b.action==='withdraw'){
    if(l.status==='Cancelled')return json(publicStatus(l));
    const change=await db.prepare("UPDATE leads SET status='Cancelled',partner_status='Cancelled',offer_expires_at='',updated_at=? WHERE id=? AND verification_hash=? AND status IN ('Received','Unmatched','Matched') AND verified_at=''").bind(now,l.id,l.verification_hash).run();
    if(!changed(change))return json({error:'This request is no longer waiting. If booked, contact the groomer directly.'},409);
    await db.prepare("UPDATE notifications SET status='Dismissed' WHERE lead_id=? AND status='Pending' AND event_type!='Request received'").bind(l.id).run();
    await db.prepare("UPDATE offer_attempts SET response='Cancelled',responded_at=? WHERE lead_id=? AND response IN ('Offered','Accepted')").bind(now,l.id).run();
    await notice(db,l,'Owner withdrawal',OWNER_EMAIL,'Request withdrawn '+reference(l),'The customer withdrew their request. No booking or fee is due.');
    await reconcile(db);
    return json(publicStatus(await readLead(db,l.id)))
   }
   if(l.status==='Completed'&&b.action==='confirm')return json(publicStatus(l));
   if(l.status!=='Booked'||l.partner_status!=='Completion reported')return json({error:'This request is not awaiting a completion confirmation.'},409);
   if(b.action==='confirm'){
    if(!await finalizeCompletion(db,l,'Customer link'))return json({error:'Could not verify completion. Refresh the link or contact us.'},409);
   }else if(b.action==='dispute'){
    const change=await db.prepare("UPDATE leads SET partner_status='Completion disputed',updated_at=? WHERE id=? AND status='Booked' AND partner_status='Completion reported'").bind(now,l.id).run();
    if(changed(change))await notice(db,l,'Completion dispute',OWNER_EMAIL,'Completion dispute '+reference(l),'Customer reported that this appointment was not completed or needs review. Do not bill until resolved.');
   }else return json({error:'Invalid action.'},400);
   return json(publicStatus(await readLead(db,l.id)));
  }
  if(path.startsWith('/api/partner')){
   if(!id||!userEmail)return json({error:'Sign in with the email used on your application.'},401);
   const p=parsePartner(await db.prepare('SELECT * FROM partners WHERE email=?').bind(userEmail).first());
   if(!p)return json({error:'No partner application found for this account.'},404);
   if(path==='/api/partner/billing'&&m==='GET')return json({partner:{business:p.business},statements:(await statementRows(db,p.id)).filter(s=>!['Draft','Void'].includes(s.status)).map(({partner_email,payment_reference,note,...safe})=>safe)});
   if(path==='/api/partner/billing/dispute'&&m==='POST'){const s=await statement(db,b?.id);if(!s||s.partner_id!==p.id)return json({error:'Statement not found.'},404);return statementAction(db,env,{id:s.id,action:'dispute',note:b.note})}
   if(path==='/api/partner'&&m==='GET'){
    const rows=['Approved','Paused'].includes(p.status)?(await db.prepare("SELECT * FROM leads WHERE partner_id=? AND test=0 AND status IN ('Matched','Booked','Completed') ORDER BY created_at DESC LIMIT 500").bind(p.id).all()).results.filter(l=>l.partner_status!=='Offered'||(p.status==='Approved'&&l.offer_expires_at>now)):[];
    return json({partner:{id:p.id,business:p.business,status:p.status,capacity:p.capacity,fee_cents:p.fee_cents,free_allowance:p.free_allowance,plan:p.referral_plan,progress:await partnerProgress(db,p)},leads:rows.map(partnerLead)});
   }
   if(!['Approved','Paused'].includes(p.status))return json({error:'Partner approval required.'},403);
   if(path==='/api/partner/sync'&&m==='POST'){await reconcile(db);return json({ok:true})}
   if(path==='/api/partner/capacity'&&m==='PATCH'){
    if(!Number.isInteger(b.capacity)||b.capacity<0||b.capacity>100)return json({error:'Invalid capacity.'},400);
    await db.prepare('UPDATE partners SET capacity=?,updated_at=? WHERE id=?').bind(b.capacity,now,p.id).run();
    await reconcile(db);return json({ok:true})
   }
   const q=path.match(/^\/api\/partner\/lead\/([0-9a-f-]{36})$/i);
   if(q&&m==='PATCH'){
    let r=await db.prepare('SELECT * FROM leads WHERE id=? AND partner_id=? AND test=0').bind(q[1],p.id).first();
    if(!r||!['Matched','Booked'].includes(r.status))return json({error:'Lead not available.'},404);
    if(r.partner_status==='Offered'&&(r.offer_expires_at<=now||p.status!=='Approved')){
     if(await releaseOffer(db,r,'Expired'))await offerNext(db,r.id);
     return json({error:'This offer has expired.'},409)
    }
    if((b.partner_status==='Booked'&&!validText(b.appointment,100))||!['Accepted','Declined','Booked','Completion reported'].includes(b.partner_status)||!validText(b.appointment,100,0))return json({error:'Invalid update.'},400);
    const stage=r.partner_status||'Offered';
    if(b.partner_status==='Declined'&&r.status==='Matched'&&['Offered','Accepted'].includes(stage)){
     if(await releaseOffer(db,r,'Declined'))await offerNext(db,r.id);
     return json({ok:true});
    }
    if(b.partner_status==='Accepted'&&r.status==='Matched'&&stage==='Offered'){
     const result=await db.prepare("UPDATE leads SET partner_status='Accepted',offer_expires_at='',updated_at=? WHERE id=? AND partner_id=? AND status='Matched' AND partner_status IN ('Offered','')").bind(now,r.id,p.id).run();
     if(!changed(result))return json({error:'Offer no longer available.'},409);
     await db.prepare("UPDATE offer_attempts SET response='Accepted',responded_at=? WHERE lead_id=? AND partner_id=?").bind(now,r.id,p.id).run();
     await db.prepare("UPDATE notifications SET status='Dismissed' WHERE id=? AND status='Pending'").bind(r.id+':Partner offer:'+p.id).run();
     await notice(db,r,'Partner accepted',r.email,'Your grooming request has a match '+reference(r),p.business+' accepted your request. They will contact you to arrange the appointment. No booking has been confirmed yet.','',p.id);return json({ok:true})
    }
    if(b.partner_status==='Booked'&&r.status==='Matched'&&stage==='Accepted'&&clean(b.appointment,100)){
     const result=await db.prepare("UPDATE leads SET status='Booked',partner_status='Booked',appointment=?,updated_at=? WHERE id=? AND partner_id=? AND status='Matched' AND partner_status='Accepted'").bind(clean(b.appointment,100),now,r.id,p.id).run();
     if(!changed(result))return json({error:'Lead no longer available.'},409);
     await notice(db,r,'Booking confirmation',r.email,'Grooming appointment booked '+reference(r),'Your groomer reported the appointment as booked: '+clean(b.appointment,100)+'. Confirm final price and arrival details directly with '+p.business+'.','',p.id);return json({ok:true})
    }
    if(b.partner_status==='Completion reported'&&r.status==='Booked'&&stage==='Booked'){
     const result=await db.prepare("UPDATE leads SET partner_status='Completion reported',updated_at=? WHERE id=? AND partner_id=? AND status='Booked' AND partner_status='Booked'").bind(now,r.id,p.id).run();
     if(!changed(result))return json({error:'Lead no longer available.'},409);
     await completionNotice(db,await readLead(db,r.id));return json({ok:true});
    }
    return json({error:'Action not allowed for the current stage. Accept before booking, and book before reporting completion.'},400)
   }
   return json({error:'Not found'},404)
  }
  if(!admin)return json({error:'Owner access required.'},403);
  if(path==='/api/admin/billing'&&m==='GET')return json(await billingData(db,env));
  if(path==='/api/admin/billing/review'&&m==='POST')return await reviewBilling(db,b);
  if(path==='/api/admin/billing/draft'&&m==='POST')return await draftStatement(db,b);
  if(path==='/api/admin/billing/statement'&&m==='POST')return await statementAction(db,env,b);
  if(path==='/api/admin/billing/reminders'&&m==='POST')return json(await prepareBillingReminders(db));
  if(path==='/api/admin/growth/month'&&m==='GET')return await profitReport(db,u.searchParams.get('month')??localDay().slice(0,7));
  if(path==='/api/admin/growth/month'&&m==='PATCH')return await saveBudget(db,b);
  if(path==='/api/admin/growth'&&m==='GET'){const data=await growthReport(db,u);return data?json(data):json({error:'Choose a date range of up to one year.'},400)}
  if(path==='/api/admin/costs'&&m==='POST'){
   if(!dayOK(b?.day)||b.day>localDay()||!CHANNELS.includes(b.channel)||!Number.isInteger(b.amount_cents)||b.amount_cents<1||b.amount_cents>10000000||!validText(b.description,160,0)||!validText(b.campaign,40,0)||(b.campaign&&!campaignId(b.campaign))||!visitId(b.id))return json({error:'Check cost date, amount and campaign.'},400);
   await db.prepare('INSERT OR IGNORE INTO acquisition_costs(id,day,channel,campaign,amount_cents,description,created_at) VALUES(?,?,?,?,?,?,?)').bind(b.id,b.day,b.channel,b.campaign,b.amount_cents,clean(b.description,160),now).run();return json({ok:true},201)
  }
  const cost=path.match(/^\/api\/admin\/costs\/([a-f0-9-]{36})$/);
  if(cost&&m==='DELETE'){await db.prepare('DELETE FROM acquisition_costs WHERE id=?').bind(cost[1]).run();return json({ok:true})}
  if(path==='/api/admin/match-cycle'&&m==='POST'){return json({...(await reconcile(db)),...(await summary(db))})}
  if(path==='/api/admin/operations'&&m==='GET'){
   const counts=await summary(db);
   const offers=(await db.prepare("SELECT l.id,l.city,l.pet,l.size,l.service,l.status,l.partner,l.partner_status,l.offer_sent_at,l.offer_expires_at,l.created_at,l.appointment,l.admin_notes,l.verified_at FROM leads l WHERE test=0 AND status IN ('Received','Unmatched','Matched','Booked') ORDER BY created_at DESC LIMIT 500").bind().all()).results;
   const attempts=(await db.prepare('SELECT a.*,p.business FROM offer_attempts a LEFT JOIN partners p ON p.id=a.partner_id ORDER BY offered_at DESC LIMIT 500').bind().all()).results;
   const notifications=(await db.prepare("SELECT * FROM notifications ORDER BY CASE status WHEN 'Pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 500").bind().all()).results;
   const invoices=(await db.prepare("SELECT l.id,l.invoice_number,l.fee_due_at,l.fee_cents,l.fee_snapshot_cents,l.payment_status,l.payment_reference,l.paid_at,l.verified_at,l.verification_method,l.partner,l.appointment,p.email AS partner_email FROM leads l LEFT JOIN partners p ON p.id=l.partner_id WHERE l.test=0 AND l.status='Completed' AND l.invoice_number!='' AND l.statement_id IS NULL ORDER BY l.updated_at DESC LIMIT 500").bind().all()).results;
   return json({counts,offers,attempts,notifications,invoices})
  }
  if(path==='/api/admin/notification'&&m==='PATCH'){
   if(typeof b.id!=='string'||b.id.length>200||!['Sent','Dismissed','Pending'].includes(b.status))return json({error:'Invalid notification update.'},400);
   const n=await db.prepare('SELECT id FROM notifications WHERE id=?').bind(b.id).first();if(!n)return json({error:'Notification not found.'},404);
   await db.prepare('UPDATE notifications SET status=?,sent_at=? WHERE id=?').bind(b.status,b.status==='Sent'?now:'',b.id).run();return json({ok:true})
  }
  if(path==='/api/admin/verify'&&m==='POST'){
   const l=await readLead(db,b.id);if(!l||l.test||!l.email)return json({error:'Request not found.'},404);
   if(b.action==='link'||b.action==='rotate'){
    if(b.action==='rotate')await db.prepare("UPDATE notifications SET status='Dismissed' WHERE lead_id=? AND status='Pending' AND event_type IN ('Request received','Completion confirmation')").bind(l.id).run();
    const url=await customerLink(db,l,b.action==='rotate');return json({url})
   }
   if(b.action==='owner-confirm'){
    if(l.status!=='Booked'||!validText(b.note,1000,10))return json({error:'A booked appointment and documented verification are required.'},400);
    if(!await finalizeCompletion(db,l,'Owner verified'))return json({error:'Could not confirm completion.'},409);
    await db.prepare('UPDATE leads SET admin_notes=? WHERE id=?').bind(clean(b.note,1000),l.id).run();return json({ok:true})
   }
   return json({error:'Invalid action.'},400)
  }
  if(path==='/api/admin/invoice'&&m==='PATCH'){
   const l=await readLead(db,b.id);if(!l||l.test||l.status!=='Completed'||!l.invoice_number||!l.verified_at)return json({error:'Verified referral invoice not found.'},404);
   if(l.statement_id)return json({error:'Use Billing to settle the entire weekly statement.'},409);
   if(l.payment_status!=='Unpaid')return json({error:'Only an unpaid invoice can be settled or waived.'},409);
   if(!['Paid','Waived'].includes(b.status)||!validText(b.reference,300,3))return json({error:'Record payment reference or waiver reason.'},400);
   const result=await db.prepare("UPDATE leads SET payment_status=?,fee_cents=?,payment_reference=?,paid_at=?,updated_at=? WHERE id=? AND payment_status='Unpaid'").bind(b.status,b.status==='Waived'?0:l.fee_cents,clean(b.reference,300),b.status==='Paid'?now:'',now,l.id).run();
   if(!changed(result))return json({error:'Invoice was already updated.'},409);
   await db.prepare("UPDATE notifications SET status='Dismissed' WHERE id=? AND status='Pending'").bind(l.id+':Referral fee due:'+l.invoice_number).run();return json({ok:true})
  }
  if(path==='/api/admin/recruitment'&&m==='GET'){return json({prospects:await prospectRows(db),statuses:RECRUIT,priorities:PRIORITY})}
  if(path==='/api/admin/recruitment'&&m==='POST'){
   if(!validProspect(b))return json({error:'Check business name, contact details, URLs, status and capacity.'},400);
   const items=await prospectRows(db);
   if(items.some(p=>p.business.trim().toLowerCase()===b.business.trim().toLowerCase()||(b.phone&&p.phone.replace(/\D/g,'')===b.phone.replace(/\D/g,''))))return json({error:'A prospect with that name or phone already exists.'},409);
   const pid=crypto.randomUUID();
   await db.prepare('INSERT INTO recruitment(id,business,phone,email,website,area,specialty,signal,source,priority,status,capacity,followup,notes,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(pid,b.business.trim(),b.phone.trim(),b.email.trim(),b.website.trim(),b.area.trim(),b.specialty.trim(),b.signal.trim(),b.source.trim(),b.priority,b.status,b.capacity,b.followup,b.notes.trim(),now).run();
   return json({id:pid},201);
  }
  const recruit=path.match(/^\/api\/admin\/recruitment\/([a-z0-9-]{1,80})$/i);
  if(recruit&&m==='PATCH'){
   const found=(await prospectRows(db)).find(p=>p.id===recruit[1]);if(!found)return json({error:'Prospect not found.'},404);
   const input={...found,...b};
   if(!validProspect(input))return json({error:'Invalid outreach status, capacity or follow-up.'},400);
   if(input.status==='Qualified'&&(!Number.isInteger(input.capacity)||input.capacity<1))return json({error:'Confirm at least one available appointment per week before qualifying.'},400);
   await db.prepare('INSERT INTO recruitment(id,business,phone,email,website,area,specialty,signal,source,priority,status,capacity,followup,notes,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET business=excluded.business,phone=excluded.phone,email=excluded.email,website=excluded.website,area=excluded.area,specialty=excluded.specialty,signal=excluded.signal,source=excluded.source,priority=excluded.priority,status=excluded.status,capacity=excluded.capacity,followup=excluded.followup,notes=excluded.notes,updated_at=excluded.updated_at').bind(found.id,input.business.trim(),input.phone.trim(),input.email.trim(),input.website.trim(),input.area.trim(),input.specialty.trim(),input.signal.trim(),input.source.trim(),input.priority,input.status,input.capacity,input.followup,input.notes.trim(),now).run();
   return json({ok:true});
  }
  if(path==='/api/admin'&&m==='GET'){
   const leads=(await db.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT 500').bind().all()).results.map(leadDetails);
   const {byPartner,...program}=await programReport(db);
   const partners=(await db.prepare("SELECT p.*, (SELECT COUNT(*) FROM leads l WHERE l.partner_id=p.id AND l.test=0 AND l.status IN ('Matched','Booked')) AS outstanding FROM partners p ORDER BY p.created_at DESC LIMIT 500").bind().all()).results.map(parsePartner).map(p=>({...p,progress:byPartner.get(p.id)||rateSummary(p),remaining:Math.max(0,p.capacity-p.outstanding)}));
   return json({leads,partners,program,statuses:STATUS,partnerStatuses:PARTNER_STATUS,cities:CITIES,open_balance:(await summary(db)).outstanding,help_count:(await db.prepare("SELECT COUNT(*) n FROM notifications WHERE event_type='Help request' AND status='Pending'").bind().first()).n});
  }
  const p=path.match(/^\/api\/admin\/partners\/([0-9a-f-]{36})$/i);
  if(p&&m==='PATCH'){
   if(!PARTNER_STATUS.includes(b.status)||!Number.isInteger(b.capacity)||b.capacity<0||b.capacity>100||!Number.isInteger(b.fee_cents)||b.fee_cents<0||b.fee_cents>100000)return json({error:'Invalid partner update.'},400);
   const old=await db.prepare('SELECT * FROM partners WHERE id=?').bind(p[1]).first();if(!old)return json({error:'Partner not found.'},404);
   const allowance=b.free_allowance===undefined?old.free_allowance:b.free_allowance,terms=b.terms_reference===undefined?old.terms_reference:b.terms_reference;
   if(!Number.isInteger(allowance)||allowance<0||allowance>100||!validText(terms,300,0)||(b.status==='Approved'&&!validText(terms,300,5)))return json({error:'Record signed partner terms and the agreed first-referral allowance before approving.'},400);
   return await updateAgreement(db,old,b,terms,allowance,now);
  }
  const l=path.match(/^\/api\/admin\/leads\/([0-9a-f-]{36})$/i);
  if(l&&m==='DELETE'){
   const saved=await readLead(db,l[1]);if(saved&&(saved.statement_id||saved.invoice_number||saved.status==='Completed'||saved.verified_at||saved.payment_status==='Paid'))return json({error:'Billing records must be preserved for reconciliation.'},409);
   if(saved&&!saved.test&&['Matched','Booked'].includes(saved.status))return json({error:'Cancel the active referral first so its offer closes and capacity is released.'},409);
   await db.prepare('DELETE FROM notifications WHERE lead_id=?').bind(l[1]).run();await db.prepare('DELETE FROM offer_attempts WHERE lead_id=?').bind(l[1]).run();await db.prepare('DELETE FROM leads WHERE id=?').bind(l[1]).run();return json({ok:true})
  }
  if(l&&m==='PATCH'){
   const r=await db.prepare('SELECT * FROM leads WHERE id=?').bind(l[1]).first();if(!r)return json({error:'Lead not found.'},404);
   if(!STATUS.includes(b.status)||!PAY.includes(b.payment_status)||!Number.isInteger(b.fee_cents)||b.fee_cents<0||b.fee_cents>100000||!validText(b.admin_notes,1000,0)||!validText(b.appointment,100,0))return json({error:'Invalid lead update.'},400);
   // Live completion and fee amounts may only be created by the verification path.
   if(!r.test){
    if(r.status==='Completed'){
     if(b.status!=='Completed'||b.payment_status!==r.payment_status||b.fee_cents!==r.fee_cents||b.partner_id!==r.partner_id)return json({error:'Verified invoices can only be settled in Operations.'},400);
     await db.prepare('UPDATE leads SET admin_notes=?,updated_at=? WHERE id=?').bind(clean(b.admin_notes,1000),now,r.id).run();return json({ok:true})
    }
    if(b.status==='Completed'||b.fee_cents!==0||b.payment_status!=='Not due')return json({error:'Use Operations to verify completion before creating a fee.'},400);
    if(b.partner_id&&b.partner_id!==r.partner_id){
     if(r.partner_id||!['Received','Unmatched'].includes(r.status)||b.status!=='Matched')return json({error:'Release the previous unbooked offer before assigning a new partner.'},400);
     const assigned=parsePartner(await db.prepare('SELECT * FROM partners WHERE id=?').bind(b.partner_id).first());
     if(!assigned||!match(r,assigned)||!await makeOffer(db,r,assigned))return json({error:'Partner is unavailable, not a match, or has already been offered this request.'},409);
     await db.prepare('UPDATE leads SET admin_notes=? WHERE id=?').bind(clean(b.admin_notes,1000),r.id).run();return json({ok:true})
    }
    if(r.partner_id&&!b.partner_id&&['Received','Unmatched'].includes(b.status)){
     if(!await releaseOffer(db,r,'Owner released'))return json({error:'Only an unbooked offer can be released.'},400);
     await db.prepare('UPDATE leads SET admin_notes=? WHERE id=?').bind(clean(b.admin_notes,1000),r.id).run();return json({ok:true})
    }
    if(b.status==='Cancelled'){
     const cancelled=await db.prepare("UPDATE leads SET status='Cancelled',partner_status='Cancelled',offer_expires_at='',admin_notes=?,updated_at=? WHERE id=? AND status=? AND partner_status=?").bind(clean(b.admin_notes,1000),now,r.id,r.status,r.partner_status).run();
     if(!changed(cancelled))return json({error:'The request changed. Refresh and try again.'},409);
     await db.prepare("UPDATE offer_attempts SET response='Cancelled',responded_at=? WHERE lead_id=? AND response IN ('Offered','Accepted')").bind(now,r.id).run();
     await db.prepare("UPDATE notifications SET status='Dismissed' WHERE lead_id=? AND status='Pending' AND event_type IN ('Partner offer','Completion confirmation','Partner accepted','Booking confirmation')").bind(r.id).run();await reconcile(db);
     return json({ok:true})
    }
    if(b.status!==r.status)return json({error:'Booking and completion are managed through the partner portal and Operations.'},400);
    await db.prepare('UPDATE leads SET admin_notes=?,updated_at=? WHERE id=?').bind(clean(b.admin_notes,1000),now,r.id).run();return json({ok:true});
   }
   if(b.fee_cents!==0)return json({error:'Historical test requests cannot create fees.'},400);
   await db.prepare('UPDATE leads SET status=?,admin_notes=?,appointment=?,updated_at=? WHERE id=?').bind(b.status,clean(b.admin_notes,1000),clean(b.appointment,100),now,r.id).run();
   return json({ok:true});
  }
  return json({error:'Not found'},404)
 }catch(e){console.error('Database operation failed',e?.name||'Error');return json({error:'Could not access storage. Please try again later.'},500)}
}};
