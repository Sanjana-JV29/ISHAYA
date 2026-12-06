import {createContext,useCallback,useContext,useEffect,useMemo,useReducer,useRef,type ReactNode} from 'react'
import type {ActivityChange,ActivityPatch,AssistantMode,Cfg,ModifyResult,Msg,PoolItem,Summary,Trip,TripRequest} from '../types'
import {api,MODE} from '../services/api'
import {clearAll,load,save,seed,DEFAULT_CFG} from '../services/storage'
import {uid} from '../lib/planner'

export type View='home'|'new'|'trips'|'trip'|'settings'
interface State{
 trips:Trip[];cfg:Cfg;view:View;id:string|null;preset:string;undo:Record<string,Trip[]>
 assistantMode?:AssistantMode;msgs:Msg[];summary:Summary|null;error:string|null;busy:boolean
}
type Action=
 |{type:'nav';view:View;id?:string|null;preset?:string}
 |{type:'commit';trip:Trip;msg?:Msg;summary?:Summary|null}
 |{type:'hydrate';previous:Trip;trip:Trip}
 |{type:'trips';trips:Trip[]}
 |{type:'undo'}
 |{type:'msg';m:Msg}
 |{type:'assistantMode';mode:AssistantMode}
 |{type:'err';e:string|null}
 |{type:'cfg';cfg:Cfg}
 |{type:'busy';b:boolean}
const GREET:Msg={r:'a',t:'Ask me to change your trip. Pick an example or type a supported request.'}

function reducer(s:State,a:Action):State{
 switch(a.type){
  case 'nav':
   return {...s,view:a.view,id:a.id===undefined?s.id:a.id,preset:a.preset??'',error:null,
    summary:null,msgs:a.view==='trip'?[GREET]:s.msgs}
  case 'commit':{
   const previous=s.trips.find(t=>t.id===a.trip.id)
   if(!previous)return s
   const active=s.view==='trip'&&s.id===a.trip.id
   return {...s,trips:s.trips.map(t=>t.id===a.trip.id?a.trip:t),
    undo:{...s.undo,[a.trip.id]:[...(s.undo[a.trip.id]??[]).slice(-19),previous]},
    msgs:active&&a.msg?[...s.msgs,a.msg]:s.msgs,
    summary:active&&a.summary!==undefined?a.summary:s.summary,error:null}
  }
  case 'hydrate':
   return {...s,trips:s.trips.map(t=>t===a.previous?a.trip:t)}
  case 'undo':{
   if(!s.id||s.busy)return s
   const stack=s.undo[s.id]??[],previous=stack[stack.length-1]
   if(!previous)return s
   return {...s,trips:s.trips.map(t=>t.id===previous.id?previous:t),
    undo:{...s.undo,[previous.id]:stack.slice(0,-1)},summary:null,
    msgs:[...s.msgs,{r:'a',t:'Restored the previous itinerary, budget and expenses.'}]}
  }
  case 'trips':return {...s,trips:a.trips}
  case 'assistantMode':return {...s,assistantMode:a.mode}
  case 'msg':return {...s,msgs:[...s.msgs,a.m]}
  case 'err':return {...s,error:a.e}
  case 'cfg':return {...s,cfg:a.cfg}
  case 'busy':return {...s,busy:a.b}
 }
}

export interface Actions{
 go(view:View,id?:string|null,preset?:string):void
 generate(request:TripRequest):Promise<Trip>
 addTrip(trip:Trip):void
 modify(text:string,day:number):Promise<void>
 optimize(budget:number):Promise<void>
 undo():void
 lock(id:string):void
 remove(id:string):void
 replace(id:string,item:PoolItem):void
 editAct(id:string,patch:ActivityPatch):void
 regen(day:number|null):Promise<void>
 adjustWeather(day:number):Promise<void>
 rename(id:string,name:string):void
 duplicate(id:string):void
 del(id:string):void
 setCfg(cfg:Cfg):void
 reset():void
 clearError():void
}

const Ctx=createContext<{s:State;a:Actions;fmt:(n:number)=>string;trip:Trip|undefined}|null>(null)
export function useApp(){
 const context=useContext(Ctx)
 if(!context)throw new Error('Provider missing')
 return context
}

