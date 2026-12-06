import type {Activity,Alternative,Cat,Expense,ModifyResult,PoolItem,Slot,Trip,TripRequest,Weather} from '../types'
import {DESTS,poolFor} from '../data'
export const STAYS=['Budget','Comfort','Premium']
export const STAY_LABEL=['Budget stay','Comfort stay','Premium stay']
export const TIER=[900,2400,6000]   // INR per room per night (illustrative)
export const FOOD=[700,1000,1800]   // INR per person per day (3 meals, illustrative)
export const LOCAL=500              // INR per day, group
export const TM:Record<Slot,string>={M:'09:00',A:'13:30',E:'17:30'}
export const SLOT:Record<Slot,string>={M:'Morning',A:'Afternoon',E:'Evening'}
const IC:Record<string,Cat[]>={nature:['Nature'],food:['Food'],shopping:['Shopping'],sightseeing:['Culture'],trekking:['Adventure','Nature'],photography:['Nature','Culture'],'local experiences':['Food','Culture']}
export const INTERESTS=Object.keys(IC)
export const STYLES=['Adventure','Relaxation','Cultural','Budget','Luxury','Family']
export const uid=()=>Math.random().toString(36).slice(2,8)
export const sortActs=(a:Activity[])=>[...a].sort((x,y)=>x.day-y.day||'MAE'.indexOf(x.slot)-'MAE'.indexOf(y.slot))
export function activityTime(trip:Trip,activity:Activity):string{
 const [hour,minute]=TM[activity.slot].split(':').map(Number)
 let time=hour*60+minute
 for(const item of trip.acts){
  if(item.id===activity.id)break
  if(item.day===activity.day&&item.slot===activity.slot)time+=Math.round(item.dur*60)
 }
 return [Math.floor(time/60)%24,time%60].map(n=>String(n).padStart(2,'0')).join(':')
}
const mk=(p:PoolItem,day:number,slot:Slot=p.slot):Activity=>({...p,id:uid(),day,slot})
const note=(t:Trip,s:string)=>{t.dec=[...t.dec.slice(-9),s]}
const clone=(t:Trip):Trip=>structuredClone(t)
/** Single source of truth for every figure shown or exported. Food-category activities replace a baseline meal (no double counting). */
export function estimate(t:Trip):Expense{
 const nights=Math.max(1,t.days-1),rooms=Math.ceil(t.trav/2),stayNight=TIER[t.tier]*rooms,meal=FOOD[t.tier]/3
 let food=0,acts=0;const daily:number[]=[]
 for(let d=1;d<=t.days;d++){const day=t.acts.filter(a=>a.day===d),fa=day.filter(a=>a.cat==='Food')
  const f=Math.round(((3-Math.min(3,fa.length))*meal+fa.reduce((s,a)=>s+a.cost,0))*t.trav),x=day.filter(a=>a.cat!=='Food').reduce((s,a)=>s+a.cost,0)*t.trav
  food+=f;acts+=x;daily.push(f+x+LOCAL+(d<=nights?stayNight:0))}
 const transport=t.tr*t.trav,sub=transport+daily.reduce((a,b)=>a+b,0),misc=Math.round(sub*.05),total=sub+misc
 return{c:{Transportation:transport,Accommodation:stayNight*nights,Food:food,Activities:acts,'Local transport':LOCAL*t.days,Miscellaneous:misc},total,daily,fixed:transport+misc,rem:t.budget-total,nights,rooms}}
/** Prefer the persisted Python estimate for any server-calculated trip. */
export const displayedExpense=(t:Trip):Expense=>t.expense??estimate(t)
export const displayedInsights=(t:Trip,fmt:(n:number)=>string):string[]=>t.insights??explain(t,fmt)
export function sampleWeather(t:Pick<Trip,'dest'>,d:number):Weather & {temp:number;cond:string;rain:number}{const base:Record<string,number>={Manali:12,Coorg:22,Goa:31,Ooty:16,Munnar:18},r=d===2
 return{day:d,temp:(base[t.dest]??28)+(d%3)-(r?3:0),cond:r?'Rain showers':d%2?'Mostly sunny':'Partly cloudy',rain:r?70:d%2?10:25,sample:true,status:'demo',source:'Sample weather'}}
