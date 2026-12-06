import {Plus} from 'lucide-react'
import {DESTS} from '../data'
import {useApp} from '../state/store'
import {TripCard} from '../components/TripCard'
import {DestinationPhoto,GB,PB} from '../components/ui'
export function DestCard({d}:{d:typeof DESTS[number]}){const {a,fmt}=useApp()
 return <article className="up bg-card border border-line rounded-lg overflow-hidden"><div className="h-36"><DestinationPhoto dest={d.n}/></div><div className="p-4"><div className="flex justify-between"><h3 className="sf text-xl font-bold">{d.n}</h3><span className="text-xs bg-ink/10 rounded-full px-2 py-0.5 self-start">{d.st}</span></div><p className="text-sm text-ink/70 mt-1">{d.b}</p><p className="text-xs text-ink/60 mt-2">Illustrative: ~{fmt(d.pd)} / person / day</p><button className={`${GB} mt-3 w-full`} onClick={()=>a.go('new',null,d.n)}>Plan a trip to {d.n}</button></div></article>}
export function HomePage(){const {s,a}=useApp(),flow=['Requirements','Preference analysis','Itinerary planning','Budget evaluation','Recommendations','Your feedback','Plan adjustment']
 return <><section className="relative isolate mb-10 min-h-[18rem] overflow-hidden rounded-xl bg-ink md:min-h-[22rem]">
  <DestinationPhoto dest="Travel" priority className="absolute inset-0"/>
  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-ink/85 via-ink/55 to-ink/10"/>
  <div className="relative z-10 flex min-h-[18rem] items-center p-6 text-paper md:min-h-[22rem] md:p-10"><div className="max-w-2xl">
   <h1 className="sf text-3xl font-bold md:text-5xl">Where to next?</h1>
   <p className="mt-2 max-w-xl text-paper/90">Tell ISHAYA where you’re headed and what you can spend. It drafts a day-by-day plan you can edit, and adjusts it when your budget changes.</p>
   <button className={`${PB} mt-5`} onClick={()=>a.go('new')}><Plus/>Plan a new trip</button>
  </div></div>
 </section>
 <h2 className="sf text-xl font-bold mb-3">Recent trips</h2>{s.trips.length?<div className="grid sm:grid-cols-2 2xl:grid-cols-3 gap-4 mb-10">{[...s.trips].reverse().slice(0,3).map(t=><TripCard key={t.id} t={t}/>)}</div>:<p className="text-sm text-ink/60 mb-10">No trips yet. Plan one and it will appear here.</p>}
 <h2 className="sf text-xl font-bold mb-3">How ISHAYA plans</h2><ol className="flex flex-wrap gap-2 mb-10 text-sm">{flow.map((f,i)=><li key={f} className="bg-card border border-line rounded-full px-3 py-1"><span className="text-clay font-semibold">{i+1}</span> {f}</li>)}</ol>
 <h2 className="sf text-xl font-bold mb-3">Explore destinations</h2><div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">{DESTS.map(d=><DestCard key={d.n} d={d}/>)}</div></>}