export function Provider({children}:{children:ReactNode}){
 const [s,d]=useReducer(reducer,undefined,():State=>{
  const saved=load()
  return {trips:saved.trips,cfg:saved.cfg,view:'home',id:null,preset:'',undo:{},msgs:[GREET],
   summary:null,error:null,busy:false}
 })
 const ref=useRef(s)
 ref.current=s
 const pending=useRef(false)

 useEffect(()=>{
  const error=save(s.trips,s.cfg)
  if(error)d({type:'err',e:error})
 },[s.trips,s.cfg])

 const checked=useRef(new WeakSet<Trip>())
 useEffect(()=>{
  if(MODE==='local')return
  for(const trip of s.trips){
   if((trip.expense&&trip.weather?.every(item=>!item.sample&&item.status))||checked.current.has(trip))continue
   checked.current.add(trip)
   void api.inspectTrip(trip).then(updated=>d({type:'hydrate',previous:trip,trip:updated})).catch(()=>{
    // Keep the saved snapshot available. An explicit planner action will surface server errors.
   })
  }
 },[s.trips])

 const fmt=useCallback((n:number)=>s.cfg.cur==='USD'?'$'+Math.round(n*.012).toLocaleString('en-US'):'₹'+Math.round(n).toLocaleString('en-IN'),[s.cfg.cur])
 const a:Actions=useMemo(()=>{
  const setError=(error:unknown)=>d({type:'err',e:error instanceof Error?error.message:'Planner request failed.'})
  const active=(trip:Trip)=>ref.current.view==='trip'&&ref.current.id===trip.id
  async function run(work:(trip:Trip)=>Promise<void>){
   const trip=ref.current.trips.find(t=>t.id===ref.current.id)
   if(!trip||pending.current)return
   pending.current=true
   d({type:'err',e:null})
   d({type:'busy',b:true})
   try{await work(trip)}
   catch(error){setError(error)}
   finally{pending.current=false;d({type:'busy',b:false})}
  }
  function apply(previous:Trip,result:ModifyResult,showSummary:boolean){
   if(result.mode&&active(previous))d({type:'assistantMode',mode:result.mode})
   if('explanation' in result){
    if(active(previous))d({type:'msg',m:{r:'a',t:result.explanation}})
    return
   }
   if('error' in result){
    if(active(previous)){
     if(showSummary)d({type:'msg',m:{r:'a',t:result.error}})
     else d({type:'err',e:result.error})
    }
    return
   }
   if(result.notice&&active(previous))d({type:'msg',m:{r:'a',t:result.notice}})
   d({type:'commit',trip:result.trip,summary:showSummary?result.summary??null:null,
    msg:result.lines.length?{r:'a',t:result.lines.length===1?result.lines[0]:`Updated the trip. ${result.lines.length} decisions are listed below.`,chg:true}:undefined})
  }
  const activity=(change:ActivityChange)=>void run(async trip=>apply(trip,await api.changeActivity(trip,change),false))
  const updateTrips=(update:(trips:Trip[])=>Trip[])=>{
   if(!pending.current)d({type:'trips',trips:update(ref.current.trips)})
  }
  return {
   go:(view,id,preset)=>d({type:'nav',view,id,preset}),
   async generate(request){
    d({type:'err',e:null})
    try{return await api.generateItinerary(request)}
    catch(error){setError(error);throw error}
   },
   addTrip:trip=>{
    d({type:'trips',trips:[...ref.current.trips,trip]})
    d({type:'nav',view:'trip',id:trip.id})
   },
   modify:(text,day)=>run(async trip=>{
    d({type:'msg',m:{r:'u',t:text}})
    apply(trip,await api.modifyItinerary(trip,text,day),true)
   }),
   optimize:budget=>run(async trip=>{
    const result=await api.optimizeBudget(trip,budget)
    d({type:'commit',trip:result.trip,summary:result.summary})
   }),
   adjustWeather:day=>run(async trip=>apply(trip,await api.adjustWeather(trip,day),true)),
   regen:day=>run(async trip=>apply(trip,await api.regenerate(trip,day),true)),
   undo:()=>{if(!pending.current)d({type:'undo'})},
   lock:activityId=>activity({action:'lock',activityId}),
   remove:activityId=>activity({action:'remove',activityId}),
   editAct:(activityId,patch)=>activity({action:'edit',activityId,patch}),
   replace:(activityId,item)=>activity({action:'replace',activityId,item}),
   rename:(id,name)=>updateTrips(trips=>trips.map(t=>t.id===id?{...t,name}:t)),
   duplicate:id=>updateTrips(trips=>{
    const trip=trips.find(t=>t.id===id)
    return trip?[...trips,{...structuredClone(trip),id:uid(),name:trip.name+' (copy)',created:new Date().toISOString()}]:trips
   }),
   del:id=>updateTrips(trips=>trips.filter(t=>t.id!==id)),
   setCfg:cfg=>d({type:'cfg',cfg}),
   reset:()=>{
    if(pending.current)return
    clearAll()
    d({type:'trips',trips:seed()})
    d({type:'cfg',cfg:DEFAULT_CFG})
    d({type:'nav',view:'home',id:null})
   },
   clearError:()=>d({type:'err',e:null}),
  }
 },[])

 return <Ctx.Provider value={{s,a,fmt,trip:s.trips.find(t=>t.id===s.id)}}>{children}</Ctx.Provider>
}
