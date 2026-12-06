import type {ModifyResult,Trip} from '../types'
import {adapt,alternatives,editActivity,estimate,modify,newTrip,regenAll,regenDay,removeActivity,replaceActivity,sampleWeather,toggleLock} from '../lib/planner'
import {createRemotePlanner,type PlannerApi} from './remotePlanner'

export const MODE=import.meta.env.VITE_PLANNER_MODE??'remote'
export const API_BASE_URL=import.meta.env.VITE_API_BASE_URL??'http://127.0.0.1:8000'

function demoTrip(trip:Trip):Trip {
 const {expense,insights,weather,decisions,...rest}=trip
 return rest
}

function demoChange(previous:Trip,trip:Trip,lines:string[]):ModifyResult {
 return {trip,lines,summary:{lines,before:estimate(previous).total,after:estimate(trip).total}}
}

const demo:PlannerApi={
 async generateItinerary(request){return newTrip(request,true)},
 async modifyItinerary(trip,text,day){
  const previous=demoTrip(trip)
  const result=modify(previous,text,day)
  return 'trip' in result?demoChange(previous,result.trip,result.lines):result
 },
 async optimizeBudget(trip,budget){
  const previous=demoTrip(trip)
  const result=adapt(previous,budget)
  return {trip:result.trip,summary:{
   lines:result.lines.length?result.lines:['No itinerary changes were needed.'],
   before:estimate(previous).total,after:estimate(result.trip).total,
  }}
 },
 async recommendAlternatives(trip,activity){return alternatives(trip,activity)},
 async getWeather(destination,day){return sampleWeather(destination,day)},
 async assistantMode(){return 'rules'},
 async adjustWeather(trip,day){return demo.modifyItinerary(trip,'Make the trip suitable for rainy weather',day)},
 async regenerate(trip,day){
  const previous=demoTrip(trip)
  const updated=day===null?regenAll(previous):regenDay(previous,day)
  return demoChange(previous,updated,[day===null?'Regenerated all days.':`Regenerated day ${day}.`])
 },
 async changeActivity(trip,change){
  const previous=demoTrip(trip)
  const id=change.activityId
  switch(change.action){
   case 'lock':return demoChange(previous,toggleLock(previous,id),[])
   case 'remove':return demoChange(previous,removeActivity(previous,id),['Activity removed. Undo restores it.'])
   case 'edit':return demoChange(previous,editActivity(previous,id,change.patch),['Activity updated.'])
   case 'replace':return demoChange(previous,replaceActivity(previous,id,change.item),[`Replaced with ${change.item.name}.`])
  }
 },
 async inspectTrip(trip){return demoTrip(trip)},
}

export const api:PlannerApi=MODE==='local'?demo:createRemotePlanner(API_BASE_URL)
