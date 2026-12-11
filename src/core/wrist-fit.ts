import {CLOSURE_GAP_CM,WRIST_EASE_CM} from './compose';
import type {Closure} from './types';
export function stringsForWidth(cm:number,knotW:number){
 if(!Number.isFinite(cm)||!Number.isFinite(knotW)||knotW<=0)throw new RangeError('Width');
 return Math.max(4,Math.min(40,Math.round(cm/knotW)));
}
export function wristFit(wristCm:number,lengthCm:number,closure:Closure){
 const circumference=Math.max(1,wristCm+WRIST_EASE_CM);
 const desiredGap=CLOSURE_GAP_CM[closure],gap=circumference-lengthCm;
 return {circumference,desiredGap,gap,coverage:Math.max(0,Math.min(1,lengthCm/circumference)),difference:lengthCm-(circumference-desiredGap)};
}
// Arc length lookup: equal lengths of thread correspond to equal arc intervals.
export function wristEllipse(circumference:number,ratio=.72){
 const N=720,arc=[0];let sum=0;
 for(let i=1;i<=N;i++){const a=(i-.5)*Math.PI*2/N;sum+=Math.hypot(Math.cos(a),ratio*Math.sin(a))*Math.PI*2/N;arc.push(sum);}
 const a=circumference/sum,b=a*ratio;
 function point(turn:number){
  const u=((turn%1+1)%1)*sum;let lo=0,hi=N;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(arc[mid]<=u)lo=mid;else hi=mid;}
  const t=(lo+(u-arc[lo])/(arc[hi]-arc[lo]))*Math.PI*2/N;
  return {x:a*Math.sin(t),z:b*Math.cos(t)};
 }
 return {a,b,point};
}
