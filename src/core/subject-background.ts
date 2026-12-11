// Explicit background replacement: four-connected outside mask. The source
// stays untouched. Uniform-border detection intentionally refuses uncertain photos.
export type Raster={width:number;height:number;data:Uint8ClampedArray};
export type RGB=[number,number,number];
const distance=(a:RGB,b:RGB)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/Math.sqrt(3);
export function exteriorMask(r:Raster,opts:{mode:'keep'|'transparent'|'replace';sample?:RGB;tolerance?:number}){
 const {width:w,height:h,data:d}=r,n=w*h;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||d.length!==n*4)throw new RangeError('Raster');
 const mask=new Uint8Array(n),seen=new Uint8Array(n),q=new Int32Array(n);
 const rgb=(i:number):RGB=>[d[i*4],d[i*4+1],d[i*4+2]];
 const transparent=(i:number)=>d[i*4+3]<128;
 const border:number[]=[];for(let x=0;x<w;x++){border.push(x);if(h>1)border.push((h-1)*w+x);}for(let y=1;y<h-1;y++){border.push(y*w);if(w>1)border.push(y*w+w-1);}
 const opaque=border.filter(i=>!transparent(i));const stride=Math.max(1,Math.ceil(opaque.length/128));const samples=opaque.filter((_,i)=>i%stride===0).map(rgb);
 const tolerance=Math.max(0,Math.min(100,opts.tolerance??18));
 let chosen=opts.sample,best=0;
 if(opts.mode==='replace'&&!chosen&&samples.length){for(const a of samples){const hits=samples.filter(b=>distance(a,b)<=tolerance).length;if(hits>best){best=hits;chosen=a;}}if(best/samples.length<.8)chosen=undefined;}
 for(let i=0;i<n;i++)if(transparent(i))mask[i]=1;
 if(opts.mode!=='replace'||!chosen)return {mask,detected:false,warning:opts.mode==='replace'?'uncertain-border':undefined};
 let head=0,tail=0;const push=(i:number)=>{if(seen[i])return;seen[i]=1;if(!transparent(i)&&distance(rgb(i),chosen!)>tolerance)return;mask[i]=1;q[tail++]=i;};
 for(const i of border)push(i);
 while(head<tail){const i=q[head++],x=i%w,y=Math.floor(i/w);if(x>0)push(i-1);if(x+1<w)push(i+1);if(y>0)push(i-w);if(y+1<h)push(i+w);}
 if(mask.every(v=>v===1)){for(let i=0;i<n;i++)mask[i]=transparent(i)?1:0;return {mask,detected:false,warning:'empty-subject'};}
 return {mask,detected:true,warning:undefined};
}
