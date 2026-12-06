import {destinationImage} from '../data/destinationImages'
export const B='inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay disabled:opacity-40'
export const PB=B+' bg-ink text-paper hover:bg-clay',GB=B+' border border-ink/25 hover:bg-ink/5',IN='w-full rounded-md border border-line bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-clay/60'
export function DestinationPhoto({dest,className='',priority=false}:{dest:string;className?:string;priority?:boolean}){
 const image=destinationImage(dest)
 return <img
  src={image.src} alt={image.alt} width="1600" height="1000"
  loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async"
  className={`block h-full w-full object-cover ${className}`}
 />
}
export const Head=({h,p}:{h:string;p?:string})=><header className="mb-6"><h1 className="sf text-3xl md:text-4xl font-bold">{h}</h1>{p&&<p className="text-ink/70 mt-1 max-w-xl">{p}</p>}</header>
export const Field=({label,err,children}:{label:string;err?:string;children:React.ReactNode})=><label className="block"><span className="text-sm font-medium">{label}</span><div className="mt-1">{children}</div>{err&&<span className="text-xs text-clay" role="alert">{err}</span>}</label>
