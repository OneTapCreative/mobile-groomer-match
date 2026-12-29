// First-party attribution without personal information in the analytics table.
const CHANNELS=['Direct','Organic search','Google Ads','Facebook','Instagram','Nextdoor','Referral','Other','Unattributed'];
const LOCAL_PAGES={
 stockton:{city:'Stockton',zip:'95206',intro:'Whether your pet is in Weston Ranch, Brookside, Lincoln Village or another Stockton neighborhood, start with your ZIP and pet’s care needs.',tip:'If you live in an apartment or gated community, check with management about a mobile grooming van’s parking access before confirming a visit.',faqQ:'Can I request grooming for a large dog in Stockton?',faqA:'Yes. Select the weight range and grooming service. We look for a partner who accepts that size rather than assuming every groomer can accommodate it.'},
 manteca:{city:'Manteca',zip:'95336',intro:'Request a driveway or curbside grooming visit for your dog or cat in Manteca. Include your preferred visit window so a groomer can check their route.',tip:'If you live in an HOA community or a newer subdivision near Highway 120, check street parking restrictions and available space for a van.',faqQ:'Can I request a recurring grooming appointment?',faqA:'Choose Flexible / recurring in the form. Recurring visits and scheduling depend on the independent groomer; no recurring plan is confirmed automatically.'},
 lathrop:{city:'Lathrop',zip:'95330',intro:'From River Islands to established Lathrop neighborhoods, start with your service ZIP and your pet’s requested grooming service.',tip:'For gated streets or new developments, confirm guest access and parking with your groomer once they accept the request. Avoid sharing gate codes in the form.',faqQ:'What if I live near the edge of Lathrop?',faqA:'Enter your actual service city and ZIP code. We look at provider coverage by city, and the groomer confirms their route before booking.'},
 tracy:{city:'Tracy',zip:'95376',intro:'Looking for an at-home grooming visit in Tracy instead of another trip to a salon? Tell us about your pet, the service and timing you need.',tip:'Tell the groomer whether you have a suitable place for their vehicle. If your address is actually in Mountain House, choose Mountain House so we use the correct coverage area.',faqQ:'Can I request cat grooming in Tracy?',faqA:'Select Cat in the form. We seek partners who explicitly list cat grooming; service is not guaranteed.'},
 lodi:{city:'Lodi',zip:'95240',intro:'Request a mobile grooming match for a dog or cat in Lodi. Share your pet’s coat, size and care needs to help narrow the search.',tip:'If your home is outside the city center or along a rural road, confirm the access route and safe turnaround space directly with the groomer.',faqQ:'Can I request an appointment for a senior pet?',faqA:'Select Senior pet in the care field so we can look for relevant listed experience. Discuss health or handling limitations directly with the groomer before booking.'}
};
const LANDINGS=['/',...Object.keys(LOCAL_PAGES).map(s=>'/mobile-grooming/'+s)];
const campaignId=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(x)?x:'';
const visitId=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x)?x:'';
function attrib(b){
 const a=b?.attribution;
 return {channel:CHANNELS.includes(a?.channel)?a.channel:'Unattributed',campaign:campaignId(a?.campaign),landing:LANDINGS.includes(a?.landing_page)?a.landing_page:'',visit:visitId(a?.visit_id)}
}
function dayOK(x){return typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x}
function localDay(d=new Date()){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);const get=x=>p.find(y=>y.type===x).value;return get('year')+'-'+get('month')+'-'+get('day')}
function midnight(day){const t=Date.parse(day+'T00:00:00Z');let guess=t+8*3600000;for(let i=0;i<2;i++){const v=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',timeZoneName:'shortOffset'}).formatToParts(new Date(guess)).find(p=>p.type==='timeZoneName').value;guess=t-Number(v.replace('GMT',''))*3600000}return new Date(guess).toISOString()}
function dateRange(u){
 const to=u.searchParams.get('to')||localDay();if(!dayOK(to))return null;
 const from=u.searchParams.get('from')||new Date(Date.parse(to)-29*86400000).toISOString().slice(0,10);
 if(!dayOK(from)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)return null;
 const next=new Date(Date.parse(to)+86400000).toISOString().slice(0,10);
 return {from,to,start:midnight(from),end:midnight(next)};
}
async function recordSession(db,b){
 const a=attrib(b);if(!a.visit||!a.landing||!Number.isInteger(b.stage)||b.stage<0||b.stage>3)return false;
 await db.prepare('INSERT INTO funnel_sessions(visit_id,channel,campaign,landing_page,stage,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(visit_id) DO UPDATE SET stage=MAX(funnel_sessions.stage,excluded.stage)').bind(a.visit,a.channel,a.campaign,a.landing,b.stage,tick()).run();return true
}
async function leadAttribution(db,b){
 const a=attrib(b);if(a.visit){const s=await db.prepare('SELECT * FROM funnel_sessions WHERE visit_id=?').bind(a.visit).first();if(s)return {channel:s.channel,campaign:s.campaign,landing:s.landing_page,visit:s.visit_id}}
 return a
}
async function growthReport(db,u){
 const range=dateRange(u);if(!range)return null;const {from,to,start,end}=range;
 const session=(await db.prepare("SELECT channel,COUNT(*) visits,SUM(stage>=1) starts,SUM(stage>=2) step2,SUM(stage>=3) step3 FROM funnel_sessions WHERE created_at>=? AND created_at<? GROUP BY channel").bind(start,end).all()).results;
 const leads=(await db.prepare(`SELECT source_channel channel,COUNT(*) requests,SUM(CASE WHEN status IN ('Matched','Booked','Completed') THEN 1 ELSE 0 END) matched,SUM(CASE WHEN status IN ('Booked','Completed') THEN 1 ELSE 0 END) booked,SUM(CASE WHEN status='Completed' AND verified_at!='' THEN 1 ELSE 0 END) verified,SUM(CASE WHEN status='Completed' AND verified_at!='' AND billing_state='Eligible' AND fee_cents>0 THEN 1 ELSE 0 END) billable,
 SUM(CASE WHEN status='Completed' AND verified_at!='' AND billing_state='Free credit' THEN 1 ELSE 0 END) introductory,
 SUM(CASE WHEN status='Completed' AND verified_at!='' AND billing_state='Eligible' AND fee_cents>0 AND payment_status='Paid' THEN 1 ELSE 0 END) converted, SUM(CASE WHEN status='Completed' AND payment_status='Paid' THEN fee_cents ELSE 0 END) cohort_paid FROM leads WHERE test=0 AND created_at>=? AND created_at<? GROUP BY source_channel`).bind(start,end).all()).results;
 const payments=(await db.prepare("SELECT source_channel channel,SUM(fee_cents) collected FROM leads WHERE test=0 AND status='Completed' AND payment_status='Paid' AND fee_cents>0 AND paid_at>=? AND paid_at<? GROUP BY source_channel").bind(start,end).all()).results;
 const costs=(await db.prepare("SELECT * FROM acquisition_costs WHERE day>=? AND day<=? ORDER BY day DESC,created_at DESC LIMIT 1000").bind(from,to).all()).results;
 const spend=(await db.prepare("SELECT channel,SUM(amount_cents) spend,COUNT(*) cost_entries FROM acquisition_costs WHERE day>=? AND day<=? GROUP BY channel").bind(from,to).all()).results;
 const channels=CHANNELS.map(channel=>{const row={channel,visits:0,starts:0,step2:0,step3:0,requests:0,matched:0,booked:0,verified:0,billable:0,introductory:0,converted:0,cohort_paid:0,collected:0,spend:0,cost_entries:0};
 for(const set of [session,leads,payments,spend]){const found=set.find(x=>x.channel===channel);if(found)for(const [k,v] of Object.entries(found))if(k!=='channel')row[k]=Number(v)||0}return row});
 const cities=(await db.prepare("SELECT city, COUNT(*) requests,SUM(CASE WHEN status IN ('Received','Unmatched') THEN 1 ELSE 0 END) waiting,SUM(CASE WHEN status='Completed' AND verified_at!='' THEN 1 ELSE 0 END) verified FROM leads WHERE test=0 AND created_at>=? AND created_at<? GROUP BY city ORDER BY requests DESC,city").bind(start,end).all()).results;
 const campaigns=(await db.prepare("SELECT source_channel channel,campaign,COUNT(*) requests,SUM(CASE WHEN verified_at!='' AND status='Completed' THEN 1 ELSE 0 END) verified,SUM(CASE WHEN status='Completed' AND payment_status='Paid' THEN fee_cents ELSE 0 END) cohort_paid FROM leads WHERE test=0 AND created_at>=? AND created_at<? GROUP BY source_channel,campaign ORDER BY requests DESC LIMIT 100").bind(start,end).all()).results;
 const campaignCosts=(await db.prepare("SELECT channel,campaign,SUM(amount_cents) spend FROM acquisition_costs WHERE day>=? AND day<=? GROUP BY channel,campaign").bind(from,to).all()).results;
 for(const c of campaignCosts){const row=campaigns.find(x=>x.channel===c.channel&&x.campaign===c.campaign);if(row)row.spend=c.spend;else campaigns.push({...c,requests:0,verified:0,cohort_paid:0})}
 const pages=(await db.prepare("SELECT landing_page,COUNT(*) visits FROM funnel_sessions WHERE created_at>=? AND created_at<? GROUP BY landing_page ORDER BY visits DESC").bind(start,end).all()).results;
 const pageRequests=(await db.prepare("SELECT landing_page,COUNT(*) requests FROM leads WHERE test=0 AND created_at>=? AND created_at<? GROUP BY landing_page").bind(start,end).all()).results;
 for(const r of pageRequests){const p=pages.find(x=>x.landing_page===r.landing_page);if(p)p.requests=r.requests;else pages.push({...r,visits:0})}
 return {range:{from,to},channels,cities,campaigns,pages,costs}
}
function cityPage(slug,admin){
 if(!Object.hasOwn(LOCAL_PAGES,slug))return null;const p=LOCAL_PAGES[slug],city=p.city,path='/mobile-grooming/'+slug;
 return HOME.replace('<title>Mobile Groomer Match | Find a mobile pet groomer near Stockton</title>', '<title>Mobile Pet Grooming in '+city+', CA | Mobile Groomer Match</title>')
 .replace('Request a mobile dog or cat groomer in Stockton, Manteca, Lathrop and nearby cities. Free, no-obligation matching requests.','Find a mobile dog or cat grooming match in '+city+', California. Free request based on your pet, location and provider availability.')
 .replace('<!--CANONICAL-->','<link rel="canonical" href="'+APP_ORIGIN+path+'">')
 .replace('San Joaquin County, CA','Mobile grooming requests · '+city+', CA')
 .replace('Less searching.<br>More tail wags.','Find mobile pet grooming in '+city+'.')
 .replace('Mobile grooming at your doorstep. Tell us about your pet and we’ll look for a local independent groomer who fits your needs and location.',p.intro)
 .replace('<option>'+city+'</option>','<option selected>'+city+'</option>')
 .replace('placeholder="95206"','placeholder="'+p.zip+'"')
 .replace('<!--LOCAL_INFO-->','<section class="container section"><div class="card"><h2>Planning a mobile grooming visit in '+city+'</h2><p>'+p.tip+'</p><p>Before booking, ask about the total price, coat condition and handling needs, and cancellation policy. Our role is to connect eligible requests to independent providers, not to perform grooming.</p><h3>'+p.faqQ+'</h3><p>'+p.faqA+'</p></div></section>')
 .replace('<!--ADMIN_LINK-->',admin?'<a href="/dashboard">Dashboard</a>':'')
}

// Cash reporting reads settled lead lines once, not both statements and their items.
// Costs share the acquisition ledger. The monthly budget is never a cost entry.
const PROFIT_TARGET = 100000, DEFAULT_BUDGET = 15000;
function validMonth(month) {
 return typeof month==='string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(month) && month<=localDay().slice(0,7);
}
async function saveBudget(db,b) {
 const valid=n=>Number.isSafeInteger(n) && n>=0 && n<=100000000;
 if (!validMonth(b?.month) || !valid(b.budget_cents) || !(b.other_cents===null || valid(b.other_cents))) {
  return json({error:'Choose a current or past month and enter valid dollar amounts.'},400);
 }
 await db.prepare(`INSERT INTO growth_budget(month,budget_cents,other_cents) VALUES(?,?,?)
 ON CONFLICT(month) DO UPDATE SET budget_cents=excluded.budget_cents,other_cents=excluded.other_cents`)
 .bind(b.month,b.budget_cents,b.other_cents).run();
 return json({ok:true});
}
async function profitReport(db,month) {
 if(!validMonth(month))return json({error:'Choose a current or past month.'},400);
 const first=month+'-01';
 const next=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1)).toISOString().slice(0,10);
 const start=midnight(first),end=midnight(next);
 const settings=await db.prepare('SELECT budget_cents,other_cents FROM growth_budget WHERE month=?').bind(month).first();
 const budget=settings?.budget_cents??DEFAULT_BUDGET,other=settings?.other_cents??null;
 const {acquisition}=await db.prepare('SELECT COALESCE(SUM(amount_cents),0) acquisition FROM acquisition_costs WHERE day>=? AND day<?').bind(first,next).first();
 const {revenue,paid}=await db.prepare(`SELECT COALESCE(SUM(fee_cents),0) revenue,COUNT(*) paid
  FROM leads WHERE test=0 AND status='Completed' AND payment_status='Paid' AND fee_cents>0 AND paid_at>=? AND paid_at<?`).bind(start,end).first();
 const expenses=acquisition+(other??0);
 const profit=other===null?null:revenue-expenses;
 const required=PROFIT_TARGET+Math.max(budget,expenses);
 return json({month,budget,other,acquisition,revenue,paid,profit,target:PROFIT_TARGET,
  required,gap:Math.max(0,required-revenue),rates:RATES});
}
