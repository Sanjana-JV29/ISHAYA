import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Compass,Minus,Send,Undo2} from 'lucide-react'
import type {AssistantMode} from '../types'
import {api,MODE} from '../services/api'
import {useApp} from '../state/store'
import {GB,IN,PB} from './ui'

const desktop='(min-width: 1200px)'

export function Assistant({day,expanded,onExpandedChange}:{
 day:number
 expanded:boolean
 onExpandedChange:(expanded:boolean)=>void
}){
 const {s,a,trip}=useApp()
 const [message,setMessage]=useState('')
 const [configured,setConfigured]=useState<AssistantMode>()
 const [isDesktop,setIsDesktop]=useState(()=>window.matchMedia(desktop).matches)
 const panel=useRef<HTMLDialogElement>(null)
 const launcher=useRef<HTMLButtonElement>(null)
 const history=useRef<HTMLDivElement>(null)
 const scroll=useRef({top:0,follow:true})
 const restoreFocus=useRef(false)
 const minimize=useCallback(()=>{
  restoreFocus.current=true
  onExpandedChange(false)
 },[onExpandedChange])

 useEffect(()=>{
  const query=window.matchMedia(desktop)
  const sync=()=>setIsDesktop(query.matches)
  query.addEventListener('change',sync)
  return()=>query.removeEventListener('change',sync)
 },[])

 useEffect(()=>{
  let live=true
  void api.assistantMode().then(mode=>{if(live)setConfigured(mode)}).catch(()=>{})
  return()=>{live=false}
 },[])

 useEffect(()=>{
  if(!expanded||!isDesktop)return
  const closeOnEscape=(event:KeyboardEvent)=>{
   if(event.key==='Escape'&&!event.defaultPrevented)minimize()
  }
  window.addEventListener('keydown',closeOnEscape)
  return()=>window.removeEventListener('keydown',closeOnEscape)
 },[expanded,isDesktop,minimize])

 useLayoutEffect(()=>{
  const dialog=panel.current
  if(!dialog)return
  if(expanded&&dialog.open&&dialog.matches(':modal')===isDesktop)dialog.close()
  if(expanded&&!dialog.open){
   if(isDesktop)dialog.show()
   else dialog.showModal()
  }
  if(!expanded&&dialog.open)dialog.close()
  if(!expanded&&restoreFocus.current){
   launcher.current?.focus({preventScroll:true})
   restoreFocus.current=false
  }
 },[expanded,isDesktop])

 useLayoutEffect(()=>{
  if(!expanded||isDesktop)return
  const dialog=panel.current
  const viewport=window.visualViewport
  if(!dialog||!viewport)return
  const sync=()=>{
   dialog.style.setProperty('--assistant-viewport-top',`${viewport.offsetTop}px`)
   dialog.style.setProperty('--assistant-viewport-height',`${viewport.height}px`)
  }
  sync()
  viewport.addEventListener('resize',sync)
  viewport.addEventListener('scroll',sync)
  return()=>{
   viewport.removeEventListener('resize',sync)
   viewport.removeEventListener('scroll',sync)
   dialog.style.removeProperty('--assistant-viewport-top')
   dialog.style.removeProperty('--assistant-viewport-height')
  }
 },[expanded,isDesktop])

 useLayoutEffect(()=>{
  const log=history.current
  if(expanded&&log)log.scrollTop=scroll.current.follow?log.scrollHeight:scroll.current.top
 },[expanded,isDesktop,s.msgs,s.summary,s.busy,s.error])

 if(!trip)return null
 const canUndo=(s.undo[trip.id]?.length??0)>0
 const mode=s.assistantMode??configured
 const modeLabel=MODE==='local'?'Local demo · rule-based':mode==='groq'?
  (s.assistantMode==='groq'?'AI-powered intent · Groq':'Groq configured'):
  mode==='rules'?'Rule-based assistant':'Assistant mode pending'
 const send=(text:string)=>{
  if(!text.trim()||s.busy)return
  scroll.current.follow=true
  void a.modify(text.trim(),day)
 }

 return <>
  {!expanded&&<button ref={launcher} type="button" className="assistant-launcher" aria-expanded={false}
   aria-controls="trip-assistant" aria-haspopup={isDesktop?undefined:'dialog'}
   onClick={()=>onExpandedChange(true)}><Compass aria-hidden="true"/>Ask Ishaya</button>}
  <dialog ref={panel} id="trip-assistant" className="assistant-panel" aria-labelledby="trip-assistant-title"
   onCancel={event=>{event.preventDefault();minimize()}}>
   <header className="assistant-header">
    <span className="assistant-avatar"><Compass aria-hidden="true"/></span>
    <div className="min-w-0 flex-1">
     <h2 id="trip-assistant-title" className="sf text-lg font-bold">Trip Assistant</h2>
     <p className="text-xs text-ink/70">{modeLabel}</p>
    </div>
    <button type="button" className={`${GB} !px-2.5 !py-2`} aria-label="Undo last trip change"
     disabled={!canUndo||s.busy} onClick={a.undo}><Undo2 aria-hidden="true"/><span>Undo</span></button>
    <button type="button" className={`${GB} !p-2`} aria-label="Minimize assistant" onClick={minimize}>
     <Minus aria-hidden="true"/>
    </button>
   </header>

   <div ref={history} className="assistant-history" role="log" aria-label="Conversation" tabIndex={0}
    onScroll={event=>{
     const log=event.currentTarget
     if(!panel.current?.open)return
     scroll.current={top:log.scrollTop,follow:log.scrollHeight-log.clientHeight-log.scrollTop<32}
    }}>
    {s.msgs.map((item,index)=><div key={index} className={`assistant-message ${item.r==='u'?'assistant-message--user':item.chg?'assistant-message--change':''}`}>
     <span className="sr-only">{item.r==='u'?'You: ':'Ishaya: '}</span>
     {item.chg&&<p className="mb-1 text-xs font-semibold">Trip updated</p>}
     <p className="whitespace-pre-wrap">{item.t}</p>
    </div>)}
    {s.summary&&<section className="assistant-message" aria-label="Change summary">
     <h3 className="text-sm font-semibold">Change summary</h3>
     <p className="mt-1 text-xs text-ink/70">Estimated spend {s.summary.before.toLocaleString('en-IN')} → {s.summary.after.toLocaleString('en-IN')} INR</p>
     {s.summary.before>s.summary.after&&<p className="mt-1 text-xs font-semibold">Estimated savings {(s.summary.before-s.summary.after).toLocaleString('en-IN')} INR</p>}
     <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">{s.summary.lines.map((line,index)=><li key={index}>{line}</li>)}</ul>
    </section>}
    {!isDesktop&&s.error&&<p className="assistant-message text-clay" role="alert">{s.error}</p>}
    {s.busy&&<p role="status" className="text-xs text-ink/70">Processing your request…</p>}
   </div>

   <footer className="assistant-footer">
    <div className="flex flex-wrap gap-1.5" aria-label="Suggestions for this trip">
     <button type="button" className="assistant-suggestion" disabled={s.busy} onClick={()=>send(`Make Day ${day} more relaxed`)}>Relax Day {day}</button>
     <button type="button" className="assistant-suggestion" disabled={s.busy} onClick={()=>send('Replace expensive activities')}>Find cheaper options</button>
    </div>
    <form className="flex min-w-0 gap-2" onSubmit={event=>{
     event.preventDefault()
     if(!message.trim()||s.busy)return
     send(message)
     setMessage('')
    }}>
     <input aria-label="Message to assistant" className={`${IN} min-w-0 !text-base`} value={message} maxLength={400}
      onChange={event=>setMessage(event.target.value)} placeholder="Ask about your trip…" enterKeyHint="send"/>
     <button className={`${PB} shrink-0 !px-3`} aria-label="Send" disabled={!message.trim()||s.busy}><Send aria-hidden="true"/></button>
    </form>
   </footer>
  </dialog>
 </>
}
