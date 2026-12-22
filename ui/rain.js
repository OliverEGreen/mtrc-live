import {weatherAt} from '../js/data.js?v=20261221185950';
import {CONFIG} from '../js/config.js?v=20261221185950';
import {W} from './words.js?v=20261221185950';
import {hhmm, MIN} from '../js/time.js?v=20261221185950';

const url='https://raw.githubusercontent.com/OliverEGreen/mtrc-live/rain-data/rain.json'
const quarter=15*MIN
let maps, lastFetch=0, busy=false, selection, player
const size=180*220
const colours=[[0,34,108,255,0],[.4,33,115,248,98],[1.5,16,142,255,175],[3,21,195,253,199],[5,44,212,185,210],[7,117,225,110,224],[9,255,214,65,237],[13,255,129,51,245],[30,247,90,102,245]]
const palette=new Uint8ClampedArray(3001*4)
for(let n=0;n<=3000;n++){
 const mm=n/100,k=colours.findIndex(c=>c[0]>=mm&&c[0]>0)
 const a=colours[k-1],b=colours[k]
 for(let z=0;z<4;z++)palette[n*4+z]=a[z+1]+(b[z+1]-a[z+1])*(mm-a[0])/(b[0]-a[0])
}
const rgba=new Uint32Array(palette.buffer)


function fields(xy,encoded){
 const bytes=encoded.map(s=>atobSafe(s||encoded[0]))
 const keys=Array.from({length:5},()=>new Float32Array(size))
 const sites=xy.map(([x,y],i)=>[x,y,bytes.map(s=>s.charCodeAt(i)/10)])
 // Project the forecast grid only once. Reuse the five rainfall fields on every pass.
for(let j=0;j<220;j++)for(let i=0;i<180;i++){
 const x=(i-89.5)*.61,y=(j-109.5)*.61,u=Math.round(x/6)+9,v=Math.round(y/6)+12,p=j*180+i
 let total=0
 for(let b=Math.max(0,v-2);b<=Math.min(24,v+2);b++)for(let a=Math.max(0,u-2);a<=Math.min(18,u+2);a++){
  const [px,py,z]=sites[b*19+a],d=(px-x)**2+(py-y)**2
  if(d>=100)continue
  const w=(10-Math.sqrt(d))**2/(d+1)
  total+=w
  for(let f=0;f<5;f++)keys[f][p]+=w*z[f]
 }
 for(const field of keys)field[p]/=total||1
}
// Shape-preserving slopes keep motion continuous and prevent overshoot at the samples.
const slope=keys.map(()=>new Float32Array(size))
for(let f=1;f<4;f++)for(let p=0;p<size;p++){
 const l=keys[f][p]-keys[f-1][p],r=keys[f+1][p]-keys[f][p]
 if(l*r>0)slope[f][p]=2*l*r/(l+r)
}

 return {keys,slope}
}
function atobSafe(text){
 const bytes=atob(text)
 if(bytes.length!==475)throw new Error('Incomplete rain grid')
 return bytes
}

function clubReading(wx,start) {
 const rates=[0,1,2,3].map(i=>weatherAt(wx,start+i*quarter+7*MIN)?.rate)
 if(!rates.every(Number.isFinite))return null
 const total=rates.reduce((a,b)=>a+b,0)/4
 const peak=Math.max(...rates),r=CONFIG.rain
 const level=peak<r.drizzle?0:peak<r.light?1:peak<r.moderate?2:peak<r.heavy?3:4
 const kind=[null,'drizzle','light','moderate','heavy'][level]
 const amount=level===0?'0':total<.05?'<0.1':total.toFixed(1)
 return {amount:amount+' mm',level,word:kind?W.rain[kind]:'',total}
}

