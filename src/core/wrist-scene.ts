import {wristEllipse,wristFit} from './wrist-fit';
import type {Closure} from './types';
type V={x:number;y:number;z:number};
type P={x:number;y:number;z:number};
type Face={p:P[];depth:number;shade:number;texture?:[number,number,number,number];cord?:boolean};
const TAU=Math.PI*2;
const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/a.length;
const sub=(a:V,b:V):V=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const cross=(a:V,b:V):V=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const unit=(a:V):V=>{const d=Math.hypot(a.x,a.y,a.z)||1;return{x:a.x/d,y:a.y/d,z:a.z/d};};
type Ring={y:number;x:number;z:number;a:number;b:number};
export function drawWristScene(c:HTMLCanvasElement,texture:HTMLCanvasElement,o:{wristCm:number;widthCm:number;lengthCm:number;closure:Closure;rotation:number;shape:number;skin:number;cord:string}){
 const ctx=c.getContext('2d')!,W=c.width,H=c.height,fit=wristFit(o.wristCm,o.lengthCm,o.closure);
 const body=wristEllipse(o.wristCm,o.shape),band=wristEllipse(fit.circumference,o.shape);
 const a=body.a,b=body.b,k=o.wristCm/16,angle=o.rotation*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
 // Orthographic camera with elevation, followed by a slight diagonal
 // composition. Dimensions of band and model share the same world units.
 const elev=.20,ce=Math.cos(elev),se=Math.sin(elev),roll=-.31,cr=Math.cos(roll),sr=Math.sin(roll);
 const scale=Math.min((H-82)/(Math.max(19.2*k,o.widthCm+5)),(W-68)/(Math.max(10*k,o.widthCm*.4+band.a*2.7)));
 const cx=W*.5,cy=H*.51;
 const rotate=(v:V):V=>({x:v.x*cs+v.z*sn,y:v.y,z:v.z*cs-v.x*sn});
 const camera=(v:V):V=>{const r=rotate(v);return {x:r.x,y:r.y*ce-r.z*se,z:r.z*ce+r.y*se};};
 const project=(v:V):P=>{const r=camera(v);return{x:cx+scale*(r.x*cr-r.y*sr),y:cy+scale*(r.x*sr+r.y*cr),z:r.z};};
 const faces:Face[]=[];
 function face(v:V[],tex?:Face['texture'],cord=false){
   const q=v.map(camera),normal=unit(cross(sub(q[1],q[0]),sub(q[2],q[0])));
   // Outward winding is chosen below. Hide rear-facing surfaces.
   if(normal.z<=.015)return;
   const shade=Math.max(.36,Math.min(1.05,.73+.27*(normal.z*.72-normal.x*.5-normal.y*.32)));
   faces.push({p:v.map(project),depth:mean(q.map(p=>p.z)),shade,texture:tex,cord});
 }
 function rings(r:Ring[],segments=60){
   for(let j=0;j<r.length-1;j++)for(let i=0;i<segments;i++){
     const t=i/segments*TAU,u=(i+1)/segments*TAU;
     const pt=(s:Ring,v:number):V=>({x:s.x+s.a*Math.sin(v),y:s.y,z:s.z+s.b*Math.cos(v)});
     face([pt(r[j],t),pt(r[j],u),pt(r[j+1],u),pt(r[j+1],t)]);
   }
 }
 // Tapered forearm, wrist and palm. Palm geometry connects to four distinct
 // rounded fingers and a thumb branch. This is a stylized anatomical model,
 // not a scan of the user's hand.
 const ring=(y:number,ax:number,bx:number,x=0,z=0):Ring=>({y:y*k,x:x*a,z:z*b,a:ax*a,b:bx*b});
 const prof=[ring(-5.3,.91,.49,.05),ring(-4.8,1.19,.57,.03),ring(-3.9,1.25,.62),ring(-2.8,1.08,.67),ring(-1.5,.97,.85),ring(0,1,1),ring(1.4,1.06,1.05),ring(3.2,1.16,1.10),ring(5.5,1.28,1.16),ring(8.7,1.39,1.21)];
 // Interpolate rings for smoother lighting along the silhouette.
 const smooth:Ring[]=[];for(let i=0;i<prof.length-1;i++){const p=prof[i],q=prof[i+1];for(let j=0;j<5;j++){const t=j/5;smooth.push({y:p.y+(q.y-p.y)*t,x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,a:p.a+(q.a-p.a)*t,b:p.b+(q.b-p.b)*t});}}smooth.push(prof[prof.length-1]);rings(smooth);
 for(const [x,tip,rad] of [[-.83,-7.2,.26],[-.29,-8.7,.29],[.29,-9.1,.29],[.83,-8.25,.26]]){
   const r:Ring[]=[];for(let j=0;j<=18;j++){const t=j/18,y=(tip+(-4.25-tip)*t)*k;const width=Math.min(1,Math.sqrt(Math.max(.002,1-Math.pow(Math.max(0,1-t*6),2))))*(1+.07*Math.sin(t*Math.PI));
    r.push({y,x:(x+(1-t)*x*.09)*a,z:0,a:rad*a*width,b:.38*b*width});}rings(r,32);
 }
 const thumb:Ring[]=[];for(let j=0;j<=22;j++){const t=j/22;const width=Math.min(1,Math.sqrt(Math.max(.002,1-Math.pow(Math.max(0,1-t*5),2))));thumb.push({y:(-4.9+3.1*t)*k,x:(-1.6+.77*t)*a,z:.18*b,a:(.27+.12*t)*a*width,b:.48*b*width});}rings(thumb,36);
 // The band is a real curved surface, not a rescaled flat sticker. Its
 // texture's horizontal coordinate follows equal arc lengths of the ellipse.
 const cover=fit.coverage,portion=Math.min(1,fit.circumference/Math.max(.001,o.lengthCm)),start=-cover/2;
 const segments=Math.max(180,Math.ceil(texture.width/4));
 for(let i=0;i<segments;i++){
   const u=i/segments,v=(i+1)/segments,p=band.point(start+u*cover),q=band.point(start+v*cover);
   // split across width to model mild forearm taper; use the actual width.
   const across=12;
   const point=(p:{x:number;z:number},j:number)=>{const y=(j/across-.5)*o.widthCm;const yk=y/k;let ra=1,rb=1;for(let i=0;i<prof.length-1;i++){if(y>=prof[i].y&&y<=prof[i+1].y){const t=(y-prof[i].y)/(prof[i+1].y-prof[i].y);ra=(prof[i].a+(prof[i+1].a-prof[i].a)*t)/a;rb=(prof[i].b+(prof[i+1].b-prof[i].b)*t)/b;break;}}const clearance=body.a/band.a;const xScale=Math.max(1+Math.max(0,yk)*.025,ra*clearance+.025),zScale=Math.max(1,rb*clearance+.025);return {x:p.x*xScale,y,z:p.z*zScale};};
   for(let j=0;j<across;j++)face([point(p,j),point(q,j),point(q,j+1),point(p,j+1)],[u*portion*texture.width,j/across*texture.height,(v-u)*portion*texture.width,texture.height/across]);
 }
 // Show approximate closure cords only if nominal gap is bridgeable.
 if(fit.gap>0&&fit.gap<=fit.desiredGap+1){
   for(let i=0;i<64;i++){const p=band.point(start+cover+(1-cover)*i/64),q=band.point(start+cover+(1-cover)*(i+1)/64);
     for(const dy of [-.12,.12])face([{...p,y:dy-.045},{...q,y:dy-.045},{...q,y:dy+.045},{...p,y:dy+.045}],undefined,true);
   }
 }
 const bg=ctx.createRadialGradient(W*.43,H*.35,10,W*.5,H*.52,W*.73);bg.addColorStop(0,'#faf7f0');bg.addColorStop(1,'#c9c3b5');ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
 ctx.save();ctx.translate(W*.52,H*.65);ctx.rotate(-.30);ctx.fillStyle='#59452d20';ctx.filter='blur(18px)';ctx.beginPath();ctx.ellipse(20,35,Math.min(W*.25,a*scale*1.35),H*.4,0,0,TAU);ctx.fill();ctx.restore();
 const skins=[[233,192,161],[191,139,106],[135,89,67],[92,57,44]],skin=skins[o.skin]??skins[0];
 faces.sort((p,q)=>p.depth-q.depth);
 function path(p:P[]){ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);for(let i=1;i<p.length;i++)ctx.lineTo(p[i].x,p[i].y);ctx.closePath();}
 for(const f of faces){
   const p=f.p;
   if(f.texture){
     const [sx,sy,sw,sh]=f.texture;
     // Affine map each small quad; the approximation error is subpixel.
     ctx.save();path(p);ctx.clip();ctx.transform((p[1].x-p[0].x)/sw,(p[1].y-p[0].y)/sw,(p[3].x-p[0].x)/sh,(p[3].y-p[0].y)/sh,p[0].x,p[0].y);
     ctx.drawImage(texture,sx,sy,sw,sh,0,0,sw+.4,sh+.4);ctx.restore();path(p);ctx.fillStyle='rgba(15,9,5,'+Math.max(0,(1-f.shade)*.75)+')';ctx.fill();
   }else{
     const color=f.cord?o.cord:'rgb('+skin.map(v=>Math.round(v*f.shade)).join(',')+')';
     path(p);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=.55;ctx.stroke();
   }
 }
 // Compact scale reference, sharing the model's world-unit scale.
 ctx.strokeStyle='#4b514a';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(24,H-25);ctx.lineTo(24+scale,H-25);ctx.moveTo(24,H-30);ctx.lineTo(24,H-20);ctx.moveTo(24+scale,H-30);ctx.lineTo(24+scale,H-20);ctx.stroke();ctx.fillStyle='#4b514a';ctx.font='13px sans-serif';ctx.fillText('1 cm',24,H-37);
}
