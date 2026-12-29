// Billing is deliberately review-first. The owner's Stripe account is the system
// of record for real payment; no cards or automatic collection in this Worker.
const billRef=s=>'MGM-W-'+s.id.slice(0,12).toUpperCase();
const statementId=x=>visitId(x);
const cents=n=>'$'+(n/100).toFixed(2);
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
function businessDue(day){let d=day,n=0;while(n<3){d=addDays(d,1);if(![0,6].includes(new Date(d+'T12:00:00Z').getUTCDay()))n++}return d}
function hostedStripe(x){try{const u=new URL(x);return u.protocol==='https:'&&u.hostname==='invoice.stripe.com'&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith('/i/')&&x.length<=1200?u.href:''}catch{return ''}}
const stripeId=x=>typeof x==='string'&&/^in_[A-Za-z0-9_]{8,100}$/.test(x);
async function billAudit(db,s,l,action,note=''){await db.prepare('INSERT INTO billing_audit(id,statement_id,lead_id,action,note,created_at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),s||'',l||'',action,note,tick()).run()}
async function statement(db,id){if(!statementId(id))return null;return db.prepare('SELECT s.*,p.business,p.email AS partner_email FROM billing_statements s JOIN partners p ON p.id=s.partner_id WHERE s.id=?').bind(id).first()}
async function statementRows(db,partner=null){
 const sql='SELECT s.*,p.business,p.email AS partner_email FROM billing_statements s JOIN partners p ON p.id=s.partner_id'+(partner?' WHERE s.partner_id=?':'')+' ORDER BY s.created_at DESC LIMIT 300';
 const ss=(await db.prepare(sql).bind(...(partner?[partner]:[])).all()).results;
 const rows=(await db.prepare("SELECT id,partner_id,statement_id,service_day,fee_snapshot_cents,fee_cents,billing_state FROM leads WHERE statement_id IS NOT NULL"+(partner?' AND partner_id=?':'')+' ORDER BY service_day,id').bind(...(partner?[partner]:[])).all()).results;
 return ss.map(s=>({...s,reference:billRef(s),items:rows.filter(l=>l.statement_id===s.id).map(l=>({reference:reference(l),service_day:l.service_day,fee_cents:l.fee_cents,billing_state:l.billing_state}))}))
}
async function billingData(db,env){
 const partners=(await db.prepare('SELECT id,business,email,status,fee_cents,free_allowance,terms_reference FROM partners ORDER BY business').bind().all()).results;
 const reviews=(await db.prepare("SELECT l.id,l.partner_id,l.partner,l.verified_at,l.appointment,l.offer_sent_at,l.created_at,l.fee_snapshot_cents,l.billing_state,l.billing_note,l.service_day,l.fee_cents,l.payment_status,l.statement_id,p.terms_reference FROM leads l JOIN partners p ON l.partner_id=p.id WHERE l.test=0 AND l.status='Completed' AND l.verified_at!='' AND l.statement_id IS NULL AND (l.invoice_number='' OR l.billing_reviewed_at!='') ORDER BY l.verified_at LIMIT 500").bind().all()).results;
 const statements=await statementRows(db);
 const audit=(await db.prepare('SELECT * FROM billing_audit ORDER BY created_at DESC LIMIT 100').bind().all()).results;
 return {partners,reviews,statements,audit,today:localDay(),stripe_read_configured:typeof env.STRIPE_RESTRICTED_READ_KEY==='string'&&/^rk_live_/.test(env.STRIPE_RESTRICTED_READ_KEY),sender_configured:false}
}
async function reviewBilling(db,b){
 const l=await readLead(db,b?.id);if(!l||l.test||l.status!=='Completed'||!l.verified_at||!l.partner_id||l.statement_id||l.invoice_number)return json({error:'This referral is not available for billing review.'},409);
 if(b.action==='reopen'&&['Eligible','Free credit','Excluded'].includes(l.billing_state)&&validText(b.note,500,10)){
 const r=await db.prepare("UPDATE leads SET billing_state='Review',fee_cents=0,payment_status='Not due',billing_note=?,service_day='',billing_reviewed_at='',updated_at=? WHERE id=? AND statement_id IS NULL AND invoice_number='' AND billing_state IN ('Eligible','Free credit','Excluded')").bind(clean(b.note,500),tick(),l.id).run();if(!changed(r))return json({error:'Referral is no longer available.'},409);await billAudit(db,'',l.id,'Review reopened',clean(b.note,500));return json({ok:true});
 }
 if(l.billing_state!=='Review')return json({error:'This referral has already been reviewed.'},409);
 if(!validText(b.note,500,10)||!['eligible','exclude'].includes(b.action))return json({error:'Record a concrete verification or exclusion reason.'},400);
 let state='Excluded',fee=0,day='';
 if(b.action==='eligible'){
  const unreviewed=await db.prepare("SELECT id FROM leads WHERE id!=? AND test=0 AND status='Completed' AND partner_id=? AND email=? AND verified_at!='' AND verified_at<? AND billing_state='Review' AND statement_id IS NULL AND invoice_number='' LIMIT 1").bind(l.id,l.partner_id,l.email,l.verified_at).first();
  if(unreviewed)return json({error:'Review the earlier appointment for this customer and groomer first.'},409);
  const p=await db.prepare('SELECT free_allowance,terms_reference,fee_cents FROM partners WHERE id=?').bind(l.partner_id).first();
  if(!p?.terms_reference||b.paid_first!==true||b.no_exclusions!==true||!dayOK(b.service_day)||b.service_day>localDay())return json({error:'Agreed partner terms, paid first appointment, no exclusions, and actual completed service date are required.'},400);
  day=b.service_day;const referral=localDay(new Date(l.offer_sent_at||l.created_at));if(day<referral||day>addDays(referral,60))return json({error:'Service date must be within 60 days of the referral. Exclude this referral if ineligible.'},400);
  const proposed=l.offer_sent_at?l.fee_snapshot_cents:p.fee_cents;
  const duplicate="EXISTS(SELECT 1 FROM leads earlier WHERE earlier.id!=leads.id AND earlier.test=0 AND earlier.partner_id=leads.partner_id AND earlier.email=leads.email AND earlier.status='Completed' AND (earlier.billing_state IN ('Eligible','Free credit') OR earlier.payment_status IN ('Unpaid','Paid')))";
  const free="(SELECT COUNT(*) FROM leads prev WHERE prev.partner_id=leads.partner_id AND prev.test=0 AND prev.billing_state='Free credit') < (SELECT free_allowance FROM partners WHERE id=leads.partner_id)";
  const r=await db.prepare(`UPDATE leads SET billing_state=CASE WHEN ${duplicate} THEN 'Excluded' WHEN ${free} THEN 'Free credit' WHEN ?=0 THEN 'Free credit' ELSE 'Eligible' END,fee_cents=CASE WHEN ${duplicate} OR ${free} THEN 0 ELSE ? END,billing_note=?,service_day=?,billing_reviewed_at=?,updated_at=? WHERE id=? AND billing_state='Review' AND statement_id IS NULL AND invoice_number=''`).bind(proposed,proposed,clean(b.note,500),day,tick(),tick(),l.id).run();
  if(!changed(r))return json({error:'Review was already recorded.'},409);
  const fresh=await readLead(db,l.id);state=fresh.billing_state;fee=fresh.fee_cents;if(state==='Excluded')await db.prepare("UPDATE leads SET payment_status='Waived',billing_note=? WHERE id=? AND billing_state='Excluded'").bind('Duplicate customer/partner referral. '+clean(b.note,450),l.id).run();
 }else{
  const r=await db.prepare("UPDATE leads SET billing_state='Excluded',fee_cents=0,payment_status='Waived',billing_note=?,billing_reviewed_at=?,updated_at=? WHERE id=? AND billing_state='Review' AND statement_id IS NULL AND invoice_number=''").bind(clean(b.note,500),tick(),tick(),l.id).run();if(!changed(r))return json({error:'Review was already recorded.'},409);
 }
 await billAudit(db,'',l.id,'Review '+state,clean(b.note,500));return json({ok:true,state,fee_cents:fee})
}
async function draftStatement(db,b){
 if(!b)return json({error:"Missing draft."},400);
 if(!statementId(b.id)||!statementId(b.partner_id)||!dayOK(b.through_day)||b.through_day>localDay())return json({error:'Choose partner and statement through-date.'},400);
 if(new Date(b.through_day+'T12:00:00Z').getUTCDay()!==0)return json({error:'Select a Sunday period end (prior Sunday for weekly billing).'},400);
 const prior=await statement(db,b.id);if(prior)return prior.partner_id===b.partner_id&&prior.through_day===b.through_day&&prior.status!=='Void'?json({ok:true,id:prior.id}):json({error:'This reference was already used. Refresh before creating a draft.'},409);
 const p=await db.prepare('SELECT * FROM partners WHERE id=?').bind(b.partner_id).first();if(!p?.terms_reference)return json({error:'Record agreed terms for this partner first.'},400);
 const condition="partner_id=? AND test=0 AND status='Completed' AND billing_state IN ('Eligible','Free credit') AND statement_id IS NULL AND invoice_number='' AND service_day!='' AND service_day<=?";
 await db.batch([
 db.prepare(`INSERT INTO billing_statements(id,partner_id,through_day,created_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM leads WHERE ${condition})`).bind(b.id,p.id,b.through_day,tick(),p.id,b.through_day),
 db.prepare(`UPDATE leads SET statement_id=? WHERE ${condition} AND EXISTS(SELECT 1 FROM billing_statements WHERE id=?)`).bind(b.id,p.id,b.through_day,b.id),
 db.prepare("UPDATE billing_statements SET total_cents=COALESCE((SELECT SUM(fee_cents) FROM leads WHERE statement_id=?),0) WHERE id=?").bind(b.id,b.id)]);
 const s=await statement(db,b.id);if(!s)return json({error:'No reviewed, unbilled referrals through that Sunday.'},409);
 await billAudit(db,s.id,'','Statement drafted');return json({ok:true,id:s.id},201)
}
async function settleStatement(db,s,ref,method){
 if(!['Review','Overdue'].includes(s.status)||s.total_cents<1)return false;
 if(await db.prepare("SELECT id FROM billing_statements WHERE payment_reference=? AND status='Paid' AND id!=?").bind(ref,s.id).first())return false;
 const now=tick();
 await db.batch([
 db.prepare("UPDATE billing_statements SET status='Paid',paid_at=?,payment_reference=?,note=? WHERE id=? AND status IN ('Review','Overdue')").bind(now,ref,method,s.id),
 db.prepare("UPDATE leads SET payment_status='Paid',paid_at=?,payment_reference=?,updated_at=? WHERE statement_id=? AND fee_cents>0 AND payment_status='Unpaid' AND EXISTS(SELECT 1 FROM billing_statements WHERE id=? AND status='Paid' AND payment_reference=?)").bind(now,ref,now,s.id,s.id,ref)]);
 const fresh=await statement(db,s.id);if(fresh?.status!=='Paid'||fresh.payment_reference!==ref)return false;
 await db.prepare("UPDATE notifications SET status='Dismissed' WHERE status='Pending' AND id LIKE ?").bind(s.id+':billing:%').run();
 await billAudit(db,s.id,'','Payment reconciled',method+' · '+ref);return true
}
async function stripeRead(env,id){const key=env.STRIPE_RESTRICTED_READ_KEY;if(typeof key!=='string'||!/^rk_live_/.test(key))throw Error('Connect a live Stripe restricted read-only invoices key first.');const res=await fetch('https://api.stripe.com/v1/invoices/'+id,{headers:{Authorization:'Bearer '+key},redirect:'error'});if(!res.ok)throw Error('Stripe lookup failed. Verify restricted invoice read access.');return res.json()}
async function statementAction(db,env,b){
 const s=await statement(db,b?.id);if(!s)return json({error:'Statement not found.'},404);const now=tick();
 if(b.action==='attach'){
  const url=hostedStripe(b.url);if(s.status!=='Draft'||s.total_cents<1||!stripeId(b.invoice_id)||!url||b.amount_cents!==s.total_cents||b.attest!==true)return json({error:'Draft, unique Stripe invoice ID, hosted invoice URL, exact statement total and confirmation required.'},400);
  if(s.invoice_id&&(s.invoice_id!==b.invoice_id||s.hosted_url!==url))return json({error:'An invoice is already attached. Void it before replacing it.'},409);
  const previous=await db.prepare("SELECT id FROM billing_statements WHERE invoice_id=? AND id!=?").bind(b.invoice_id,s.id).first();if(previous)return json({error:'Stripe invoice already linked.'},409);
  const applied=await db.prepare("UPDATE billing_statements SET invoice_id=?,hosted_url=? WHERE id=? AND status='Draft' AND invoice_id='' AND NOT EXISTS(SELECT 1 FROM billing_statements WHERE invoice_id=? OR hosted_url=?)").bind(b.invoice_id,url,s.id,b.invoice_id,url).run();if(!changed(applied))return json({error:'This invoice or hosted link is already in use. Refresh statements.'},409);await billAudit(db,s.id,'','Stripe invoice linked',b.invoice_id);return json({ok:true})
 }
 if(b.action==='issue'){
  if(s.status!=='Draft'||b.attest!==true||!dayOK(b.sent_day)||b.sent_day>localDay()||b.sent_day<localDay(new Date(s.created_at))||s.total_cents>0&&(!s.invoice_id||!s.hosted_url))return json({error:'Attach the Stripe invoice (if chargeable), and confirm actual delivery date.'},400);
  const due=businessDue(b.sent_day);const d=dayOK(b.due_day)&&b.due_day>=due?b.due_day:due;
  await db.batch([db.prepare("UPDATE billing_statements SET status=?,sent_day=?,due_day=? WHERE id=? AND status='Draft'").bind(s.total_cents?'Review':'No charge',b.sent_day,d,s.id),db.prepare("UPDATE leads SET payment_status=CASE WHEN fee_cents>0 THEN 'Unpaid' ELSE 'Waived' END,invoice_number=?,fee_due_at=CASE WHEN fee_cents>0 THEN ? ELSE '' END,updated_at=? WHERE statement_id=? AND EXISTS(SELECT 1 FROM billing_statements WHERE id=? AND status IN ('Review','No charge'))").bind(billRef(s),new Date(Date.parse(midnight(addDays(d,1)))-1).toISOString(),now,s.id,s.id)]);
  await billAudit(db,s.id,'','Statement delivery recorded','Due '+d);return json({ok:true,due_day:d})
 }
 if(b.action==='dispute'){
  if(!['Review','Overdue'].includes(s.status)||!validText(b.note,500,10))return json({error:'Outstanding statement and dispute reason required.'},400);
  await db.prepare("UPDATE billing_statements SET status='Disputed',note=? WHERE id=? AND status IN ('Review','Overdue')").bind(clean(b.note,500),s.id).run();
  await db.prepare("UPDATE notifications SET status='Dismissed' WHERE status='Pending' AND id LIKE ?").bind(s.id+':billing:%').run();await billAudit(db,s.id,'','Disputed',clean(b.note,500));return json({ok:true})
 }
 if(b.action==='resume'){
  if(s.status!=='Disputed'||!validText(b.note,500,10)||b.attest!==true)return json({error:'Document the agreed resolution before restoring this unchanged balance.'},400);
  const due=businessDue(localDay());await db.batch([db.prepare("UPDATE billing_statements SET status='Review',note=?,due_day=? WHERE id=? AND status='Disputed'").bind(clean(b.note,500),due,s.id),db.prepare("UPDATE leads SET fee_due_at=?,updated_at=? WHERE statement_id=? AND payment_status='Unpaid' AND EXISTS(SELECT 1 FROM billing_statements WHERE id=? AND status='Review')").bind(new Date(Date.parse(midnight(addDays(due,1)))-1).toISOString(),now,s.id,s.id)]);await billAudit(db,s.id,'','Dispute resolved',clean(b.note,500));return json({ok:true})
 }
 if(b.action==='manual-paid'){
  if(!['Review','Overdue'].includes(s.status))return json({error:'Only an issued, undisputed statement can be settled.'},409);
  if(!s.invoice_id||b.amount_cents!==s.total_cents||b.attest!==true||!validText(b.reference,300,5))return json({error:'Verify the actual full Stripe payment, amount and payment reference.'},400);
  return await settleStatement(db,s,clean(b.reference,300),'Owner verified Stripe payment')?json({ok:true}):json({error:'Statement is not collectible or already settled.'},409)
 }
 if(b.action==='stripe-sync'){
  if(!s.invoice_id||!['Review','Overdue'].includes(s.status))return json({error:'An issued, undisputed invoice is required.'},409);
  let v;try{v=await stripeRead(env,s.invoice_id)}catch(e){return json({error:e.message},503)}
  if(v.id!==s.invoice_id||v.livemode!==true||v.currency!=='usd'||v.metadata?.mgm_statement_id!==billRef(s)||v.customer_email?.toLowerCase()!==s.partner_email.toLowerCase()||v.total!==s.total_cents)return json({error:'Stripe invoice does not match statement, recipient, currency and total.'},409);
  if(v.status!=='paid'||v.amount_paid!==s.total_cents||v.amount_remaining!==0)return json({error:'Stripe has not confirmed the full payment.'},409);
  return await settleStatement(db,s,s.invoice_id,'Stripe API verified paid')?json({ok:true}):json({error:'Statement could not be reconciled.'},409)
 }
 if(b.action==='void'){
  if(!['Draft','Review','Overdue','Disputed'].includes(s.status)||!validText(b.note,500,10)||(s.invoice_id&&b.attest!==true))return json({error:'Confirm Stripe invoice was voided or removed in Stripe; enter reason.'},400);
  await db.batch([db.prepare("UPDATE billing_statements SET status='Void',note=? WHERE id=? AND status IN ('Draft','Review','Overdue','Disputed')").bind(clean(b.note,500),s.id),db.prepare("UPDATE leads SET statement_id=NULL,invoice_number='',fee_due_at='',payment_status='Not due',billing_state=CASE WHEN ?='Disputed' THEN 'Review' ELSE billing_state END,fee_cents=CASE WHEN ?='Disputed' THEN 0 ELSE fee_cents END WHERE statement_id=? AND EXISTS(SELECT 1 FROM billing_statements WHERE id=? AND status='Void')").bind(s.status,s.status,s.id,s.id)]);
  await db.prepare("UPDATE notifications SET status='Dismissed' WHERE status='Pending' AND id LIKE ?").bind(s.id+':billing:%').run();await billAudit(db,s.id,'','Voided',clean(b.note,500));return json({ok:true})
 }
 return json({error:'Unknown statement action.'},400)
}
async function prepareBillingReminders(db){
 const day=localDay();const rows=(await db.prepare("SELECT s.*,p.email AS partner_email,p.business FROM billing_statements s JOIN partners p ON p.id=s.partner_id WHERE s.status IN ('Review','Overdue') AND s.total_cents>0 AND s.due_day<=?").bind(day).all()).results;let queued=0;
 for(const s of rows){
  const late=day>s.due_day,event=late?'Overdue invoice':'Invoice due today';
  if(late)await db.prepare("UPDATE billing_statements SET status='Overdue' WHERE id=? AND status='Review'").bind(s.id).run();
  // At most one due-day and one overdue draft per review cycle. Do not send.
  const key=s.id+':billing:'+event+':'+s.due_day;const body='Hello '+s.business+',\n\nReminder about Mobile Groomer Match statement '+billRef(s)+' for '+cents(s.total_cents)+'. Due date: '+s.due_day+'. If you have already paid, thank you; otherwise please review your Stripe invoice. Contact us if a line item needs review.\n\n'+s.hosted_url;
  const result=await db.prepare("INSERT OR IGNORE INTO notifications(id,lead_id,event_type,recipient,subject,message,action_url,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM billing_statements WHERE id=? AND status IN ('Review','Overdue'))").bind(key,'',event,s.partner_email,event+' · '+billRef(s),body,s.hosted_url,tick(),s.id).run();if(changed(result))queued++;
 }
 return {queued,checked:rows.length}
}
