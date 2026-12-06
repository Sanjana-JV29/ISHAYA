export type Cat='Adventure'|'Food'|'Culture'|'Nature'|'Leisure'|'Shopping'
export type Slot='M'|'A'|'E'
export type Setting='indoor'|'outdoor'|'both'
export interface PoolItem {
 name:string; loc:string; cat:Cat; dur:number; cost:number; desc:string; slot:Slot; setting:Setting; ref?:string
 source?:'curated'|'generic'|'traveller'; coords?:[number,number]; reason?:string
}
/** cost = INR per person (estimate). */
export interface Activity extends PoolItem { id:string; day:number; lock?:boolean }
export interface TripRequest { from:string; dest:string; days:number; budget:number; trav:number; date:string; style:string; stay:string; interests:string[] }
export interface Decision {
 kind:'select'|'replace'|'remove'|'budget'|'stay'|'preserve'|'shortfall'|'limit'|'edit'
 reason:string; day?:number; previous?:string; selected?:string; saving?:number
}
export interface Trip extends TripRequest {
 id:string; name:string; tier:0|1|2; tr:number; orig:number; created:string; acts:Activity[]; keepStay?:boolean; dec:string[]
 expense?:Expense; insights?:string[]; weather?:Weather[]; decisions?:Decision[]
}
export interface Expense { c:Record<string,number>; total:number; daily:number[]; fixed:number; rem:number; nights:number; rooms:number; nightlyRate?:number }
export interface Alternative { item:PoolItem; saving:number; reason:string }
export interface Weather {
 day:number; temp?:number; cond?:string; rain?:number; sample:boolean
 status?:'live'|'unavailable'|'demo'; source?:string; date?:string; retrievedAt?:string; location?:string; code?:number; message?:string
}
export type AssistantMode='groq'|'rules'
export interface Summary { lines:string[]; before:number; after:number; decisions?:Decision[]; shortfall?:number; minimum?:number }
export interface Cfg { cur:'INR'|'USD'; style:string; trav:number; mode:'Fast'|'Detailed' }
export interface Msg { r:'u'|'a'; t:string; chg?:boolean }
export interface ActivityPatch { name:string; loc:string; cost:number; dur:number }
export type ActivityChange =
 | { action:'lock'|'remove'; activityId:string }
 | { action:'edit'; activityId:string; patch:ActivityPatch }
 | { action:'replace'; activityId:string; item:PoolItem }
export type ModifyResult=({trip:Trip;lines:string[];summary?:Summary;notice?:string}|{error:string}|{explanation:string})&{mode?:AssistantMode}
