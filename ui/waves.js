import { CONFIG } from '../js/config.js?v=20261221185950';
import { weatherAt } from '../js/data.js?v=20261221185950';
import { waveEstimate } from '../js/rules.js?v=20261222map';
import { hhmm, MIN } from '../js/time.js?v=20261221185950';

// Sample the compass centreline from Wouldham to the club and from there to Upnor.
// Equal intervals on each side keep the club centred, irrespective of the length of each reach.
function bearings(path) {
  const points = path.slice(1).split('L').map(s => s.split(' ').map(Number));
  const club = points.findIndex(([x,y]) => x === 50 && y === 50);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  function section(list) {
    line.setAttribute('d','M'+list.map(p=>p.join(' ')).join('L'));
    const length = line.getTotalLength();
    return Array.from({length:11},(_,i)=>{
      const a=line.getPointAtLength(Math.max(0,length*i/10-4));
      const b=line.getPointAtLength(Math.min(length,length*i/10+4));
      return Math.atan2(b.x-a.x,a.y-b.y)*180/Math.PI;
    });
  }
  const from = points.findIndex(([,y])=>y<=86);
  return [...section(points.slice(from,club+1)).slice(0,10),undefined,...section(points.slice(club)).slice(1)];
}

let angles, controller;
export function showWaves(start, st, path, follow) {
  if (!angles) angles=bearings(path);
  const directions=[];
  const now=Date.now();
  const base=follow || (start<=now && now<start+60*MIN) ? Math.max(start,now) : start;
  const data=[0,30,60,90].map(minutes=>{
    const flow=st.tide.rate(base+minutes*MIN);
    directions.push(!Number.isFinite(flow)||Math.abs(flow)<CONFIG.tide.slackRate?'':flow>0?'incoming':'outgoing');
    const t=start+minutes*MIN, w=weatherAt(st.wx,t);
    if(!w||!Number.isFinite(w.wind)||!Number.isFinite(w.dir)) return null;
    const rate=st.tide.rate(t);
    return angles.map(angle=>waveEstimate(w.wind,w.dir,rate,angle).height*100);
  });
  const root=document.querySelector('.wave');
  if(!root)return;
  if(!controller||controller.root!==root)controller=makeChart(root);
  controller.update(data,start,follow,directions);
}
function makeChart(root) {
let data, directions, scale=8.8;

const txt=(x,y,v,a='middle',size='',c='var(--ink-2)',w=400)=>`<text x="${x}" y="${y}" text-anchor="${a}" font-size="${size||'1em'}" font-weight="${w}" fill="${c}">${v}</text>`
const line=(x,y,X,Y,c='#ffffff29',w=1)=>`<path d="M${x} ${y}L${X} ${Y}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`
const box=(x,y,w,h,r,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`
const dot=(x,y,r,c='var(--ink)')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
const each=(a,fn)=>a.map(fn).join('')
const colour=v=>{let stops=document.documentElement.dataset.ink==="dark"?[[33,102,177],[0,122,133],[173,99,14],[188,61,33]]:[[130,191,255],[90,221,221],[253,208,114],[255,140,96]],t=Math.min(2.99,Math.max(0,(v-2)/2.5)),j=Math.floor(t);return 'rgb('+stops[j].map((a,k)=>Math.round(a+(stops[j+1][k]-a)*(t-j))).join(',')+')'}

const path=(v,x,y)=>{let s='M'+x(0)+' '+y(v[0]);for(let j=1;j<v.length;j++){let m=(x(j-1)+x(j))/2;s+=' C'+m+' '+y(v[j-1])+' '+m+' '+y(v[j])+' '+x(j)+' '+y(v[j])}return s}

const grad=(id,a)=>'<linearGradient id="'+id+'">'+each(a,(h,j)=>'<stop offset="'+j/(a.length-1)+'" stop-color="'+colour(h)+'"/>')+'</linearGradient>'
const el=document.querySelector('#profile'),seg=document.querySelector('.wave .seg'),motion=matchMedia('(prefers-reduced-motion: reduce)')
let current=null,target=0,frame
const probe=document.getElementById('probe'),bubble=document.getElementById('wavepin')
let position=.5,hideTimer
// Invert the cubic's horizontal component to sample the same curve the viewer sees.
function heightAt(f){
  const index=Math.min(19,Math.floor(f*20)),part=f*20-index
  let lo=0,hi=1
  for(let step=0;step<16;step++){
    const u=(lo+hi)/2
    if(u*(1.5+u*(u-1.5))<part)lo=u
    else hi=u
  }
  const u=(lo+hi)/2
  return current[index]+(current[index+1]-current[index])*u*u*(3-2*u)
}
function updateProbe(){
  const w=el.clientWidth,x=Math.min(w-5,Math.max(5,w*position)),h=heightAt(position),y=65-h*scale
  const value=Math.round(h)+'\u202fcm'
  el.setAttribute('aria-valuenow',Math.round(position*100))
  el.setAttribute('aria-valuetext',value)
  bubble.textContent=value
  const half=bubble.offsetWidth/2
  let centre=x
  if(y<29)centre+=x<w/2?half+10:-half-10
  bubble.style.left=Math.min(w-half-6,Math.max(half+6,centre))+'px'
  probe.firstElementChild.setAttribute('d','M'+x+' 2V65')
  probe.lastElementChild.setAttribute('cx',x)
  probe.lastElementChild.setAttribute('cy',y)
}
function revealPoint(f){
  clearTimeout(hideTimer)
  position=Math.max(0,Math.min(1,f))
  updateProbe()
  probe.classList.add('on')
  bubble.classList.add('on')
}
function hidePoint(){
  clearTimeout(hideTimer)
  probe.classList.remove('on')
  bubble.classList.remove('on')
}
function leavePoint(){clearTimeout(hideTimer);hideTimer=setTimeout(hidePoint,1800)}
function point(e){
  const bounds=el.getBoundingClientRect()
  revealPoint((e.clientX-bounds.left)/bounds.width)
}


el.onpointerdown=e=>{
  if(e.button!==0)return
  e.preventDefault()
  el.setPointerCapture(e.pointerId)
  point(e)
}
el.onpointermove=e=>{if(e.pointerType==='mouse'||el.hasPointerCapture(e.pointerId))point(e)}
el.onpointerup=leavePoint
el.onpointerleave=e=>{if(!el.hasPointerCapture(e.pointerId))leavePoint()}
el.onpointercancel=hidePoint
el.onblur=hidePoint
el.onfocus=()=>{if(el.matches(':focus-visible'))revealPoint(position)}
el.onkeydown=e=>{
  const next={ArrowLeft:position-.05,ArrowRight:position+.05,Home:0,End:1}[e.key]
  if(next!=null){e.preventDefault();revealPoint(next)}
  if(e.key==='Escape')hidePoint()
}
function draw(v){
const w=el.clientWidth,x=j=>j*w/20,y=a=>65-a*scale,mid=w/2
const d=path(v,x,y),fade=Math.min(w/2,parseFloat(getComputedStyle(el).getPropertyValue('--edge-fade')))
el.setAttribute('viewBox','0 0 '+w+' 88')
const direction=directions[target]
const marks=direction&&!motion.matches?Array.from({length:Math.ceil(w/20)+2},(_,i)=>'M'+(20*i-20)+' 0V65').join(''):''
const drift=marks?'<defs><clipPath id="underWave"><path d="'+d+' L'+w+' 65H0Z"/></clipPath><linearGradient id="driftTint" x2="0" y2="1"><stop stop-opacity=".03"/><stop offset=".5" stop-opacity=".048"/><stop offset="1" stop-opacity=".008"/></linearGradient></defs><g clip-path="url(#underWave)"><path class="wave-current '+direction+'" d="'+marks+'"/></g>':''
el.innerHTML='<defs>'+grad('sea',v)+'<linearGradient id="fill" x2="0" y2="1"><stop stop-color="#8fd0ff" stop-opacity=".4"/><stop offset="1" stop-color="#8fd0ff" stop-opacity=".03"/></linearGradient><linearGradient id="edgeOpacity" gradientUnits="userSpaceOnUse" x1="0" x2="'+w+'"><stop stop-color="white" stop-opacity="0"/><stop offset="'+fade/w+'" stop-color="white"/><stop offset="'+(1-fade/w)+'" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient><mask id="waveFade"><rect width="'+w+'" height="66" fill="url(#edgeOpacity)"/></mask></defs><g mask="url(#waveFade)">'+line(x(0),65,x(20),65)+'<path d="'+d+' L'+x(20)+' 65H'+x(0)+'Z" fill="url(#fill)"/>'+drift+'<path d="'+d+'" fill="none" stroke="url(#sea)" stroke-width="2.5" stroke-linecap="round"/>'+'</g>'+line(mid,y(v[10]),mid,65,'#ffffff88')+dot(mid,y(v[10]),3.5)+txt(16,82,'Wouldham','start',12)+txt(mid,82,'Club','middle',12,'var(--ink)',600)+txt(w-16,82,'Upnor','end',12)
if(probe.classList.contains('on'))updateProbe()
}
function show(i,instant=false){
  if(!data[i])return;
  cancelAnimationFrame(frame)
  const start=performance.now(),from=current,to=data[i]
  target=i
  seg.style.setProperty('--shift',i*100+'%')
  seg.querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
  const cm=Math.round(to[10]), next=data[i+1]&&Math.round(data[i+1][10])
  root.querySelector('#cm').textContent=cm
  const state=cm<2?'Flat water':cm<5?'Ripples':cm<10?'Slight chop':cm<20?'Choppy water':cm<30?'Rough water':'Very rough water'
  const trend=next==null||next===cm?'':' Waves could '+(next>cm?'rise':'fall')+' to '+next+'\u202fcm in 30 minutes.'
  root.querySelector('#noteWave').textContent=state+' at the club.'+trend
  function morph(t){
    const u=instant||motion.matches||!from?1:Math.max(0,Math.min(1,(t-start)/520)),k=u*u*(3-2*u)
    current=u===1?to:from.map((v,j)=>v+(to[j]-v)*k)
    draw(current)
    if(u<1)frame=requestAnimationFrame(morph)
  }
  morph(start)
}
const buttons=[...seg.querySelectorAll('button')]
buttons.forEach((b,i)=>b.onclick=()=>show(i))
let lastTime
return {root,update(rows,time,follow,flows){
  directions=flows
  data=rows
  buttons[0].textContent=follow?'Now':hhmm(time)
  buttons.forEach((b,i)=>b.disabled=!rows[i])
  const valid=!!rows[0]
  root.querySelector('.wave-track').hidden=!valid
  root.querySelector('.big').hidden=!valid
  if(!valid){
    cancelAnimationFrame(frame)
    root.querySelector('#noteWave').textContent='No forecast for this hour.'
    current=null
    return
  }
  scale=Math.min(8.8,56/Math.max(...rows.filter(Boolean).flat(),1))
  const changed=lastTime!==time
  if(changed)hidePoint()
  lastTime=time
  show(changed||!rows[target]?0:target,true)
}}
}