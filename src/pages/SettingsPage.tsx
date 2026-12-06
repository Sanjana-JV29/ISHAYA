import {useState} from 'react'
import {RotateCcw} from 'lucide-react'
import {STYLES} from '../lib/planner'
import {MODE} from '../services/api'
import {useApp} from '../state/store'
import {B,GB,Head,IN} from '../components/ui'
export function SettingsPage(){const {s,a}=useApp(),c=s.cfg,[ask,setAsk]=useState(false),[tr,setTr]=useState(String(c.trav)),[e,setE]=useState('')
 return <><Head h="Settings" p={MODE==='local'?'The demo planner runs in your browser.':'Trip requests go to the Python planner. When Groq is enabled, it receives assistant messages to interpret them. Saved trips stay in this browser.'}/><div className="max-w-md space-y-4">
 <label className="block text-sm font-medium">Preferred currency<select className={`${IN} mt-1`} value={c.cur} onChange={x=>a.setCfg({...c,cur:x.target.value as 'INR'|'USD'})}><option>INR</option><option>USD</option></select><span className="text-xs font-normal text-ink/60">USD uses a fixed illustrative rate.</span></label>
 <label className="block text-sm font-medium">Default travel style<select className={`${IN} mt-1`} value={c.style} onChange={x=>a.setCfg({...c,style:x.target.value})}>{STYLES.map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="block text-sm font-medium">Default travellers (1–10)<input className={`${IN} mt-1`} inputMode="numeric" value={tr} onChange={x=>{setTr(x.target.value);const n=Number(x.target.value);if(Number.isInteger(n)&&n>=1&&n<=10){setE('');a.setCfg({...c,trav:n})}else setE('Whole number from 1 to 10.')}}/>{e&&<span className="text-xs text-clay">{e}</span>}</label>
 {MODE==='local'&&<label className="block text-sm font-medium">Demo animation<select className={`${IN} mt-1`} value={c.mode} onChange={x=>a.setCfg({...c,mode:x.target.value as 'Fast'|'Detailed'})}><option>Fast</option><option>Detailed</option></select><span className="text-xs font-normal text-ink/60">Simulated: only changes how long the planning stages take.</span></label>}
 <p className="text-xs text-ink/60">Planner mode: <b>{MODE}</b> (set by VITE_PLANNER_MODE).</p>
 <div className="border-t border-line pt-4"><p className="text-sm font-medium mb-2">Local data</p>{ask?<><p className="text-sm mb-2">Delete all trips and restore the 3 demo trips?</p><button className={`${B} bg-clay text-white`} onClick={()=>{a.reset();setAsk(false)}}>Yes, reset</button> <button className={GB} onClick={()=>setAsk(false)}>Cancel</button></>:<button className={GB} onClick={()=>setAsk(true)}><RotateCcw/>Reset to demo data</button>}</div></div></>}
