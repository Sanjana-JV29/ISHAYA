import {useEffect,useState} from 'react'
import type {Trip,Weather} from './types'
import {api} from './services/api'

export function useWeather(trip:Trip){
 const [w,setW]=useState<Weather[]>([])
 const [loading,setLoading]=useState(true)
 const [err,setErr]=useState('')
 const {dest,days,date}=trip
 useEffect(()=>{
  let live=true
  setLoading(true)
  setErr('')
  const load=async()=>{
   const result:Weather[]=[]
   for(let day=1;day<=days&&live;day++)result.push(await api.getWeather({dest,date},day))
   return result
  }
  load()
   .then(result=>{if(live)setW(result)})
   .catch(error=>{if(live)setErr(error instanceof Error?error.message:'Weather unavailable.')})
   .finally(()=>{if(live)setLoading(false)})
  return()=>{live=false}
 },[dest,days,date])
 return {w,loading,err}
}