const freeAlt=(s:Slot):Partial<Activity>=>({name:{M:'Free: sunrise walk near your stay',A:'Free: self-guided heritage stroll',E:'Free: sunset at a public viewpoint'}[s],loc:'Near your stay',cat:s==='A'?'Culture':'Nature',dur:1.5,cost:0,desc:'Zero-cost swap chosen by the planner to protect your budget.',setting:s==='A'?'both':'outdoor',ref:undefined,coords:undefined,source:'generic',reason:undefined})
export function newTrip(r:TripRequest,rand=false,created=new Date().toISOString()):Trip{
 const tier=(r.style==='Budget'?0:r.style==='Luxury'?2:Math.max(0,STAYS.indexOf(r.stay))) as 0|1|2,m=r.interests.flatMap(i=>IC[i]??[])
 const t:Trip={...r,id:uid(),name:`${r.days}-day ${r.dest} ${r.style.toLowerCase()} trip`,tier,tr:DESTS.find(d=>d.n===r.dest)?.tr??3000,orig:r.budget,created,acts:[],dec:[]}
 const sc=(p:PoolItem)=>(m.includes(p.cat)?2:0)+(r.style==='Adventure'&&p.cat==='Adventure'?2:0)+(r.style==='Relaxation'&&(p.cat==='Leisure'||p.cat==='Nature')?2:0)+(r.style==='Cultural'&&p.cat==='Culture'?2:0)-(tier===0?p.cost/400:0)-(r.style==='Family'&&p.cat==='Adventure'&&p.cost>1000?2:0)+(rand?Math.random()*3:0)
 const used=new Set<string>(),P=poolFor(r.dest)
 for(let d=1;d<=r.days;d++)(['M','A','E'] as Slot[]).forEach(sl=>{const free=P.filter(x=>!used.has(x.name)).sort((a,b)=>sc(b)-sc(a)),c=free.find(x=>x.slot===sl)??free[0]??P[0];used.add(c.name);t.acts.push(mk(c,d,sl))})
 return adapt(t,r.budget).trip}
/** Budget optimiser: never touches locked activities, meals (Food category) or a kept hotel tier. */
export function adapt(src:Trip,nb:number):{trip:Trip;lines:string[]}{const t=clone(src),lines:string[]=[];t.budget=nb
 const cand=()=>t.acts.filter(a=>a.cost>0&&!a.lock&&a.cat!=='Food').sort((x,y)=>y.cost-x.cost)[0]
 for(let g=0;estimate(t).total>nb&&g<80;g++){const a=cand()
  if(a&&a.cost>=1000){lines.push(`Replaced ${a.name} with a free alternative`);Object.assign(a,freeAlt(a.slot));continue}
  if(t.tier>0&&!t.keepStay){t.tier=(t.tier-1) as 0|1|2;lines.push(`Moved accommodation to ${STAY_LABEL[t.tier]}`);continue}
  if(!a)break;lines.push(`Replaced ${a.name} with a free alternative`);Object.assign(a,freeAlt(a.slot))}
 if(!t.keepStay&&t.tier<2&&estimate(t).total<=nb*.62){const up=clone(t);up.tier=(t.tier+1) as 0|1|2;if(estimate(up).total<=nb){t.tier=up.tier;lines.push(`Upgraded accommodation to ${STAY_LABEL[t.tier]}`)}}
 if(lines.length)note(t,`Budget ${nb}: ${lines.join('; ')}`);return{trip:t,lines}}
export function regenDay(src:Trip,d:number):Trip{const t=clone(src),keep=t.acts.filter(a=>a.day===d&&a.lock),used=new Set(t.acts.filter(a=>a.day!==d).map(a=>a.name)),P=poolFor(t.dest).filter(x=>!used.has(x.name)).sort(()=>Math.random()-.5)
 t.acts=t.acts.filter(a=>a.day!==d||a.lock);(['M','A','E'] as Slot[]).forEach(sl=>{if(keep.some(k=>k.slot===sl))return;const c=P.find(x=>x.slot===sl)??P[0];if(c){P.splice(P.indexOf(c),1);t.acts.push(mk(c,d,sl))}})
 note(t,`Regenerated day ${d}${keep.length?` (kept ${keep.length} locked)`:''}`);return t}
