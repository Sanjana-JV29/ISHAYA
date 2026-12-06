import {Briefcase,Home,Plus,Settings,type LucideIcon} from 'lucide-react'
import {useApp,type View} from '../state/store'
const NAV:[View,string,LucideIcon][]=[['home','Home',Home],['new','New trip',Plus],['trips','My trips',Briefcase],['settings','Settings',Settings]]
export function Layout({children}:{children:React.ReactNode}){const {s,a,trip}=useApp()
 return <div className="flex min-h-screen"><aside className="hidden md:flex flex-col w-56 shrink-0 border-r border-line p-5 sticky top-0 h-screen"><button onClick={()=>a.go('home')} className="sf text-3xl font-bold text-left tracking-wide">ISHAYA</button><p className="text-xs text-ink/60 mb-8">Trip planner</p>
  <nav className="space-y-1">{NAV.map(([v,l,I])=><button key={v} onClick={()=>a.go(v)} aria-current={s.view===v} className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm text-left ${s.view===v?'bg-ink text-paper':'hover:bg-ink/5'}`}><I/>{l}</button>)}</nav>
  {trip&&<button onClick={()=>a.go('trip',trip.id)} className="mt-8 text-left text-xs border-t border-line pt-4"><span className="text-ink/60">Current trip</span><br/><b>{trip.name}</b></button>}</aside>
  <main className="flex-1 min-w-0 p-4 md:p-8 pb-28 md:pb-8 max-w-6xl">{s.error&&<p role="alert" className="mb-4 text-sm bg-amber-100 border border-amber-300 rounded-md p-3 flex justify-between gap-3">{s.error}<button onClick={a.clearError} className="underline">Dismiss</button></p>}{children}
   <p className="text-xs text-ink/50 mt-10">Prices and activity durations are estimates. Check availability and fees locally.</p></main>
  <nav className="md:hidden fixed bottom-0 inset-x-0 z-[1000] bg-paper border-t border-line flex justify-around py-2" style={{paddingBottom:'calc(.5rem + env(safe-area-inset-bottom,0px))'}}>{NAV.map(([v,l,I])=><button key={v} onClick={()=>a.go(v)} className={`flex flex-col items-center text-[10px] px-2 ${s.view===v?'text-clay font-semibold':'text-ink/70'}`}><I/>{l}</button>)}</nav></div>}
