import {jsPDF} from 'jspdf'
import type {Trip} from '../types'
import {SLOT,STAY_LABEL,activityTime,displayedExpense,displayedInsights,sampleWeather,sortActs} from '../lib/planner'
const inr=(n:number)=>'INR '+Math.round(n).toLocaleString('en-IN') // core PDF fonts lack the rupee glyph
export function exportTripPdf(t:Trip,demo=false):void{
 const doc=new jsPDF({unit:'mm',format:'a4'}),W=210,M=18,TW=W-2*M;let y=M
 const need=(h:number)=>{if(y+h>285){doc.addPage();y=M}}
 const txt=(s:string,size=10,style:'normal'|'bold'=('normal'),color=[22,50,42])=>{doc.setFont('times',style);doc.setFontSize(size);doc.setTextColor(color[0],color[1],color[2]);doc.splitTextToSize(s,TW).forEach((l:string)=>{need(size*.45);doc.text(l,M,y);y+=size*.45})}
 const gap=(h=3)=>{y+=h}
 const e=displayedExpense(t)
 txt('ISHAYA',11,'bold',[184,74,34]);gap(1);txt(t.name,20,'bold');gap(1)
 txt(`${t.from||'—'} to ${t.dest} · ${t.days} days · ${t.trav} traveller${t.trav>1?'s':''}${t.date?' · from '+t.date:' · dates not set'}`,10);gap(2)
 txt(`Budget ${inr(t.budget)} · estimated ${inr(e.total)} · ${e.rem<0?'shortfall '+inr(-e.rem):'remaining '+inr(e.rem)}`,11,'bold');gap(4)
 for(let d=1;d<=t.days;d++){
  const w=demo?sampleWeather(t,d):t.weather?.[d-1]
  gap(2);txt(`Day ${d} · est. ${inr(e.daily[d-1])}`,14,'bold')
  if(w&&(demo||(!w.sample&&w.status==='live'))){
   txt([w.source,w.date,w.cond,w.temp===undefined?'':`${w.temp}°C`,w.rain===undefined?'':`${w.rain}% precipitation`].filter(Boolean).join(' · '),8,'normal',[110,110,100])
  }else txt(w?.message??'Live trip forecast unavailable.',8,'normal',[110,110,100])
  gap(1)
  sortActs(t.acts.filter(a=>a.day===d)).forEach(a=>{txt(`${activityTime(t,a)} ${SLOT[a.slot]} · ${a.name}${a.lock?' (locked)':''}`,10,'bold');txt(`${a.loc} · ${a.cat} · ${a.dur} h · ${a.cost?inr(a.cost*t.trav)+' est. ('+inr(a.cost)+' per person)':'Free'}`,9);txt(a.desc,9,'normal',[90,90,80]);if(a.source)txt(a.source==='curated'?'Curated example':a.source==='generic'?'General suggestion':'Traveller-edited',8);if(a.reason)txt(a.reason,8);gap(2)})}
 gap(3);txt('Budget breakdown (estimates)',14,'bold');gap(1)
 Object.entries(e.c).forEach(([k,v])=>txt(`${k}: ${inr(v)}`,10))
 txt(`Accommodation: ${e.rooms} room(s) x ${e.nights} night(s) at ${e.nightlyRate===undefined?'the ':inr(e.nightlyRate)+' per room per night, '}${STAY_LABEL[t.tier]} (illustrative).`,9,'normal',[90,90,80]);gap(1);txt(`Total estimated: ${inr(e.total)}`,11,'bold');gap(4)
 txt('Why this plan',14,'bold');gap(1);displayedInsights(t,inr).filter(line=>demo||!/^weather \(sample|^sample (rain|weather)/i.test(line)).forEach(l=>txt('- '+l,9));gap(4)
 txt('Important notes',12,'bold');gap(1)
 ;['All prices are illustrative estimates, not confirmed booking prices or verified fares.','Transport is a flat estimate per person, not a real quote. Check live fares before booking.',demo?'Weather shown is sample data.':'Forecasts may change. Check local conditions before travelling.'].forEach(l=>txt('- '+l,9))
 doc.save(`ishaya-${t.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}.pdf`)}
