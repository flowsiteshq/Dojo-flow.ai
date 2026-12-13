import {useEffect} from 'react'
import {useSearchParams} from 'react-router-dom'
import {trpc} from '@/lib/trpc'
import {toast} from 'sonner'

export function CreditsRefreshOnReturn(){
 const [params,setParams]=useSearchParams(),utils=trpc.useUtils()
 useEffect(()=>{
  const state=params.get('credits')
  if(state!=='success'&&state!=='cancel')return
  if(state==='success'){
   toast.info('Refreshing credit balance. Confirmed payments appear in credit history.')
   void utils.credits.invalidate()
   void utils.subscription.invalidate()
  }else toast.info('Checkout closed.')
  const next=new URLSearchParams(params)
  next.delete('credits')
  setParams(next,{replace:true})
 },[params,setParams,utils])
 return null
}
