// The grid is published by the scheduled forecast job. Times are UTC hour ends.
const source = 'https://raw.githubusercontent.com/OliverEGreen/mtrc-live/rain-data/rain.json';
let weather, lastCheck = 0, pending = false, selected;
const hour = 3600000;
const cache = new Map();

function paint(xy, encoded) {
  if (cache.has(encoded)) return cache.get(encoded);
  const bytes = atob(encoded);
  if (bytes.length !== 475 || xy.length !== 475) return '';
  const grid = xy.map(([x, y], i) => [x, y, bytes.charCodeAt(i) / 10]);
  const c=document.createElement('canvas');c.width=180;c.height=220
  const ctx=c.getContext('2d'),im=ctx.createImageData(180,220)
  const colours=[[0,34,108,255,0],[.4,33,115,248,98],[1.5,16,142,255,175],[3,21,195,253,199],[5,44,212,185,210],[7,117,225,110,224],[9,255,214,65,237],[13,255,129,51,245],[30,247,90,102,245]]
  for(let j=0;j<220;j++)for(let i=0;i<180;i++){
   const x=(i-89.5)*.61,y=(j-109.5)*.61,u=Math.round(x/6)+9,v=Math.round(y/6)+12
   let total=0,sum=0
   for(let b=Math.max(0,v-2);b<=Math.min(24,v+2);b++)for(let a=Math.max(0,u-2);a<=Math.min(18,u+2);a++){
   const [px,py,z]=grid[b*19+a],d=(px-x)**2+(py-y)**2
   if(d>=100)continue
   const w=(10-Math.sqrt(d))**2/(d+1);total+=w;sum+=w*z
   }
   const mm=sum/total||0,k=colours.findIndex(a=>a[0]>mm),low=colours[k-1],high=colours[k]
   for(let n=1;n<=4;n++)im.data[4*(j*180+i)+n-1]=low[n]+(high[n]-low[n])*(mm-low[0])/(high[0]-low[0])
  }
  ctx.putImageData(im, 0, 0);
  const url = c.toDataURL();
  if (cache.size >= 6) cache.delete(cache.keys().next().value);
  cache.set(encoded, url);
  return url;
}

function update() {
  const image = document.querySelector('.estuary image');
  if (!image) return;
  const data = weather && Date.now() - weather.updated < 18 * hour && weather.frames[selected];
  if (!data) {
    image.removeAttribute('href');
    return;
  }
  const src = paint(weather.xy, data);
  if (src && image.getAttribute('href') !== src) image.setAttribute('href', src);
}

export function showRain(midpoint) {
  selected = Math.round((midpoint + hour / 2) / hour) * 3600;
  update();
  if (pending || Date.now() - lastCheck < (weather ? hour : 5 * 60000)) return;
  pending = true;
  lastCheck = Date.now();
  fetch(source).then(r => {
    if (!r.ok) throw new Error('Rain map unavailable');
    return r.json();
  }).then(data => {
    if (!data.frames || data.xy?.length !== 475) return;
    weather = data;
    cache.clear();
    update();
  }).catch(() => {}).finally(() => { pending = false; });
}