export const regenAll=(src:Trip):Trip=>{let t=src;for(let d=1;d<=src.days;d++)t=regenDay(t,d);return t}
export function alternatives(t:Trip,a:Activity):Alternative[]{const before=estimate(t).total
 return poolFor(t.dest).filter(p=>!t.acts.some(x=>x.name===p.name)).sort((x,y)=>(x.slot===a.slot?0:1)-(y.slot===a.slot?0:1)||x.cost-y.cost).slice(0,3).map(item=>{const c=clone(t);Object.assign(c.acts.find(x=>x.id===a.id)!,item);return{item,saving:before-estimate(c).total,reason:`${item.cat===a.cat?'Same category':'Adds variety ('+item.cat+')'}${item.slot===a.slot?', same time of day':''}${item.setting!=='outdoor'?', works in rain':''}.`}})}
export function replaceActivity(src:Trip,id:string,item:PoolItem):Trip{const t=clone(src),a=t.acts.find(x=>x.id===id);if(!a)throw new Error('Activity not found.');if(a.lock)throw new Error('Unlock this activity before replacing it.')
 const old=a.name,b=estimate(t).total;Object.assign(a,item,{slot:a.slot,ref:item.ref,coords:item.coords,source:item.source,reason:item.reason});note(t,`Replaced ${old} with ${item.name} (est. ${b} → ${estimate(t).total})`);return t}
export function removeActivity(src:Trip,id:string):Trip{const t=clone(src),a=t.acts.find(x=>x.id===id);if(!a)throw new Error('Activity not found.');if(a.lock)throw new Error('Unlock this activity before removing it.')
 t.acts=t.acts.filter(x=>x.id!==id);note(t,`Removed ${a.name}`);return t}
export const toggleLock=(src:Trip,id:string):Trip=>{const t=clone(src),a=t.acts.find(x=>x.id===id);if(a)a.lock=!a.lock;return t}
export function editActivity(src:Trip,id:string,patch:{name:string;loc:string;cost:number;dur:number}):Trip{const t=clone(src),a=t.acts.find(x=>x.id===id);if(!a)throw new Error('Activity not found.')
 if(patch.name!==a.name||patch.loc!==a.loc)Object.assign(a,{ref:undefined,coords:undefined,source:'traveller'})
 Object.assign(a,patch);note(t,`Edited ${a.name}`);return t}
export function modify(src:Trip,text:string,day:number):ModifyResult{const s=text.toLowerCase();let t=clone(src);const lines:string[]=[],before=estimate(t).total
 const dm=s.match(/day\s*(\d)/),dn=dm&&+dm[1]>=1&&+dm[1]<=t.days?+dm[1]:day,nums=[...s.matchAll(/\d[\d,]{3,}/g)]
 const un=()=>poolFor(t.dest).filter(p=>!t.acts.some(a=>a.name===p.name)),swap=(a:Activity,p:PoolItem)=>{Object.assign(a,p,{slot:a.slot,ref:p.ref,coords:p.coords,source:p.source,reason:p.reason})}
 if(nums.length&&/budget|reduce|increase|₹|rs/.test(s)){const nb=+nums[nums.length-1][0].replace(/,/g,'');const r=adapt(t,nb);t=r.trip;lines.push(`Budget set to ${nb}`,...r.lines)}
 else if(/adventur/.test(s)){const c=un().filter(p=>p.cat==='Adventure');(['A','M'] as Slot[]).forEach(sl=>{const old=t.acts.find(a=>a.day===dn&&a.slot===sl&&a.cat!=='Adventure'&&!a.lock),p=c.shift();if(old&&p){lines.push(`Day ${dn}: swapped ${old.name} for ${p.name}`);swap(old,p)}})}
 else if(/food/.test(s)){const p=un().find(x=>x.cat==='Food');if(p){t.acts.push(mk(p,dn));lines.push(`Day ${dn}: added ${p.name}`)}}
 else if(/free|expensive|cheap/.test(s)){t.acts.filter(a=>a.cost>=1000&&!a.lock&&a.cat!=='Food').forEach(a=>{lines.push(`Replaced ${a.name}`);Object.assign(a,freeAlt(a.slot))})}
 else if(/relax|slow/.test(s)){const L=un().filter(p=>p.cat==='Leisure');t.acts.filter(a=>a.cat==='Adventure'&&!a.lock).forEach(a=>{const p=L.shift();lines.push(`Day ${a.day}: removed ${a.name}`);t.acts=t.acts.filter(x=>x.id!==a.id);if(p){t.acts.push(mk(p,a.day,a.slot));lines.push(`added ${p.name}`)}})}
 else if(/attraction|popular|visit/.test(s)){const p=un().find(x=>x.cat==='Culture')??un()[0];if(p){t.acts.push(mk(p,dn));lines.push(`Day ${dn}: added ${p.name}`)}}
 else if(/(hotel|stay)/.test(s)&&/(keep|unchanged)/.test(s)){t.keepStay=true;lines.push(`Accommodation tier kept at ${STAY_LABEL[t.tier]} for future budget changes`)}
 else if(/rain/.test(s)){const ind=un().filter(p=>p.setting!=='outdoor');for(let d=1;d<=t.days;d++){if(sampleWeather(t,d).rain<60)continue;t.acts.filter(a=>a.day===d&&a.setting==='outdoor').forEach(a=>{if(a.lock){lines.push(`Note: kept locked outdoor activity ${a.name} on day ${d}`);return}const i=ind.findIndex(p=>p.slot===a.slot),p=ind.splice(i<0?0:i,1)[0];if(p){lines.push(`Day ${d} (sample rain): replaced ${a.name} with ${p.name}`);swap(a,p)}})}}
 else return{error:'I can only handle the example commands in this prototype (budget, adventure, local food, free alternatives, relaxed, popular attraction, keep hotel, rainy weather). Nothing was changed.'}
 const changed=JSON.stringify([t.acts,t.tier,t.budget,t.keepStay])!==JSON.stringify([src.acts,src.tier,src.budget,src.keepStay])
 if(!changed)return{error:`No change made. ${lines.join(' ')||'The plan already matches that request.'}`}
 note(t,`${lines.join('; ')} (est. ${before} → ${estimate(t).total})`);return{trip:t,lines}}