function createPlayer(tile,frames,readings,base){
 const {keys,slope}=fields(maps.xy,frames)
 const button=tile.querySelector('.play-rain')
 const canvas=tile.querySelector('canvas'),ctx=canvas.getContext('2d')
 const frame=ctx.createImageData(180,220),pixels=new Uint32Array(frame.data.buffer)
 const caption=tile.querySelector('.rain-when'),bar=tile.querySelector('.rain-progress i')
 const reduce=matchMedia('(prefers-reduced-motion:reduce)')
 let playing=false,visible=false,raf=0,last=null,elapsed=0,shown=-1
 const step=2000,span=4*step,hold=600,rewind=1200,period=span+hold*2+rewind
 function render(pos){
   const f=Math.min(3,Math.floor(pos)),t=pos-f,q=1-t
   const a=keys[f],b=keys[f+1],l=slope[f],r=slope[f+1]
   const mix=t*t*(3-2*t),left=t*q*q,right=t*t*q
   for(let p=0;p<size;p++){
     const v=a[p]+mix*(b[p]-a[p])+left*l[p]-right*r[p]
     pixels[p]=rgba[Math.min(3000,Math.max(0,Math.round(v*100)))]
   }
   ctx.putImageData(frame,0,0)
 }
 // Dissolve once at the loop seam without stacking translucent layers.
 const endpoints=[0,4].map(pos=>{render(pos);return frame.data.slice()})
 function loopBack(t){
   const [a,b]=endpoints
   for(let p=0;p<frame.data.length;p++)frame.data[p]=b[p]+t*(a[p]-b[p])
   ctx.putImageData(frame,0,0)
 }

 const amount=tile.querySelector('.big'), note=tile.querySelector('.say')
 const originalText=note.textContent, originalAmount=amount.textContent
 function label(i){
   if(i===shown)return
   shown=i
   const current=readings[i], next=readings[i+4]
   amount.textContent=current.amount
   if(!current.level)note.textContent=!readings[0].level ? originalText : ''
   else if(next && next.level<current.level && next.total<current.total)
      note.textContent=current.word+' easing over the next hour.'
   else note.textContent=current.word
   caption.textContent=i?'+'+i*15+' min':base
 }
 function paint(ms){
   const back=Math.max(0,Math.min(1,(ms-span-hold)/rewind))
   const reset=back*back*(3-2*back)
   const pos=Math.min(4,ms/step)*(1-reset)
   const i=back>0?(back>=.5?0:4):Math.round(pos)
   if(back>0&&back<1&&!reduce.matches)loopBack(reset)
   else if(!reduce.matches||i!==shown)render(reduce.matches?i:pos)
   bar.style.transform='scaleX('+((reduce.matches?i:pos)/4)+')'
   label(i)
 }
 function tick(now){
   if(last!==null)elapsed=(elapsed+Math.min(80,now-last))%period
   last=now
   paint(elapsed)
   raf=requestAnimationFrame(tick)
 }
 function schedule(){
   cancelAnimationFrame(raf)
   last=null
   if(playing&&visible&&!document.hidden)raf=requestAnimationFrame(tick)
 }
 button.onclick=()=>{
   playing=!playing
   button.setAttribute('aria-pressed',String(playing))
   button.setAttribute('aria-label',playing?'Pause rain':'Play rain')
   if(!playing){elapsed=0;paint(0)}
   schedule()
 }

 const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;schedule()})
 observer.observe(tile)
 document.addEventListener('visibilitychange',schedule)
 const ready=frames.every(Boolean)&&readings.slice(0,5).every(Boolean)
 button.hidden=caption.hidden=bar.parentNode.hidden=!ready
 paint(0)
 return ()=>{
   cancelAnimationFrame(raf)
   observer.disconnect()
   document.removeEventListener('visibilitychange',schedule)
   button.onclick=null
   button.setAttribute('aria-pressed','false')
   button.setAttribute('aria-label','Play rain')
   button.hidden=caption.hidden=bar.parentNode.hidden=true
   amount.textContent=originalAmount
   note.textContent=originalText
   ctx.clearRect(0,0,180,220)
 }
}

function refresh(){
 const {tile,wx,start,base}=selection
 if(!tile?.isConnected||!wx||!tile.querySelector('.big'))return
 if(player && player.tile===tile && player.start===start && player.wx===wx && player.base===base && player.maps===maps)return
 player?.destroy()
 player=null
 if(!maps)return
 const end=(Math.round(start/quarter)+4)*900
 const frames=Array.from({length:5},(_,i)=>maps.frames[end+i*900])
 const readings=Array.from({length:9},(_,i)=>clubReading(wx,start+i*quarter))
 if(!frames[0]||!readings[0])return
 const destroy=createPlayer(tile,frames,readings,base)
 player={tile,wx,start,base,maps,destroy}
}

export function showRain(start,wx,follow){
 selection={tile:document.querySelector('.forecast'),wx,start,base:follow?'Now':hhmm(start)}
 if(maps&&Date.now()-maps.updated>18*3600000)maps=null
 refresh()
 if(busy||Date.now()-lastFetch<(maps?3600000:300000))return
 busy=true
 lastFetch=Date.now()
 fetch(url).then(r=>{if(!r.ok)throw new Error('Rain unavailable');return r.json()})
 .then(data=>{
   if(data.xy?.length===475 && data.frames && Date.now()-data.updated<18*3600000){
     maps=data
     refresh()
   }
 }).catch(()=>{}).finally(()=>{busy=false})
}
