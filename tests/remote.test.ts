import assert from 'node:assert/strict'
import {createRemotePlanner} from '../src/services/remotePlanner'
import type {ModifyResult,TripRequest} from '../src/types'

const baseUrl=process.env.VITE_API_BASE_URL??'http://127.0.0.1:8000'
const planner=createRemotePlanner(baseUrl)
const request:TripRequest={
 from:'Delhi',dest:'Manali',days:3,budget:50000,trav:2,date:'',style:'Adventure',stay:'Comfort',
 interests:['trekking','sightseeing','food'],
}
function changed(result:ModifyResult){
 if('error' in result)assert.fail(result.error)
 if('explanation' in result)assert.fail('Expected an itinerary change.')
 return result
}

const health=await fetch(new URL('/health',baseUrl))
assert.equal(health.status,200)
assert.equal((await health.json()).planner,'python')
const generated=await planner.generateItinerary(request)
assert.equal(generated.acts.length,9)
assert.ok(generated.expense&&generated.insights&&generated.decisions)
assert.ok(generated.acts.every(item=>item.reason&&item.source))
const {expense,insights,weather,decisions,...legacy}=generated
assert.deepEqual((await planner.inspectTrip(legacy)).expense,expense)

const first=generated.acts[0]
const locked=changed(await planner.changeActivity(generated,{action:'lock',activityId:first.id})).trip
const lockedActivity=locked.acts.find(item=>item.id===first.id)
assert.ok(lockedActivity?.lock)
assert.ok('error' in await planner.changeActivity(locked,{action:'remove',activityId:first.id}))

const target=locked.acts.find(item=>!item.lock)!
const alts=await planner.recommendAlternatives(locked,target)
assert.ok(alts.length>0)
const replacement=changed(await planner.changeActivity(locked,{action:'replace',activityId:target.id,item:alts[0].item}))
assert.equal(replacement.summary!.before-replacement.summary!.after,alts[0].saving)
const edited=changed(await planner.changeActivity(replacement.trip,{
 action:'edit',activityId:target.id,patch:{name:'My stop',loc:'Meet at the hotel',cost:79,dur:1},
})).trip
assert.equal(edited.acts.find(item=>item.id===target.id)?.cost,79)

const kept=changed(await planner.modifyItinerary(edited,'Keep my hotel unchanged',1)).trip
assert.ok(kept.keepStay)
const reduced=await planner.optimizeBudget(kept,2000)
assert.deepEqual(reduced.trip.acts.find(item=>item.id===first.id),lockedActivity)
assert.equal(reduced.trip.tier,kept.tier)
assert.equal(reduced.summary.shortfall,-reduced.trip.expense!.rem)
assert.ok(reduced.summary.minimum!>reduced.trip.budget)
assert.equal(reduced.trip.expense!.daily.reduce((sum,day)=>sum+day,0)+reduced.trip.expense!.fixed,reduced.summary.after)

for(const day of [1,null]){
 const rebuilt=changed(await planner.regenerate(reduced.trip,day)).trip
 assert.deepEqual(rebuilt.acts.find(item=>item.id===first.id),lockedActivity)
 if(day!==null)assert.deepEqual(rebuilt.acts.filter(item=>item.day!==day),reduced.trip.acts.filter(item=>item.day!==day))
}
assert.equal((await planner.getWeather(generated,2)).status,'unavailable')
assert.equal((await planner.getWeather(generated,2)).sample,false)
assert.equal(await planner.assistantMode(),'rules')
assert.ok('error' in await planner.modifyItinerary(generated,'Book a flight',1))
await assert.rejects(()=>planner.generateItinerary({...request,days:8}),/days/)
await assert.rejects(()=>createRemotePlanner('http://127.0.0.1:1').generateItinerary(request),/Could not reach the Python planner/)
console.log('Remote planner integration passed: generation, legacy inspection, locks, edit, alternatives, budget, regeneration, weather, and error handling.')
