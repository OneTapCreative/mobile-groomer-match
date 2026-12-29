// Isolated fixtures only. Never invoke a remote endpoint or mark a real statement paid.
export async function testProfit({assert,sql,call,owner,partner}){
 const month='2023-03',url='/api/admin/growth/month';
 const view=async(m=month)=> (await call(url+'?month='+m,'GET',null,owner)).json();
 const save=(other,budget=15000)=>call(url,'PATCH',{month,budget_cents:budget,other_cents:other},owner);
 for(const user of [null,partner]){
  assert.equal((await call(url,'GET',null,user)).status,403);
  assert.equal((await call(url,'PATCH',{month,budget_cents:1,other_cents:0},user)).status,403);
  assert.equal((await call('/growth','GET',null,user)).status,403);
 }
 assert.equal((await call(url,'PATCH',{month,budget_cents:0,other_cents:0},owner,'https://untrusted.example')).status,403);
 for(const m of ['2023-00','2023-13','2099-01','2023-4','2023-03-01'])
  assert.equal((await call(url+'?month='+m,'GET',null,owner)).status,400);
 for(const n of [-1,1.5,'150',100000001]){
  assert.equal((await save(0,n)).status,400);assert.equal((await save(n)).status,400);
 }
 const initial=await view();
 assert.equal(initial.budget,15000);assert.equal(initial.other,null);assert.equal(initial.profit,null);
 assert.equal(initial.target,100000);assert.equal(initial.required,115000);assert.equal(initial.gap,115000);
 assert.equal(initial.revenue,0);
 const program=async()=> (await (await call('/api/admin','GET',null,owner)).json()).program;
 const old=await program();
 assert.equal(old.credits_used,6);assert.equal(old.credits_left,27);assert.equal(old.graduates,2);assert.equal(old.paying,0);
 sql.exec('SAVEPOINT profit_only');
 try{
  const first='2023-03-01T08:00:00.000Z',next='2023-04-01T07:00:00.000Z';
  const add=sql.prepare(`INSERT INTO leads(id,owner_id,created_at,updated_at,zip,pet,breed,size,service,needs,timing,test,status,fee_cents,payment_status,paid_at)
   VALUES(?, 'test', ?, ?, '95206','Dog','', 'Under 20 lbs','Full groom','None / not sure','Flexible',?,?,?,?,?)`);
  function line(n,amount,time=first,test=0,status='Completed',payment='Paid'){add.run('profit-'+n,first,first,test,status,amount,payment,time)}
  for(let j=0;j<70;j++)line(j,j<50?1500:2000,j===69?'2023-04-01T06:59:59.999Z':first);
  line(70,2000,next);line(71,2000,'2023-03-01T07:59:59.999Z');
  line(72,2000,first,1);line(73,2000,first,0,'Cancelled');line(74,1500,first,0,'Completed','Unpaid');line(75,0);
  sql.prepare("INSERT INTO acquisition_costs(id,day,channel,amount_cents,created_at) VALUES('profit-check','2023-03-31','Facebook',10000,?)").run(first);
  assert.equal((await save(5000)).status,200);
  const got=await view();
  assert.equal(got.acquisition,10000);assert.equal(got.paid,70);assert.equal(got.revenue,115000);
  assert.equal(got.profit,100000);assert.equal(got.gap,0);assert.equal(got.required,115000);
  assert.equal((await view('2023-04')).revenue,2000);assert.equal((await view('2023-02')).revenue,2000);
  assert.equal((await view('2023-02')).other,null);
  assert.equal((await save(5000,30000)).status,200);
  assert.equal((await view()).profit,100000);assert.equal((await view()).gap,15000);
  assert.equal((await save(0,0)).status,200);assert.equal((await view()).profit,105000);
  assert.equal((await save(null)).status,200);assert.equal((await view()).profit,null);
  assert.deepEqual(await program(),old);
 }finally{sql.exec('ROLLBACK TO profit_only; RELEASE profit_only')}
 console.log('PASS: owner-only KPIs, three-credit progress, configurable budget, expense confirmation, Pacific month boundaries, cash exclusions, $1,000 profit and unchanged partner charges.');
}
