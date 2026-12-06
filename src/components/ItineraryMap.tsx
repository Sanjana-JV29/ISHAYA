import {useEffect,useMemo,useRef,useState} from 'react'
import L from 'leaflet'
import type {Trip} from '../types'
import {COORD} from '../data'
import {sortActs} from '../lib/planner'
import {GB} from './ui'

export function ItineraryMap({trip,day,sel,onSelect}:{trip:Trip;day:number;sel:string|null;onSelect:(id:string)=>void}){
 const el=useRef<HTMLDivElement>(null)
 const map=useRef<L.Map|null>(null)
 const layer=useRef<L.LayerGroup|null>(null)
 const onMarkerSelect=useRef(onSelect)
 onMarkerSelect.current=onSelect
 const [all,setAll]=useState(false)
 const shown=useMemo(()=>sortActs(trip.acts).map((activity,index)=>({
  activity,index,coords:activity.coords??(activity.ref?COORD[activity.ref]:undefined),
 })).filter(({activity})=>all||activity.day===day),[trip.acts,all,day])
 const points=useMemo(()=>shown.flatMap(point=>point.coords?[{...point,coords:point.coords}]:[]),[shown])
 const missing=shown.filter(point=>!point.coords)

 useEffect(()=>{
  if(!el.current)return
  const instance=L.map(el.current,{scrollWheelZoom:false}).setView([21,78],4)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
   maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(instance)
  layer.current=L.layerGroup().addTo(instance)
  map.current=instance
  return()=>{instance.remove();map.current=null;layer.current=null}
 },[])
 useEffect(()=>{
  if(points.length)map.current?.fitBounds(L.latLngBounds(points.map(p=>p.coords)),{padding:[30,30],maxZoom:14})
 },[points])
 useEffect(()=>{
  const group=layer.current
  if(!group)return
  group.clearLayers()
  points.forEach(({activity,index,coords})=>{
   const popup=document.createElement('div')
   popup.textContent=`${activity.name} · ${activity.loc} · ${activity.dur} h`
   const icon=L.divIcon({className:'',html:`<div class="mk${activity.id===sel?' on':''}">${index+1}</div>`,iconSize:[28,28]})
   L.marker(coords,{icon,title:activity.name}).bindPopup(popup).on('click',()=>onMarkerSelect.current(activity.id)).addTo(group)
  })
 },[points,sel])

 return <section className="bg-card border border-line rounded-lg overflow-hidden">
  <div className="flex justify-between items-center p-3"><h2 className="sf text-lg font-bold">Locations</h2><button className={`${GB} !py-1 !px-3`} onClick={()=>setAll(!all)}>{all?'All days':`Day ${day}`}</button></div>
  <div ref={el} className="h-64 w-full z-0" role="application" aria-label="Map of itinerary locations"/>
  <div className="p-3 text-[11px] text-ink/60 space-y-1">
   <p>Markers use approximate, curated coordinates.</p>
   {missing.length>0&&<p><b>Locations without coordinates</b> · {missing.map(({activity})=>activity.name).join(', ')}.</p>}
   {shown.length===0&&<p>No activities on this day.</p>}
  </div>
 </section>
}
