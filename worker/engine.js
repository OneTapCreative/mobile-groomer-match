// Matching is exclusive, capacity-checked and deterministic. Notifications are queued
// as drafts; no external messages are sent by this Worker.
const OFFER_HOURS=24, DUE_DAYS=14;
const APP_ORIGIN='https://mobile-groomer-match.mrpinoy12.chatgpt.site';
const tick=()=>new Date().toISOString();
const addHours=(h)=>new Date(Date.now()+h*3600000).toISOString();
const changed=r=>Number(r?.meta?.changes??r?.changes??0)>0;
const hex=buf=>Array.from(new Uint8Array(buf)).map(x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const newToken=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const reference=l=>l.id.slice(0,8).toUpperCase();
async function notice(db,l,event,recipient,subject,message,action='',suffix=''){
 if(!email(recipient))return;
 const key=l.id+':'+event+':'+suffix;
 await db.prepare('INSERT OR IGNORE INTO notifications(id,lead_id,event_type,recipient,subject,message,action_url,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(key,l.id,event,recipient,subject,message,action,tick()).run();
}
async function readLead(db,id){return db.prepare('SELECT * FROM leads WHERE id=?').bind(id).first()}
async function customerLink(db,l,rotate=false){
 if(!l.email||l.test)return '';
 if(!rotate&&l.verification_hash){
  const existing=await db.prepare("SELECT action_url FROM notifications WHERE lead_id=? AND event_type='Request received' AND action_url!='' ORDER BY created_at DESC, id DESC LIMIT 1").bind(l.id).first();
  if(existing?.action_url&&await hash(existing.action_url.split('#')[1]||'')===l.verification_hash)return existing.action_url;
 }
 const token=newToken(),url=APP_ORIGIN+'/verify#'+token;
 await db.prepare('UPDATE leads SET verification_hash=? WHERE id=?').bind(await hash(token),l.id).run();
 // Link itself is kept only in the private notification outbox. The lead stores its hash.
 await notice(db,l,'Request received',l.email,'Your mobile grooming request '+reference(l),'Thanks for requesting a match. We will look for an available independent groomer. Save this private status and confirmation link. It is not a confirmed booking.\n\n'+url,url,token.slice(0,10));
 return url;
}
async function offerNext(db,lid){
 const l=await readLead(db,lid);
 if(!l||l.test||!l.consent_at||l.partner_id||!['Received','Unmatched'].includes(l.status))return false;
 const pRows=(await db.prepare("SELECT p.*, (SELECT COUNT(*) FROM leads x WHERE x.partner_id=p.id AND x.test=0 AND x.status IN ('Matched','Booked')) AS outstanding FROM partners p WHERE p.status='Approved' AND p.capacity>0").bind().all()).results;
 if(!pRows.length){
  await db.prepare("UPDATE leads SET status='Unmatched',updated_at=? WHERE id=? AND status IN ('Received','Unmatched') AND partner_id IS NULL").bind(tick(),lid).run();
  return false;
 }
 const tried=new Set((await db.prepare('SELECT partner_id FROM offer_attempts WHERE lead_id=?').bind(lid).all()).results.map(r=>r.partner_id));
 const candidates=pRows.map(parsePartner).filter(p=>!tried.has(p.id)&&match(l,p)&&(l.size!=='Unsure'||p.sizes.length===4)&&p.outstanding<p.capacity).sort((a,b)=>a.outstanding/a.capacity-b.outstanding/b.capacity||b.capacity-b.outstanding-(a.capacity-a.outstanding)||a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
 for(const p of candidates){if(await makeOffer(db,l,p))return true}
 await db.prepare("UPDATE leads SET status='Unmatched',updated_at=? WHERE id=? AND status IN ('Received','Unmatched') AND partner_id IS NULL").bind(tick(),lid).run();
 return false;
}
async function makeOffer(db,l,p){
 const at=tick(),until=addHours(OFFER_HOURS);
 // One conditional update checks the lead and partner capacity atomically.
 const result=await db.prepare("UPDATE leads SET status='Matched',partner=?,partner_id=?,partner_status='Offered',offer_sent_at=?,offer_expires_at=?,fee_snapshot_cents=?,appointment='',updated_at=? WHERE id=? AND test=0 AND consent_at!='' AND status IN ('Received','Unmatched') AND partner_id IS NULL AND NOT EXISTS(SELECT 1 FROM offer_attempts WHERE lead_id=? AND partner_id=?) AND (SELECT capacity FROM partners WHERE id=? AND status='Approved')>(SELECT COUNT(*) FROM leads WHERE partner_id=? AND test=0 AND status IN ('Matched','Booked'))").bind(p.business,p.id,at,until,p.fee_cents,at,l.id,l.id,p.id,p.id,p.id).run();
 if(!changed(result))return false;
 await db.prepare("INSERT OR IGNORE INTO offer_attempts(lead_id,partner_id,offered_at,response) VALUES(?,?,?,'Offered')").bind(l.id,p.id,at).run();
 await notice(db,l,'Partner offer',p.email,'New grooming request '+reference(l),['A matching request is available in your partner portal: '+l.city+', '+l.pet+', '+l.size+', '+l.service+'.','Accept within 24 hours to view contact details, or decline so we can offer it to another partner.','No fee is due until the first appointment is verified completed and eligible under your agreed terms.','Portal: '+APP_ORIGIN+'/partner'].join('\n\n'),APP_ORIGIN+'/partner',p.id);
 return true;
}
async function releaseOffer(db,l,reason){
 const now=tick();
 const result=await db.prepare("UPDATE leads SET status='Unmatched',partner_id=NULL,partner='',partner_status=?,offer_sent_at='',offer_expires_at='',fee_snapshot_cents=0,appointment='',updated_at=? WHERE id=? AND partner_id=? AND status='Matched' AND partner_status=?").bind(reason,now,l.id,l.partner_id,l.partner_status).run();
 if(!changed(result))return false;
 await db.prepare("UPDATE offer_attempts SET response=?,responded_at=? WHERE lead_id=? AND partner_id=?").bind(reason,now,l.id,l.partner_id).run();
 await db.prepare("UPDATE notifications SET status='Dismissed' WHERE lead_id=? AND event_type='Partner offer' AND status='Pending' AND id=?").bind(l.id,l.id+':Partner offer:'+l.partner_id).run();
 return true;
}
async function reconcile(db){
 const now=tick();
 const expired=(await db.prepare("SELECT l.* FROM leads l LEFT JOIN partners p ON p.id=l.partner_id WHERE l.test=0 AND l.status='Matched' AND l.partner_status='Offered' AND (l.offer_expires_at<=? OR p.status!='Approved' OR p.id IS NULL) ORDER BY l.offer_expires_at LIMIT 100").bind(now).all()).results;
 let released=0,matched=0;
 for(const l of expired)if(await releaseOffer(db,l,l.offer_expires_at<=now?'Expired':'Unavailable'))released++;
 const available=await db.prepare("SELECT id FROM partners p WHERE status='Approved' AND capacity>(SELECT COUNT(*) FROM leads x WHERE x.partner_id=p.id AND test=0 AND x.status IN ('Matched','Booked')) LIMIT 1").bind().first();
 if(!available)return {released,matched,checked:0};
 const queue=(await db.prepare("SELECT id FROM leads WHERE test=0 AND consent_at!='' AND partner_id IS NULL AND status IN ('Received','Unmatched') ORDER BY CASE WHEN status='Received' THEN 0 ELSE 1 END, updated_at, CASE timing WHEN 'As soon as available' THEN 0 WHEN 'Within a week' THEN 1 ELSE 2 END, created_at, id LIMIT 100").bind().all()).results;
 for(const l of queue)if(await offerNext(db,l.id))matched++;
 return {released,matched,checked:queue.length};
}
async function summary(db){
 const q=await db.prepare("SELECT SUM(CASE WHEN status='Matched' AND partner_status='Offered' THEN 1 ELSE 0 END) offered,SUM(CASE WHEN status='Matched' AND partner_status='Offered' AND offer_expires_at<=? THEN 1 ELSE 0 END) expired,SUM(CASE WHEN status IN ('Received','Unmatched') THEN 1 ELSE 0 END) waiting,SUM(CASE WHEN partner_status='Completion reported' AND status='Booked' THEN 1 ELSE 0 END) verification,SUM(CASE WHEN status='Completed' AND payment_status='Unpaid' AND (statement_id IS NULL OR EXISTS(SELECT 1 FROM billing_statements s WHERE s.id=leads.statement_id AND s.status IN ('Review','Overdue'))) THEN fee_cents ELSE 0 END) outstanding FROM leads WHERE test=0").bind(tick()).first();
 const pending=await db.prepare("SELECT COUNT(*) n FROM notifications WHERE status='Pending'").bind().first();
 return {offered:q.offered||0,expired:q.expired||0,waiting:q.waiting||0,verification:q.verification||0,outstanding:q.outstanding||0,pending_notifications:pending.n||0};
}
async function completionNotice(db,l){
 const url=await customerLink(db,l);
 await notice(db,l,'Completion confirmation',l.email,'Please confirm your grooming appointment '+reference(l),'Your groomer reported completion. Please use your private link to confirm whether the appointment was completed or report an issue. No grooming payment is handled on this site.\n\n'+url,url,l.partner_id||'');
}
async function finalizeCompletion(db,l,method){
 const p=l.partner_id?parsePartner(await db.prepare('SELECT * FROM partners WHERE id=?').bind(l.partner_id).first()):null;
 if(!p||l.test||!l.appointment)return false;
 const now=tick();
 const result=await db.prepare("UPDATE leads SET status='Completed',partner_status='Verified',verified_at=?,verification_method=?,fee_cents=0,payment_status='Not due',billing_state='Review',updated_at=? WHERE id=? AND status='Booked' AND partner_id=? AND (partner_status='Completion reported' OR ?='Owner verified') AND verified_at=''").bind(now,method,now,l.id,l.partner_id,method).run();
 if(!changed(result))return false;
 await notice(db,l,'Owner completion',OWNER_EMAIL,'Completed referral '+reference(l),'Request '+reference(l)+' is verified completed. Review payment by the customer, first-appointment eligibility, signed terms and free allowance before weekly billing. No referral fee is due yet.');
 await reconcile(db);
 return true;
}
async function customerInfo(db,token){if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;return db.prepare("SELECT * FROM leads WHERE verification_hash=? AND test=0").bind(await hash(token)).first()}
function publicStatus(l){return {can_withdraw:['Received','Unmatched','Matched'].includes(l.status),business:['Accepted','Booked','Completion reported','Completion disputed','Verified'].includes(l.partner_status)?l.partner:'',reference:reference(l),city:l.city,pet:l.pet,service:l.service,status:l.status,partner_status:l.partner_status,appointment:l.appointment,can_confirm:l.status==='Booked'&&l.partner_status==='Completion reported',completed:!!l.verified_at,disputed:l.partner_status==='Completion disputed'}}
async function rpc(request,db,admin){
 let b;try{b=await body(request)}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}},400)}
 const result=(r)=>json({jsonrpc:'2.0',id:b.id??null,result:r});
 const failure=(code,message)=>json({jsonrpc:'2.0',id:b.id??null,error:{code,message}});
 if(b.method==='server/discover')return result({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
 if(b.method==='initialize')return result({protocolVersion:'2026-07-28',serverInfo:{name:'Mobile Groomer Match',version:'1.0.0'},capabilities:{tools:{}}});
 if(b.method==='notifications/initialized')return new Response(null,{status:202});
 if(b.method==='tools/list')return result({tools:[
 {name:'matching_status',description:'Owner-only read-only matching pipeline counts, with no customer personal data.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'run_matching_cycle',description:'Owner-only: expire overdue offers and offer waiting customer requests exclusively to eligible approved groomers. Queues internal notification drafts only. No email or payment is sent.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}}
 ]});
 if(b.method==='tools/call'){if(!admin)return result({isError:true,content:[{type:'text',text:'Owner authorization required.'}]});try{let output;if(b.params?.name==='matching_status')output=await summary(db);else if(b.params?.name==='run_matching_cycle')output={...(await reconcile(db)),...(await summary(db))};else return failure(-32601,'Unknown tool');return result({content:[{type:'text',text:JSON.stringify(output)}]})}catch{return result({isError:true,content:[{type:'text',text:'Matching cycle failed; retry safely.'}]})}}
 return failure(-32601,'Method not found')
}
