import {useState} from 'react'
import type {Trip} from '../types'
import {displayedExpense} from '../lib/planner'
import {useApp} from '../state/store'
import {TripCard} from '../components/TripCard'
import {Head,IN,PB} from '../components/ui'
export function TripsPage(){const {s,a,fmt}=useApp(),[ids,setIds]=useState<[string,string]>(['','']),A=s.trips.find(t=>t.id===ids[0]),B=s.trips.find(t=>t.id===ids[1])
 const rows:[string,(t:Trip)=>string][]=[['Destination',t=>t.dest],['Days',t=>String(t.days)],['Travellers',t=>String(t.trav)],['Travel style',t=>t.style],['Total budget',t=>fmt(t.budget)],['Estimated expenditure',t=>fmt(displayedExpense(t).total)],['Remaining budget',t=>{const r=displayedExpense(t).rem;return(r<0?'Over by ':'')+fmt(Math.abs(r))}],['Accommodation (est.)',t=>fmt(displayedExpense(t).c.Accommodation)],['Transportation (est.)',t=>fmt(displayedExpense(t).c.Transportation)],['Planned activities',t=>String(t.acts.length)]]
 const sel=(i:0|1)=><select aria-label={`Trip ${i+1}`} className={IN} value={ids[i]} onChange={e=>setIds(i?[ids[0],e.target.value]:[e.target.value,ids[1]])}><option value="">Select trip {i+1}</option>{s.trips.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
 return <><Head h="My trips" p="Saved in this browser (LocalStorage)."/>
 {s.trips.length?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">{[...s.trips].reverse().map(t=><TripCard key={t.id} t={t} manage/>)}</div>:<div className="border border-dashed border-line rounded-lg p-10 text-center"><p className="sf text-xl font-bold">No trips yet</p><p className="text-ink/70 mb-4">Plan one and it will appear here.</p><button className={PB} onClick={()=>a.go('new')}>Plan a trip</button></div>}
 {s.trips.length>1&&<><h2 className="sf text-xl font-bold mt-10 mb-3">Compare two trips</h2><div className="grid sm:grid-cols-2 gap-3 mb-3 max-w-2xl">{sel(0)}{sel(1)}</div>
  {A&&B?<div className="overflow-x-auto"><table className="w-full max-w-2xl text-sm"><thead><tr><th/><th className="text-left py-2">{A.name}</th><th className="text-left py-2">{B.name}</th></tr></thead><tbody>{rows.map(([l,f])=><tr key={l} className="border-t border-line"><th className="text-left font-normal text-ink/60 py-2 pr-2">{l}</th><td className="py-2 pr-2">{f(A)}</td><td className="py-2">{f(B)}</td></tr>)}</tbody></table><p className="text-xs text-ink/50 mt-2">Facts side by side; no trip is ranked above the other.</p></div>:<p className="text-sm text-ink/60">Pick two saved trips to compare.</p>}</>}</>}
