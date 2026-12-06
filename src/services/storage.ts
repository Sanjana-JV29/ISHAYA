import type {Activity,Cfg,Trip} from '../types'
import {COORD} from '../data'
import samples from '../data/sampleTrips.json'

const KEYS=['ishaya.v1','marg.v1']
export const DEFAULT_CFG:Cfg={cur:'INR',style:'Adventure',trav:2,mode:'Fast'}
type Raw=Record<string,any>

/** Fill fields missing from trips stored by the original HTML prototype. */
function migrate(raw:Raw):Trip|null{
 if(!raw||!Array.isArray(raw.acts)||typeof raw.dest!=='string')return null
 const acts:Activity[]=raw.acts.map((a:Raw)=>({
  id:String(a.id),day:Number(a.day),slot:a.slot,name:String(a.name),loc:String(a.loc),cat:a.cat,
  dur:Number(a.dur),cost:Number(a.cost),desc:String(a.desc??''),
  setting:a.setting??(a.cat==='Adventure'||a.cat==='Nature'?'outdoor':'both'),
  ref:a.ref??(!a.source&&COORD[a.name]?a.name:undefined),lock:!!a.lock,
  source:a.source,coords:a.coords,reason:a.reason,
 }))
 return {
  id:String(raw.id),name:String(raw.name),dest:raw.dest,from:String(raw.from??''),days:Number(raw.days),
  trav:Number(raw.trav),budget:Number(raw.budget),date:String(raw.date??''),style:String(raw.style),
  stay:String(raw.stay??'Comfort'),interests:Array.isArray(raw.interests)?raw.interests:[],
  tier:(raw.tier??1) as 0|1|2,tr:Number(raw.tr),orig:Number(raw.orig??raw.budget),created:String(raw.created),
  acts,keepStay:!!raw.keepStay,dec:Array.isArray(raw.dec)?raw.dec.map(String):[],
  expense:raw.expense,insights:raw.insights,weather:raw.weather,decisions:raw.decisions,
 }
}

export function seed():Trip[]{
 return samples.map((sample,i)=>migrate({
  ...structuredClone(sample),
  created:new Date(Date.now()-[12,6,2][i]*86_400_000).toISOString(),
 })!)
}

export function load():{trips:Trip[];cfg:Cfg;fresh:boolean}{
 for(const key of KEYS){
  try{
   const saved=localStorage.getItem(key)
   if(!saved)continue
   const json=JSON.parse(saved) as Raw
   const trips=(json.trips as Raw[]).map(migrate).filter((trip):trip is Trip=>trip!==null)
   return {trips,cfg:{...DEFAULT_CFG,...json.cfg},fresh:false}
  }catch{/* Try the next storage key. */}
 }
 return {trips:seed(),cfg:DEFAULT_CFG,fresh:true}
}

export function save(trips:Trip[],cfg:Cfg):string|null{
 try{localStorage.setItem(KEYS[0],JSON.stringify({trips,cfg}));return null}
 catch{return 'Browser storage is unavailable, so changes will not persist.'}
}

export function clearAll(){
 try{KEYS.forEach(key=>localStorage.removeItem(key))}catch{/* Storage is unavailable. */}
}
