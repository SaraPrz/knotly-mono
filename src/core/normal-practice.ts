// Normal bracelets move physical strand identities, unlike fixed-base Alpha.
export type KnotType='F'|'B'|'FB'|'BF';
export type Strand={id:string;color:string};
export type NormalStep={segment:number;index:number;type:KnotType;working:Strand;target:Strand;leftPosition:number;rightPosition:number;before:Strand[];after:Strand[];hitches:('f'|'b')[]};
export function normalPractice(kind:'candy-stripe'|'chevron',colors:string[],cycles=1){
 if(colors.length<2||colors.length>6||!Number.isInteger(cycles)||cycles<1||cycles>100)throw new RangeError('Practice options');
 if(colors.some(c=>!/^#[0-9a-f]{6}$/i.test(c)))throw new RangeError('Color');
 const palette=kind==='chevron'?[...colors,...colors.slice().reverse()]:colors;
 const strands:Strand[]=palette.map((color,i)=>({id:String.fromCharCode(65+i),color})),order=strands.slice();const steps:NormalStep[]=[];
 const add=(left:number,type:KnotType,segment:number)=>{const before=order.slice(),l=order[left],r=order[left+1],forward=type==='F'||type==='FB';if(!l||!r)throw new Error('Non-adjacent strands');if(type==='F'||type==='B'){order[left]=r;order[left+1]=l;}
 const hitches:('f'|'b')[]=type==='F'?['f','f']:type==='B'?['b','b']:type==='FB'?['f','b']:['b','f'];
 steps.push({segment,index:steps.length+1,type,working:forward?l:r,target:forward?r:l,leftPosition:left+1,rightPosition:left+2,before,after:order.slice(),hitches});};
 for(let segment=1;segment<=cycles*colors.length;segment++){
  if(kind==='candy-stripe'){for(let i=0;i<order.length-1;i++)add(i,'F',segment);}
  else{const mid=order.length/2;for(let i=0;i<mid-1;i++)add(i,'F',segment);for(let i=order.length-2;i>=mid;i--)add(i,'B',segment);add(mid-1,'F',segment);}
 }return {kind,strands,steps,final:order};
}
