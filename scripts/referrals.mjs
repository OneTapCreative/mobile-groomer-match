// Run inside the isolated in-memory test harness. No calls to the published instance.
export async function checkProgram({assert,sql,call,p,owner,partner,review,lid,sunday}){
 const join=async()=>await (await call('/join')).text();
 const report=async()=>await (await call('/api/admin','GET',null,owner)).json();
 const panel=await (await call('/dashboard','GET',null,owner)).text();
 assert.ok(panel.includes('utm_campaign=founding_pilot'));assert.ok(!panel.includes('<!--SHARE_JOIN_URL-->'));
 assert.match(await join(),/No referral fee for your first 3 new clients/);
 const apply=async i=>{
  const email='demo-program-'+i+'@example.org';
  const response=await call('/api/apply','POST',{...p,email,business:'Mobile studio '+i,capacity:0,referral_plan:'founding',fee_cents:1,free_allowance:99,status:'Approved'});
  assert.equal(response.status,201);
  const {id}=await response.json();
  const app=sql.prepare('SELECT * FROM partners WHERE id=?').get(id);
  assert.equal(app.referral_plan,'applicant');assert.equal(app.status,'Pending');assert.equal(app.fee_cents,0);assert.equal(app.free_allowance,3);
  return {id,email};
 };
 const save=(id,data,user=owner)=>call('/api/admin/partners/'+id,'PATCH',data,user);
 const agreement=(i,standard=false)=>({status:'Approved',capacity:0,fee_cents:standard?2000:1500,free_allowance:3,terms_reference:'signed ref '+i,plan:standard?'standard':'founding',confirm_signed:true});
 const check=async(r,status)=>assert.equal(r.status,status,r.status===status?'':await r.text());
 const intro=await join();assert.ok(!intro.match(/__[A-Z_]+__/));assert.match(intro,/10 of 10/);assert.ok(intro.includes('$15')&&intro.includes('$20'));
 const js=intro.match(/<script>([\s\S]+)<\/script>/)[1];
 const cost=new Function(js.slice(0,js.indexOf('function showExample'))+';return introductoryFees')();
 assert.equal(cost(0,20,3),0);assert.equal(cost(3,15,3),0);assert.equal(cost(4,20,3),20);assert.equal(cost(8,15,3),75);
 const planScript=(await (await call('/growth','GET',null,owner)).text()).match(/function modelValues\([\s\S]*?\n\}/)[0];
 const model=new Function(planScript+';return modelValues')();
 assert.equal(model(3,0,3,3).founding,0);assert.equal(model(3,0,4,3).founding,45);assert.equal(model(10,10,10,0).standard,2000);
 const apps=[];for(let j=0;j<11;j++)apps.push(await apply(j));
 assert.equal((await report()).program.offer.taken,0);
 await check(await save(apps[0].id,agreement(0),partner),403);
 for(const patch of [{confirm_signed:false},{fee_cents:999},{terms_reference:''},{free_allowance:1},{plan:'standard'}]){
  assert.notEqual((await save(apps[0].id,{...agreement(0),...patch})).status,200);
 }
 for(let i=0;i<9;i++)await check(await save(apps[i].id,agreement(i)),200);
 assert.match(await join(),/1 of 10/);
 await check(await save(apps[9].id,agreement(1)),409);
 await check(await save(apps[9].id,agreement(9)),200);
 await check(await save(apps[10].id,agreement(10)),409);
 const stillPending=sql.prepare('SELECT * FROM partners WHERE id=?').get(apps[10].id);assert.equal(stillPending.status,'Pending');assert.equal(stillPending.terms_reference,'');
 await check(await save(apps[10].id,agreement(10,true)),200);
 await check(await save(apps[0].id,{...agreement(0),status:'Paused'}),200);
 assert.match(await join(),/Standard rate applies/);
 await check(await save(apps[0].id,{...agreement(0,true)}),409);
 await check(await save(apps[0].id,{...agreement(0),free_allowance:4}),409);
 await check(await save(apps[0].id,{...agreement(0),terms_reference:'swap-agreement'}),409);
 await check(await save(apps[0].id,agreement(0)),200);
 const extra=await apply(11);
 sql.prepare('UPDATE partners SET business=? WHERE id=?').run('  MOBILE STUDIO 0 ',extra.id);
 await check(await save(extra.id,agreement(11,true)),409);
 const d=sql.prepare('SELECT * FROM leads WHERE id=?').get(lid);
 for(const i of [0,10]){
  const partner=apps[i],fee=i===0?1500:2000;
  const view=async()=>await (await call('/api/partner','GET',null,partner.email)).json();
  assert.equal((await view()).partner.progress.left,3);
  assert.ok(!('terms_reference' in (await view()).partner));
  const visit=(j,days=0)=>{
   const rid=crypto.randomUUID(),now=new Date().toISOString();
   const sent=new Date(sunday+'T18:00:00Z');sent.setUTCDate(sent.getUTCDate()-days);
   sql.prepare("INSERT INTO leads(id,owner_id,created_at,updated_at,zip,pet,breed,size,service,needs,timing,test,customer_name,email,phone,city,pet_name,contact_pref,consent_at,notes,partner_id,partner,status,partner_status,verified_at,offer_sent_at,fee_snapshot_cents) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(rid,'sample',now,now,d.zip,d.pet,d.breed,d.size,d.service,d.needs,d.timing,0,'Example','first-'+j+'@example.org','',d.city,d.pet_name,'Email',now,'',partner.id,'Mobile studio '+i,'Completed','Verified',now,sent.toISOString(),fee);
   return rid;
  };
  const missed=visit('miss');
  assert.equal((await review(missed,{paid_first:false})).status,400);
  assert.equal((await review(missed,{action:'exclude',note:'Cancelled, no paid appointment.'})).status,200);
  const late=visit('late',61);assert.equal((await review(late)).status,400);
  assert.equal((await review(late,{action:'exclude'})).status,200);
  assert.equal((await view()).partner.progress.left,3);
  for(let j=0;j<4;j++){
   const id=visit(j,j===0?60:0),response=await review(id);
   await check(response,200);
   const item=await response.json();
   assert.equal(item.state,j<3?'Free credit':'Eligible');
   assert.equal(item.fee_cents,j<3?0:fee);
   assert.equal((await review(id)).status,409);
   if(!j)assert.equal((await (await review(visit(j))).json()).state,'Excluded');
   assert.equal((await view()).partner.progress.left,Math.max(2-j,0));
  }
  assert.equal((await view()).partner.progress.billable,1);
  await check(await save(partner.id,{...agreement(i,!!i),status:'Paused'}),200);
  await check(await save(partner.id,agreement(i,!!i)),200);
  assert.equal((await view()).partner.progress.left,0);
 }
 const r=(await report()).program;
 assert.equal(r.offer.taken,10);assert.equal(r.offer.rate,2000);assert.equal(r.founders,10);assert.equal(r.completed_intro,1);
 assert.equal(r.billable,2);assert.equal(r.collected,0);assert.equal(r.converted,0);
 console.log('PASS: 10 founding approvals, stale or incorrect terms blocked, 11th standard, price lock, duplicate screening, isolated credits, day 60 vs. 61, exclusions, $15/$20 fourth visits, dashboard totals and example calculators.');
}