/** Explanations are derived from the current itinerary on every render. */
export function explain(t:Trip,f:(n:number)=>string):string[]{const e=estimate(t),m=t.interests.flatMap(i=>IC[i]??[]),n=t.acts.filter(a=>m.includes(a.cat)).length,top=Object.entries(e.c).sort((a,b)=>b[1]-a[1])[0],lk=t.acts.filter(a=>a.lock).length
 const rain=Array.from({length:t.days},(_,i)=>sampleWeather(t,i+1)).filter(w=>w.rain>=60).map(w=>w.day),out=rain.flatMap(d=>t.acts.filter(a=>a.day===d&&a.setting==='outdoor'))
 return[`Interests: ${n} of ${t.acts.length} activities match ${t.interests.join(', ')||'your general preferences'} (${t.style.toLowerCase()} style).`,`Budget: ${top[0]} is the largest share (${Math.round(top[1]/e.total*100)}% of ${f(e.total)} estimated, against a ${f(t.budget)} budget${t.orig!==t.budget?`, originally ${f(t.orig)}`:''}).`,
 `Weather (sample data): ${rain.length?`day ${rain.join(', ')} is rainy in the sample; ${out.length} outdoor activit${out.length===1?'y is':'ies are'} still planned there.`:'no rainy days in the sample.'}`,`Preserved: ${lk?lk+' locked activit'+(lk>1?'ies':'y'):'no locked activities'}${t.keepStay?'; accommodation tier kept':''}.`,...t.dec.slice(-4).map(d=>'Change: '+d)]}
export interface Errors{[k:string]:string}
export function validateRequest(r:TripRequest):Errors{const e:Errors={}
 if(!r.from.trim())e.from='Enter a starting city.';if(!r.dest.trim())e.dest='Enter or pick a destination.'
 if(!Number.isInteger(r.days)||r.days<1||r.days>7)e.days='Whole number of days, 1 to 7.'
 if(!Number.isInteger(r.trav)||r.trav<1||r.trav>10)e.trav='Whole number of travellers, 1 to 10.'
 if(!Number.isInteger(r.budget)||r.budget<2000||r.budget>10000000)e.budget='Whole-rupee budget between 2,000 and 10,000,000.';return e}
export function validateActivity(p:{name:string;loc:string;cost:number;dur:number}):Errors{const e:Errors={}
 if(!p.name.trim()||p.name.length>60)e.name='Name is required (max 60 characters).';if(!p.loc.trim()||p.loc.length>60)e.loc='Location is required (max 60 characters).'
 if(!Number.isInteger(p.cost)||p.cost<0||p.cost>100000)e.cost='Whole rupees per person, 0 to 100,000.';if(!(p.dur>=.5&&p.dur<=12))e.dur='Duration between 0.5 and 12 hours.';return e}
