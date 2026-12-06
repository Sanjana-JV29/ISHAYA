import {useEffect,useState} from 'react'
import {Lock,Pencil,Shuffle,Trash2,Unlock,Mountain,Utensils,Landmark,Trees,Sun,ShoppingBag,type LucideIcon} from 'lucide-react'
import type {Activity,Alternative,Cat,Trip} from '../types'
import {activityTime,validateActivity,type Errors} from '../lib/planner'
import {api} from '../services/api'
import {useApp} from '../state/store'
import {GB,IN,PB} from './ui'
const CAT:Record<Cat,[LucideIcon,string]>={Adventure:[Mountain,'#b84a22'],Food:[Utensils,'#a8741a'],Culture:[Landmark,'#7a4e8a'],Nature:[Trees,'#3f7a4a'],Leisure:[Sun,'#2a7f8e'],Shopping:[ShoppingBag,'#a03a5a']}
export function ActivityCard({t,a,n,open,selected,onToggle}:{t:Trip;a:Activity;n:number;open:boolean;selected:boolean;onToggle:()=>void}){
 const {a:act,s,fmt}=useApp(),[I,color]=CAT[a.cat],[alts,setAlts]=useState<Alternative[]|null>(null),[busy,setBusy]=useState(false),[edit,setEdit]=useState(false),[f,setF]=useState({name:a.name,loc:a.loc,cost:String(a.cost),dur:String(a.dur)}),[err,setErr]=useState<Errors>({})
 const [altError,setAltError]=useState(''),[altTrip,setAltTrip]=useState<Trip|null>(null)
 useEffect(()=>{setAlts(null);setAltError('')},[t])
 const loadAlts=async()=>{
  if(alts&&altTrip===t){setAlts(null);return}
  setAltTrip(t);setBusy(true);setAltError('')
  try{setAlts(await api.recommendAlternatives(t,a))}
  catch(error){setAltError(error instanceof Error?error.message:'Alternatives are unavailable.')}
  finally{setBusy(false)}
 }
 const save=(e:React.FormEvent)=>{e.preventDefault();const p={name:f.name.trim(),loc:f.loc.trim(),cost:Number(f.cost),dur:Number(f.dur)},v=validateActivity(p);setErr(v);if(!Object.keys(v).length){act.editAct(a.id,p);setEdit(false)}}
 return <li className={`up bg-card border rounded-lg ${selected?'border-clay':'border-line'}`}><div className="flex gap-3 p-3 items-center"><div className="relative w-14 h-14 rounded-md shrink-0 flex items-center justify-center text-white" style={{background:color}}><I className="!w-6 !h-6"/><span className="absolute -top-1.5 -left-1.5 bg-ink text-white text-[10px] rounded-full w-5 h-5 flex items-center justify-center">{n}</span></div>
  <button onClick={onToggle} aria-expanded={open} className="flex-1 min-w-0 text-left"><span className="text-xs text-ink/60">{activityTime(t,a)} · {a.dur} h · {a.cat} · {a.setting}</span><span className="block font-semibold truncate">{a.lock&&<Lock className="inline mr-1"/>}{a.name}</span><span className="block text-xs text-ink/60 truncate">{a.loc}</span></button>
  <div className="text-right shrink-0"><div className="text-sm font-medium">{a.cost?fmt(a.cost*t.trav):'Free'}</div><div className="text-[10px] text-ink/50">est.</div></div></div>
  {open&&<div className="px-3 pb-3 text-sm border-t border-line pt-3"><p>{a.desc}</p>{a.source&&<p className="text-xs text-ink/60 mt-1">{a.source==='curated'?'Curated example':a.source==='generic'?'General suggestion':'Traveller-edited'}</p>}{a.reason&&<p className="mt-2">{a.reason}</p>}<p className="text-xs text-ink/60 mt-2">{a.cost?`${fmt(a.cost)} per person × ${t.trav} traveller(s) · `:''}illustrative estimate. {a.cat==='Food'?'Replaces a baseline meal in the food budget.':''}</p>
   {edit?<form onSubmit={save} className="grid sm:grid-cols-2 gap-2 mt-3" noValidate>{([['name','Name'],['loc','Location'],['cost','Cost per person (₹)'],['dur','Duration (h)']] as const).map(([k,l])=><label key={k} className="text-xs">{l}<input className={`${IN} mt-1`} value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})}/>{err[k]&&<span className="text-clay" role="alert">{err[k]}</span>}</label>)}<div className="sm:col-span-2 flex gap-2"><button className={`${PB} !py-1.5`} disabled={s.busy}>Save</button><button type="button" className={`${GB} !py-1.5`} onClick={()=>setEdit(false)}>Cancel</button></div></form>
   :<div className="flex flex-wrap gap-2 mt-3"><button className={`${GB} !py-1.5`} disabled={s.busy} onClick={()=>act.lock(a.id)}>{a.lock?<Unlock/>:<Lock/>}{a.lock?'Unlock':'Lock'}</button><button className={`${GB} !py-1.5`} disabled={s.busy} onClick={()=>{setF({name:a.name,loc:a.loc,cost:String(a.cost),dur:String(a.dur)});setErr({});setEdit(true)}}><Pencil/>Edit</button><button className={`${GB} !py-1.5`} onClick={loadAlts} disabled={busy||s.busy}><Shuffle/>{busy?'Loading…':'Alternatives'}</button><button className={`${GB} !py-1.5`} onClick={()=>act.remove(a.id)} disabled={a.lock||s.busy} title={a.lock?'Unlock first':''}><Trash2/>Remove</button></div>}
   {a.lock&&!edit&&<p className="text-xs text-ink/60 mt-2">Locked: automatic changes skip it. Unlock to replace or remove.</p>}
   {altTrip===t&&altError&&<p role="alert" className="mt-3 text-clay">{altError}</p>}
   {altTrip===t&&alts&&<ul className="mt-3 space-y-2">{alts.length?alts.map(x=><li key={x.item.name} className="bg-white border border-line rounded-md p-2.5 text-sm"><div className="flex justify-between gap-2"><b>{x.item.name}</b><span>{x.item.cost?fmt(x.item.cost*t.trav):'Free'}</span></div><p className="text-xs text-ink/60">{x.item.cat} · {x.item.dur} h · {x.saving>0?`saves ${fmt(x.saving)}`:x.saving<0?`costs ${fmt(-x.saving)} more`:'same total cost'} (est.)</p><p className="text-xs">{x.reason}</p><button className={`${PB} !py-1 mt-1.5`} disabled={a.lock||s.busy} onClick={()=>{act.replace(a.id,x.item);setAlts(null)}}>{a.lock?'Unlock to replace':'Replace'}</button></li>):<li className="text-xs text-ink/60">No unused alternatives remain.</li>}</ul>}</div>}</li>}
