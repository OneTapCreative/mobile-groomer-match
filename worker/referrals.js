// Terms become binding in the product only after owner review of a separate, signed agreement.
// Existing records have no plan code; their individual agreements are never reclassified.
const PLAN_LIMIT=10, INTRO=3, RATES={founding:1500,standard:2000};
const planLabel=code=>({founding:'Founding',standard:'Standard',applicant:'Awaiting approval'})[code]||'Existing agreement';
const planCount="(SELECT COUNT(*) FROM partners WHERE referral_plan='founding')";
const nextPlan="CASE WHEN "+planCount+" < "+PLAN_LIMIT+" THEN 'founding' ELSE 'standard' END";
async function referralOffer(db){
 const {taken}=await db.prepare('SELECT '+planCount+' AS taken').bind().first();
 const code=taken<PLAN_LIMIT?'founding':'standard';
 return {code,limit:PLAN_LIMIT,taken,remaining:Math.max(0,PLAN_LIMIT-taken),rate:RATES[code],credits:INTRO};
}
function joinOffer(h,plan){
 return h.replaceAll('__FOUNDER_COUNT__',String(plan.limit)).replaceAll('__FREE_VISITS__',String(plan.credits))
 .replaceAll('__FOUNDER_FEE__',String(RATES.founding/100)).replaceAll('__STANDARD_FEE__',String(RATES.standard/100))
 .replaceAll('__PLAN_NOTE__',plan.remaining?'Founding rate available · '+plan.remaining+' of '+plan.limit+' spots open':'Founding spots filled · Standard rate applies to new approvals')
 .replaceAll('__CURRENT_RATE__',String(plan.rate/100));
}
// A conditional UPDATE assigns the last spot and freezes the agreement in one DB operation.
// Never switch an agreement to another price just because the cohort filled during review.
async function updateAgreement(db,old,b,terms,allowance,now){
 const code=old.referral_plan, reference=clean(terms,300);
 if(code==='applicant'){
  if(b.status!=='Approved'){
   if(reference)return json({error:'Enter the signed reference only when approving at the confirmed rate.'},400);
   const pending=await db.prepare("UPDATE partners SET status=?,capacity=?,updated_at=? WHERE id=? AND referral_plan='applicant'").bind(b.status,b.capacity,now,old.id).run();
   if(!changed(pending))return json({error:'Application changed. Refresh the dashboard.'},409);
   return json({ok:true});
  }
  const plan=await referralOffer(db);
  if(!Object.hasOwn(RATES,b.plan)||b.plan!==plan.code||b.fee_cents!==plan.rate||allowance!==INTRO||b.confirm_signed!==true||!validText(reference,300,5)){
   return json({error:'Refresh and verify the signed '+plan.code+' terms: 3 free, then '+cents(plan.rate)+'. Confirm the agreement and business identity.'},409);
  }
  const result=await db.prepare(`UPDATE partners SET status='Approved',capacity=?,referral_plan=?,fee_cents=?,free_allowance=?,terms_reference=?,updated_at=?
   WHERE id=? AND referral_plan='applicant' AND (${nextPlan})=?
   AND NOT EXISTS (SELECT 1 FROM partners other WHERE other.id!=? AND (other.referral_plan IN ('founding','standard') OR other.terms_reference!='')
    AND (lower(trim(other.business))=lower(trim(?)) OR lower(trim(other.terms_reference))=lower(trim(?))))`)
   .bind(b.capacity,b.plan,plan.rate,INTRO,reference,now,old.id,b.plan,old.id,old.business,reference).run();
  if(!changed(result))return json({error:'Approval not saved. Check for a duplicate business, reused agreement or changed rate. Refresh before confirming.'},409);
 }else{
  if(code&&(b.fee_cents!==old.fee_cents||allowance!==old.free_allowance||reference!==old.terms_reference||(b.plan!==undefined&&b.plan!==code))){
   return json({error:'This business already has locked referral terms. Status and capacity can change, but not pricing or credits.'},409);
  }
  if(!code&&(old.status==='Approved'||old.terms_reference)&&(b.fee_cents!==old.fee_cents||allowance!==old.free_allowance||reference!==old.terms_reference)){
   return json({error:'Preserve the existing signed agreement. Repricing is not part of this program.'},409);
  }
  const r=await db.prepare('UPDATE partners SET status=?,capacity=?,fee_cents=?,free_allowance=?,terms_reference=?,updated_at=? WHERE id=? AND referral_plan=? AND terms_reference=?').bind(b.status,b.capacity,b.fee_cents,allowance,reference,now,old.id,code,old.terms_reference).run();
  if(!changed(r))return json({error:'Partner agreement changed. Please refresh.'},409);
 }
 await reconcile(db);
 return json({ok:true});
}
const referralCounts=`SELECT partner_id,
 SUM(CASE WHEN billing_state='Free credit' THEN 1 ELSE 0 END) AS credits_used,
 SUM(CASE WHEN billing_state='Eligible' AND fee_cents>0 THEN 1 ELSE 0 END) AS billable,
 SUM(CASE WHEN billing_state='Eligible' AND payment_status='Paid' THEN fee_cents ELSE 0 END) AS collected_cents
 FROM leads WHERE test=0 AND status='Completed'`;
function rateSummary(p,counts={}){
 const used=Number(counts?.credits_used||0);
 return {label:planLabel(p.referral_plan),used,left:Math.max(0,p.free_allowance-used),billable:Number(counts?.billable||0),collected:Number(counts?.collected_cents||0)};
}
async function partnerProgress(db,p){
 return rateSummary(p,await db.prepare(referralCounts+' AND partner_id=? GROUP BY partner_id').bind(p.id).first());
}
async function programReport(db){
 const offer=await referralOffer(db);
 const stats=(await db.prepare(`SELECT p.id,p.status,p.referral_plan,p.free_allowance,a.credits_used,a.billable,a.collected_cents
 FROM partners p LEFT JOIN (${referralCounts} GROUP BY partner_id) a ON a.partner_id=p.id`).bind().all()).results;
 const enrolled=stats.filter(p=>['founding','standard'].includes(p.referral_plan)),active=enrolled.filter(p=>p.status==='Approved');
 const pilot=active.filter(p=>p.referral_plan==='founding');
 // Use the same reviewed credits as the partner portal, not offers or bookings.
 const progress=active.map(p=>rateSummary(p,p));
 const graduates=progress.filter(p=>p.left===0);
 return {offer,credits_used:progress.reduce((n,p)=>n+p.used,0),credits_left:progress.reduce((n,p)=>n+p.left,0),
  graduates:graduates.length,paying:graduates.filter(p=>p.collected>0).length,approved:active.length,founders:pilot.length,completed_intro:pilot.filter(p=>p.credits_used>=INTRO).length,
  converted:pilot.filter(p=>p.collected_cents>0).length,
  billable:enrolled.reduce((n,p)=>n+(p.billable||0),0),collected:enrolled.reduce((n,p)=>n+(p.collected_cents||0),0),
  byPartner:new Map(stats.map(p=>[p.id,rateSummary(p,p)]))};
}
