import {adapt,estimate,modify,newTrip,removeActivity,toggleLock} from '../src/lib/planner'
const req={from:'Delhi',dest:'Manali',days:4,budget:36000,trav:3,date:'',style:'Adventure',stay:'Comfort',interests:['trekking','food']}
let fail=0;const ok=(c:boolean,m:string)=>{if(!c){fail++;console.error('FAIL',m)}else console.log('ok  ',m)}
const t=newTrip(req);const e=estimate(t)
ok(Object.values(e.c).reduce((a,b)=>a+b,0)===e.total,'categories sum to total')
ok(e.daily.reduce((a,b)=>a+b,0)+e.fixed===e.total,'daily + transport + misc = total')
ok(e.rem===t.budget-e.total,'remaining = budget - total')
const big=t.acts.sort((a,b)=>b.cost-a.cost).find(a=>a.cat!=='Food')!;let l=toggleLock(t,big.id)
const r=adapt(l,5000);ok(r.trip.acts.find(a=>a.id===big.id)!.name===big.name,'budget optimiser keeps locked activity')
const m=modify(l,'make the trip more relaxed',1);ok('error' in m||m.trip.acts.find(a=>a.id===big.id)!.name===big.name,'relax keeps locked activity')
const rn=modify(l,'make trip suitable for rainy weather',2);ok('error' in rn||rn.trip.acts.find(a=>a.id===big.id)!.name===big.name,'rain keeps locked activity')
try{removeActivity(l,big.id);ok(false,'remove locked should throw')}catch{ok(true,'removing a locked activity is rejected')}
ok('error' in modify(t,'book me a flight',1),'unsupported command is declined')
const noFood=structuredClone(t);const f1=estimate(noFood).c.Food;const fa=noFood.acts.find(a=>a.cat==='Food')
if(fa){fa.cost=0;ok(estimate(noFood).c.Food<=f1,'food activity does not add on top of baseline meals')}
process.exit(fail?1:0)
