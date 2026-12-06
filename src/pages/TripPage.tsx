import {useState} from 'react'
import {AlertTriangle,CloudRain,Download,RefreshCw,Sun} from 'lucide-react'
import type {Trip} from '../types'
import {MODE} from '../services/api'
import {SLOT,displayedExpense,displayedInsights,sortActs} from '../lib/planner'
import {DESTS} from '../data'
import {exportTripPdf} from '../services/pdf'
import {useApp} from '../state/store'
import {useWeather} from '../hooks'
import {ActivityCard} from '../components/ActivityCard'
import {Assistant} from '../components/Assistant'
import {BudgetPanel} from '../components/BudgetPanel'
import {ItineraryMap} from '../components/ItineraryMap'
import {DestinationPhoto,GB,PB} from '../components/ui'
export function TripPage(){const {a,trip}=useApp();return trip?<TripView t={trip}/>:<div className="max-w-md mx-auto text-center py-16"><h1 className="sf text-2xl font-bold">Trip not found</h1><p className="text-ink/70 my-3">It may have been deleted.</p><button className={PB} onClick={()=>a.go('trips')}>Go to My trips</button></div>}
function TripView({t}:{t:Trip}){const {s,a,fmt}=useApp(),[tab,setTab]=useState<'plan'|'budget'>('plan'),[day,setDay]=useState(1),[open,setOpen]=useState<string|null>(null),[sel,setSel]=useState<string|null>(null)
 const [assistantOpen,setAssistantOpen]=useState(()=>window.matchMedia('(min-width: 1200px)').matches)
 const e=displayedExpense(t),d=Math.min(day,t.days),{w,loading,err}=useWeather(t),wx=w[d-1],wet=!!wx&&((wx.rain??0)>=60||(wx.code??0)>=51),all=sortActs(t.acts),acts=sortActs(t.acts.filter(x=>x.day===d)),outdoor=acts.filter(x=>x.setting==='outdoor').length
 const dest=DESTS.find(x=>x.n===t.dest)
 return <><div className={`trip-workspace${assistantOpen?' trip-workspace--assistant':''}`}><div className="relative h-44 md:h-56 rounded-lg overflow-hidden mb-4"><DestinationPhoto dest={t.dest} className="absolute inset-0"/><div className="absolute inset-0 bg-gradient-to-t from-ink/80 to-transparent p-5 flex flex-col justify-end text-white"><p className="text-xs opacity-80">{t.from||'—'} → {t.dest}{t.date?` · ${t.date}`:''}</p><h1 className="sf text-2xl md:text-4xl font-bold">{t.name}</h1></div></div>
 <dl className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">{[['Duration',`${t.days} days`],['Travellers',String(t.trav)],['Budget',fmt(t.budget)],['Est. expenses',fmt(e.total)],[e.rem<0?'Over by':'Remaining',fmt(Math.abs(e.rem))]].map(([k,v],i)=><div key={k} className="bg-card border border-line rounded-lg p-3"><dt className="text-xs text-ink/60">{k}</dt><dd className={`font-semibold ${i===4&&e.rem<0?'text-clay':''}`}>{v}</dd></div>)}</dl>
 {e.rem<0&&<p role="alert" className="mb-4 text-sm bg-clay/10 border border-clay/40 rounded-md p-3"><AlertTriangle className="inline mr-1"/>Estimated spend exceeds your budget by {fmt(-e.rem)}. See the Budget tab.</p>}
 <div className="flex flex-wrap gap-2 mb-4 border-b border-line items-center">{(['plan','budget'] as const).map(k=><button key={k} onClick={()=>setTab(k)} className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab===k?'border-clay font-semibold':'border-transparent text-ink/70'}`}>{k==='plan'?'Itinerary':'Budget planner'}</button>)}
  <button className={`${GB} !py-1.5 ml-auto mb-1`} disabled={s.busy} onClick={()=>exportTripPdf({...t,weather:w},MODE==='local')}><Download/>Download PDF</button></div>
 {tab==='budget'?<BudgetPanel key={t.budget} t={t}/>:<>
  <details className="mb-4 bg-card border border-line rounded-lg p-3 text-sm" open><summary className="font-semibold cursor-pointer">Why this plan suits you</summary><ul className="mt-2 space-y-1.5 text-ink/80 list-disc pl-5">{displayedInsights(t,fmt).filter(line=>MODE==='local'||!/^weather \(sample|^sample (rain|weather)/i.test(line)).map((x,i)=><li key={i}>{x}</li>)}</ul><p className="mt-2 text-xs text-ink/60">{dest?.b}</p></details>
  <div className="trip-itinerary grid gap-6"><div className="min-w-0">
   <div className="flex gap-2 overflow-x-auto pb-2 mb-4" role="tablist">{Array.from({length:t.days},(_,i)=><button key={i} role="tab" aria-selected={d===i+1} onClick={()=>setDay(i+1)} className={`shrink-0 rounded-md px-4 py-2 text-sm border ${d===i+1?'bg-ink text-paper border-ink':'border-line bg-card'}`}>Day {i+1}<span className="block text-[10px] opacity-70">{fmt(e.daily[i])}</span></button>)}</div>
   <div className="flex flex-wrap justify-between items-center gap-2 mb-3"><h2 className="sf text-xl font-bold">Day {d} · est. {fmt(e.daily[d-1])}</h2><span className="flex gap-2"><button className={`${GB} !py-1.5`} disabled={s.busy} onClick={()=>a.regen(d)}><RefreshCw/>Day</button><button className={`${GB} !py-1.5`} disabled={s.busy} onClick={()=>a.regen(null)}><RefreshCw/>All</button></span></div>
   <div className="text-sm bg-card border border-line rounded-md px-3 py-2 mb-3" aria-live="polite">
    {loading?'Loading trip forecast…':err?<span className="text-clay">{err}</span>:wx?.status==='unavailable'?<span>{wx.date&&`${wx.date} · `}{wx.message}</span>:wx&&<>
     <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {wet?<CloudRain/>:<Sun/>}{wx.temp!==undefined&&<b>{wx.temp}°C{!wx.sample&&' max'}</b>} {wx.cond}
      {wx.rain!==undefined&&<span>{wx.rain}% precipitation</span>}
      <span className="text-xs text-ink/60">{[wx.source,wx.date,wx.location].filter(Boolean).join(' · ')}</span>
      {wet&&outdoor>0&&<button className={`${GB} !py-1 !px-3 ml-auto`} disabled={s.busy||!acts.some(item=>item.setting==='outdoor'&&!item.lock)} onClick={()=>a.adjustWeather(d)}>Apply indoor alternatives</button>}
     </div>
     {wet&&acts.some(item=>item.setting==='outdoor'&&item.lock)&&<p className="mt-1 text-clay">Check conditions for locked outdoor activities. They will stay in your itinerary.</p>}
     {wx.retrievedAt&&<p className="text-xs text-ink/60 mt-1">Retrieved {new Date(wx.retrievedAt).toLocaleString()}</p>}
    </>}
   </div>
   {acts.length?(['M','A','E'] as const).map(sl=>{const l=acts.filter(x=>x.slot===sl);return l.length?<section key={sl} className="mb-5"><h3 className="text-xs uppercase tracking-widest text-ink/60 mb-2">{SLOT[sl]}</h3><ul className="space-y-2">{l.map(x=><ActivityCard key={x.id} t={t} a={x} n={all.indexOf(x)+1} open={open===x.id} selected={sel===x.id} onToggle={()=>{setOpen(open===x.id?null:x.id);setSel(x.id)}}/>)}</ul></section>:null}):<div className="border border-dashed border-line rounded-lg p-8 text-center"><p className="font-medium">This day is empty</p><p className="text-sm text-ink/60 mb-3">Regenerate it, or ask the assistant to add something.</p><button className={PB} disabled={s.busy} onClick={()=>a.regen(d)}>Regenerate day</button></div>}</div>
   <ItineraryMap trip={t} day={d} sel={sel} onSelect={id=>{setSel(id);setOpen(id)}}/></div></>}</div>
  <Assistant day={d} expanded={assistantOpen} onExpandedChange={setAssistantOpen}/></>}
