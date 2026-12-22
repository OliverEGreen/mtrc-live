let finishMotion=null,motionToken=0,activeMoves=[]
function shown(node){
 if(!node)return false
 const r=node.getBoundingClientRect()
 return r.bottom>0&&r.top<innerHeight&&r.width>0
}
const find=s=>document.querySelector(s)
function captureMotion(){
 const get=s=>{const el=find(s);return shown(el)?el:null}
 const tide=get('#chart'),strip=get('#rowstrip'),sun=get('.wavebox'),wind=get('.rose-needle'),feel=get('.feels .fbar')
 const before={
 tide:tide&&[...tide.querySelectorAll('g[mask]>path')].map(p=>getComputedStyle(p).d),
 marks:tide&&[...tide.querySelectorAll('svg>circle,svg>text')].map(p=>[p.tagName,+p.getAttribute('cx')||+p.getAttribute('x'),+p.getAttribute('cy')||+p.getAttribute('y')]),
 scroll:strip?.scrollLeft, bars:strip&&[...strip.querySelectorAll('.rb i')].map(el=>parseFloat(el.style.height)),
 wind:wind&&+wind.firstElementChild.getAttribute('transform').match(/-?[\d.]+/)[0],
 sun:sun&&[parseFloat(sun.querySelector('i').style.left),parseFloat(sun.querySelector('i').style.top)],
 feel:feel&&[feel.classList.contains('cold'),parseFloat(feel.style.getPropertyValue('--f'))]
 }
 return before
}
function moveToTime(before){
 const timing={duration:340,easing:'cubic-bezier(.22,.65,.25,1)'}
 function glide(el,a,b){if(el)activeMoves.push(el.animate([a,b],timing))}
 if(before.tide&&shown(find('#chart'))){
  const chart=find('#chart')
  chart.querySelectorAll('g[mask]>path').forEach((p,i)=>{
   const d=getComputedStyle(p).d
   if(d!==before.tide[i]&&before.tide[i])glide(p,{d:before.tide[i]},{d})
  })
  const dots=[...chart.querySelectorAll('svg>circle,svg>text')]
  dots.forEach((p,i)=>{
   const x=+p.getAttribute('cx')||+p.getAttribute('x'),y=+p.getAttribute('cy')||+p.getAttribute('y')
   const old=before.marks.filter(([tag,a,b],j)=>tag===p.tagName&&Math.abs(y-b)<30&&(tag!=='text'||before.marks[j-1]?.[0]===dots[i-1]?.tagName)).sort((a,b)=>Math.abs(a[1]-x)-Math.abs(b[1]-x))[0]
   if(!old||Math.abs(x-old[1])>chart.clientWidth*.2)glide(p,{opacity:0},{opacity:1})
   else glide(p,{translate:(old[1]-x)+'px '+(old[2]-y)+'px'},{translate:'0px 0px'})
  })
 }
 const needle=find('.rose-needle'),bar=find('.feels .fbar'),sun=find('.wavebox i')
 if(before.wind!=null&&shown(needle)){
  const delta=(before.wind-Number(needle.firstElementChild.getAttribute('transform').match(/-?[\d.]+/)[0])+540)%360-180
  if(delta)glide(needle,{rotate:delta+'deg'},{rotate:'0deg'})
 }
 const ticks=[]
 if(before.sun&&shown(sun)){
  const [x,y]=before.sun,u=parseFloat(sun.style.left),v=parseFloat(sun.style.top)
  const yAt=x=>100*(30-17*Math.cos((x-50)*Math.PI/50))/58
  if(x!==u||y!==v)ticks.push(k=>{let a=x+(u-x)*k;sun.style.left=a+'%';sun.style.top=(yAt(a)+(1-k)*(y-yAt(x))+k*(v-yAt(u)))+'%'})
 }
 if(before.feel&&shown(bar)){
  const a=before.feel[0]===bar.classList.contains('cold')?before.feel[1]:0,b=+bar.style.getPropertyValue('--f')
  if(a!==b)ticks.push(k=>bar.style.setProperty('--f',a+(b-a)*k))
 }
 const row=find('#rowstrip')
 if(before.bars&&shown(row)){
  const a=before.scroll,b=row.scrollLeft
  if(Math.abs(a-b)<row.clientWidth*1.5&&Math.abs(a-b)>1)ticks.push(k=>row.scrollLeft=a+(b-a)*k)
  const r=row.getBoundingClientRect(),changed=[]
  row.querySelectorAll('.rb i').forEach((el,i)=>{
   const rect=el.getBoundingClientRect(),v=parseFloat(el.style.height)
   if(rect.right>=r.left&&rect.left<=r.right&&before.bars[i]!=null&&v!==before.bars[i])changed.push([el,before.bars[i],v])
  })
  if(changed.length)ticks.push(k=>{for(const [el,a,b] of changed)el.style.height=a+(b-a)*k+'px'})
 }
 const t0=performance.now()
 function step(t){
  const f=Math.max(0,Math.min(1,(t-t0)/340)),k=1-(1-f)**3
  for(const update of ticks)update(k)
  if(f<1)motionToken=requestAnimationFrame(step)
 }
 finishMotion=()=>{for(const update of ticks)update(1)};if(ticks.length)step(t0)
}
export function chooseTime(draw){
 const enabled=!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches
 const before=enabled?captureMotion():null
 cancelAnimationFrame(motionToken);finishMotion?.();finishMotion=null
 for(const a of activeMoves)a.cancel()
 activeMoves=[]
 draw()
 if(before)moveToTime(before)
}
