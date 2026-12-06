import {useState} from 'react'
import {CheckCircle2,Circle,Loader2} from 'lucide-react'
import type {TripRequest} from '../types'
import {DESTS} from '../data'
import {INTERESTS,STAYS,STYLES,validateRequest,type Errors} from '../lib/planner'
import {useApp} from '../state/store'
import {MODE} from '../services/api'
import {Field,Head,IN,PB} from '../components/ui'
const STAGES=['Understanding travel preferences','Selecting suitable activities','Organizing the daily itinerary','Estimating expenses','Checking budget constraints','Preparing the travel plan']
const Chip=({on,label,onClick}:{on:boolean;label:string;onClick:()=>void})=><button type="button" aria-pressed={on} onClick={onClick} className={`rounded-full border px-3 py-1.5 text-sm capitalize ${on?'bg-ink text-paper border-ink':'border-line bg-white hover:border-ink/40'}`}>{label}</button>
export function NewTripPage(){const {s,a}=useApp()
 const [f,setF]=useState({from:'',dest:s.preset,days:'3',budget:'20000',trav:String(s.cfg.trav),date:'',style:s.cfg.style,stay:'Comfort',interests:['sightseeing','food']}),[err,setErr]=useState<Errors>({}),[stage,setStage]=useState(-1)
 const set=(k:string,v:string)=>setF(p=>({...p,[k]:v}))
 const submit=async(e:React.FormEvent)=>{e.preventDefault();const dn=DESTS.find(d=>d.n.toLowerCase()===f.dest.trim().toLowerCase())
  const r:TripRequest={...f,from:f.from.trim(),dest:dn?dn.n:f.dest.trim(),days:Number(f.days),budget:Number(f.budget),trav:Number(f.trav)};const v=validateRequest(r);setErr(v);if(Object.keys(v).length)return
  setStage(0)
  const demo=MODE==='local',ms=s.cfg.mode==='Fast'?450:900
  const timer=demo?setInterval(()=>setStage(x=>Math.min(x+1,5)),ms):undefined
  try{
   const [trip]=await Promise.all([a.generate(r),demo?new Promise(resolve=>setTimeout(resolve,ms*6)):undefined])
   a.addTrip(trip)
  }catch{/* The store shows the request error. */}
  finally{clearInterval(timer);setStage(-1)}}
 return <><Head h="Plan a new trip" p="Sensible defaults are filled in. Everything can be edited later."/>
 <form onSubmit={submit} noValidate className="max-w-3xl space-y-6"><div className="grid sm:grid-cols-2 gap-4">
  <Field label="Starting city" err={err.from}><input className={IN} value={f.from} onChange={e=>set('from',e.target.value)} placeholder="e.g. Delhi"/></Field>
  <Field label="Destination" err={err.dest}><input className={IN} list="dl" value={f.dest} onChange={e=>set('dest',e.target.value)} placeholder="e.g. Manali"/><datalist id="dl">{DESTS.map(d=><option key={d.n} value={d.n}/>)}</datalist></Field>
  <Field label="Days (1–7)" err={err.days}><input className={IN} inputMode="numeric" value={f.days} onChange={e=>set('days',e.target.value)}/></Field>
  <Field label="Total budget (₹ INR)" err={err.budget}><input className={IN} inputMode="numeric" value={f.budget} onChange={e=>set('budget',e.target.value)}/></Field>
  <Field label="Travellers" err={err.trav}><input className={IN} inputMode="numeric" value={f.trav} onChange={e=>set('trav',e.target.value)}/></Field>
  <Field label="Travel date (optional)"><input className={IN} type="date" value={f.date} onChange={e=>set('date',e.target.value)}/></Field></div>
  <div><p className="text-sm font-medium mb-2">Travel style</p><div className="flex flex-wrap gap-2">{STYLES.map(x=><Chip key={x} label={x} on={f.style===x} onClick={()=>set('style',x)}/>)}</div></div>
  <div><p className="text-sm font-medium mb-2">Accommodation</p><div className="flex flex-wrap gap-2">{STAYS.map(x=><Chip key={x} label={x} on={f.stay===x} onClick={()=>set('stay',x)}/>)}</div></div>
  <div><p className="text-sm font-medium mb-2">Interests</p><div className="flex flex-wrap gap-2">{INTERESTS.map(x=><Chip key={x} label={x} on={f.interests.includes(x)} onClick={()=>setF(p=>({...p,interests:p.interests.includes(x)?p.interests.filter(i=>i!==x):[...p.interests,x]}))}/>)}</div></div>
  <button className={PB} disabled={stage>=0}>Generate my trip</button></form>
 {stage>=0&&<div className="fixed inset-0 z-[2000] bg-paper/95 flex items-center justify-center p-6" role="status" aria-live="polite"><div className="max-w-sm w-full"><h2 className="sf text-2xl font-bold mb-1">Drafting your trip</h2>{MODE==='local'?<ol className="space-y-3">{STAGES.map((x,i)=><li key={x} className={`flex items-center gap-3 text-sm ${i>stage?'text-ink/40':''}`}>{i<stage?<CheckCircle2 className="text-moss"/>:i===stage?<Loader2 className="animate-spin text-clay"/>:<Circle/>}{x}</li>)}</ol>:<p className="flex items-center gap-2 text-sm"><Loader2 className="animate-spin text-clay"/>Building your itinerary and estimating expenses.</p>}</div></div>}</>}
