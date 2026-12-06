import type {Activity,ActivityChange,Alternative,AssistantMode,ModifyResult,Summary,Trip,TripRequest,Weather} from '../types'

type PlanResult={trip:Trip;summary:Summary}

export interface PlannerApi {
 generateItinerary(request:TripRequest):Promise<Trip>
 modifyItinerary(trip:Trip,text:string,day:number):Promise<ModifyResult>
 optimizeBudget(trip:Trip,budget:number):Promise<PlanResult>
 recommendAlternatives(trip:Trip,activity:Activity):Promise<Alternative[]>
 getWeather(destination:Pick<Trip,'dest'|'date'>,day:number):Promise<Weather>
 assistantMode():Promise<AssistantMode>
 adjustWeather(trip:Trip,day:number):Promise<ModifyResult>
 regenerate(trip:Trip,day:number|null):Promise<ModifyResult>
 changeActivity(trip:Trip,change:ActivityChange):Promise<ModifyResult>
 inspectTrip(trip:Trip):Promise<Trip>
}

export function createRemotePlanner(baseUrl:string):PlannerApi {
 const base=baseUrl.replace(/\/+$/,'')
 async function post<T>(path:string,body:object):Promise<T> {
  let response:Response
  try {
   response=await fetch(`${base}/api/${path}`,{
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
    signal:AbortSignal.timeout(90_000),
   })
  } catch (error) {
   const timedOut=error instanceof Error&&error.name==='TimeoutError'
   throw new Error(timedOut?'The Python planner took too long to respond. It may be waking from inactivity; please try again.':`Could not reach the Python planner at ${base}. Check that the backend is running.`)
  }
  if (!response.ok) {
   const detail=await response.json().catch(()=>null) as {error?:string;issues?:{path:(string|number)[];message:string}[]}|null
   const issue=detail?.issues?.[0]
   const message=issue?`${issue.path.slice(1).join('.')||'Input'}: ${issue.message}`:detail?.error
   throw new Error(message||`The Python planner returned HTTP ${response.status}.`)
  }
  try { return await response.json() as T }
  catch { throw new Error('The Python planner returned an unreadable response.') }
 }

 const modify=(trip:Trip,request:object)=>post<ModifyResult>('modify',{trip,...request})
 return {
  generateItinerary:request=>post<Trip>('generate',request),
  modifyItinerary:(trip,text,day)=>modify(trip,{action:'chat',text,day}),
  optimizeBudget:(trip,budget)=>post<PlanResult>('optimize',{trip,budget}),
  recommendAlternatives:(trip,activity)=>post<Alternative[]>('alternatives',{trip,activityId:activity.id}),
  getWeather:({dest,date},day)=>post<Weather>('weather',{dest,date,day}),
  adjustWeather:(trip,day)=>modify(trip,{action:'weather_adjust',day}),
  async assistantMode(){
   const response=await fetch(`${base}/health`,{signal:AbortSignal.timeout(15_000)})
   if(!response.ok)throw new Error('Assistant status unavailable.')
   const result=await response.json()
   return result.assistant==='groq'?'groq':'rules'
  },
  regenerate:(trip,day)=>modify(trip,{action:'regenerate',day}),
  changeActivity:(trip,change)=>modify(trip,change),
  async inspectTrip(trip) {
   const result=await modify(trip,{action:'inspect'})
   if ('error' in result) throw new Error(result.error)
   if ('trip' in result) return result.trip
   throw new Error('Unexpected trip inspection response.')
  },
 }
}
