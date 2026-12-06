import {useState} from 'react'
import {Copy,Pencil,Trash2} from 'lucide-react'
import type {Trip} from '../types'
import {displayedExpense} from '../lib/planner'
import {useApp} from '../state/store'
import {DestinationPhoto,GB,IN,PB} from './ui'
export function TripCard({t,manage}:{t:Trip;manage?:boolean}){const {a,fmt}=useApp(),e=displayedExpense(t),[ren,setRen]=useState<string|null>(null),[del,setDel]=useState(false)
 const st=e.total>t.budget?['Over budget','bg-clay text-white']:e.total>t.budget*.85?['Tight','bg-amber-200 text-amber-900']:['On track','bg-moss text-white']
 return <article className="up bg-card border border-line rounded-lg overflow-hidden flex flex-col"><div className="h-32"><DestinationPhoto dest={t.dest}/></div><div className="p-4 flex-1 flex flex-col">
  <div className="flex justify-between items-start gap-2"><h3 className="sf text-lg font-bold leading-tight">{t.name}</h3><span className={`text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap ${st[1]}`}>{st[0]}</span></div>
  <p className="text-xs text-ink/60 mt-1">{t.dest} · {t.days} days · {t.trav} traveller{t.trav>1?'s':''} · created {new Date(t.created).toLocaleDateString('en-IN')}</p>
  <dl className="grid grid-cols-2 gap-2 text-sm mt-3"><div><dt className="text-xs text-ink/60">Budget</dt><dd className="font-medium">{fmt(t.budget)}</dd></div><div><dt className="text-xs text-ink/60">Est. cost</dt><dd className="font-medium">{fmt(e.total)}</dd></div></dl>
  <div className="mt-4 flex flex-wrap gap-2">{ren!==null?<form className="flex gap-2 w-full" onSubmit={ev=>{ev.preventDefault();if(ren.trim()){a.rename(t.id,ren.trim());setRen(null)}}}><input aria-label="Trip name" className={IN} value={ren} maxLength={60} onChange={ev=>setRen(ev.target.value)}/><button className={PB}>Save</button></form>
   :del?<><span className="text-sm self-center">Delete this trip?</span><button className={`${PB} !bg-clay`} onClick={()=>a.del(t.id)}>Delete</button><button className={GB} onClick={()=>setDel(false)}>Cancel</button></>
   :<><button className={PB} onClick={()=>a.go('trip',t.id)}>Open trip</button>{manage&&<><button className={GB} aria-label="Rename" onClick={()=>setRen(t.name)}><Pencil/></button><button className={GB} aria-label="Duplicate" onClick={()=>a.duplicate(t.id)}><Copy/></button><button className={GB} aria-label="Delete" onClick={()=>setDel(true)}><Trash2/></button></>}</>}</div></div></article>}
