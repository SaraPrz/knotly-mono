// Discrete colour assignment on the physical weaving grid.
// A transition is expensive in a flat region but cheap at a genuine source edge.
// Optimize complete weaving rows, then account for neighbouring rows. This is
// deterministic coordinate descent, not semantic recognition or a trained model.
import {hexToLab,labDist} from './color';
import {compactPalette} from './gridops';
import type {Motif,Orientation} from './types';
import type {ShapeReference} from './binary-shape';

export function optimizeRows(m:Motif,r:ShapeReference,orientation:Orientation,strength:number):Motif {
  const {w,h}=m,s=r.stride,K=m.palette.length,N=w*h;
  if(K<2||K>8||r.w!==w*s||r.h!==h*s)return m;
  const pal=m.palette.map(hexToLab),cells=m.cells.slice();
  const costs=new Float32Array(N*K),right=new Float32Array(N),down=new Float32Array(N);
  const meanDist=(x:number,y:number,dx:number,dy:number)=>{
    let sum=0;
    for(let k=0;k<s;k++){
      const ax=x*s+(dx?s-1:k),ay=y*s+(dy?s-1:k);
      sum+=labDist(r.pixels[ay*r.w+ax],r.pixels[(ay+dy)*r.w+ax+dx]);
    }
    return sum/s;
  };
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    for(let yy=0;yy<s;yy++)for(let xx=0;xx<s;xx++){
      const a=r.pixels[(y*s+yy)*r.w+x*s+xx];
      for(let k=0;k<K;k++)costs[i*K+k]+=labDist(a,pal[k])/(s*s);
    }
    if(x+1<w)right[i]=meanDist(x,y,1,0);
    if(y+1<h)down[i]=meanDist(x,y,0,1);
  }
  // Strong source evidence, including small enclosed marks already selected by
  // the shape engine, must not be traded for easier weaving.
  const locked=new Uint8Array(N);
  for(let i=0;i<N;i++){
    const own=costs[i*K+cells[i]],x=i%w,y=Math.floor(i/w);
    let alternative=Infinity;
    for(let k=0;k<K;k++)if(k!==cells[i])alternative=Math.min(alternative,costs[i*K+k]);
    if(alternative-own>0.14)locked[i]=1;
    if(K===2){
      let support=0,neighbors=0,agree=0;
      for(let yy=0;yy<s;yy++)for(let xx=0;xx<s;xx++){
        const a=r.pixels[(y*s+yy)*r.w+x*s+xx];
        if(labDist(a,pal[cells[i]])<labDist(a,pal[1-cells[i]]))support++;
      }
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
        if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
        neighbors++;if(cells[(y+dy)*w+x+dx]===cells[i])agree++;
      }
      if(neighbors>=3&&!agree&&support>=Math.max(3,Math.ceil(s*s*.18)))locked[i]=1;
    }
  }
  const along=orientation==='vertical'?w:h,rows=orientation==='vertical'?h:w;
  const idx=(row:number,col:number)=>orientation==='vertical'?row*w+col:col*w+row;
  const edge=(a:number,b:number)=>Math.abs(a-b)===1&&Math.floor(a/w)===Math.floor(b/w)?right[Math.min(a,b)]:down[Math.min(a,b)];
  const pair=(a:number,b:number,ca:number,cb:number,within:boolean)=>{
    if(ca===cb)return 0;
    const contrast=edge(a,b);
    // Keep contrast boundaries and penalize needless switches primarily along
    // the weaving direction (not arbitrary horizontal image rows).
    return strength*(within?1:.5)*Math.exp(-contrast*15)*(0.65+0.35*Math.min(1,labDist(pal[ca],pal[cb])*3));
  };
  const dp=new Float64Array(along*K),prev=new Int8Array(along*K);
  for(let pass=0;pass<4;pass++)for(let r0=0;r0<rows;r0++){
    const row=pass%2?rows-1-r0:r0;
    for(let col=0;col<along;col++){
      const i=idx(row,col);
      for(let k=0;k<K;k++){
        let unary=costs[i*K+k]+(locked[i]&&k!==m.cells[i]?1000:0);
        for(const dr of [-1,1])if(row+dr>=0&&row+dr<rows){
          const j=idx(row+dr,col);unary+=pair(i,j,k,cells[j],false);
        }
        let best=Infinity,from=0;
        if(!col)best=0;
        else for(let j=0;j<K;j++){
          const v=dp[(col-1)*K+j]+pair(idx(row,col-1),i,j,k,true);
          if(v<best){best=v;from=j;}
        }
        dp[col*K+k]=unary+best;prev[col*K+k]=from;
      }
    }
    let k=0;for(let j=1;j<K;j++)if(dp[(along-1)*K+j]<dp[(along-1)*K+k])k=j;
    for(let col=along-1;col>=0;col--){cells[idx(row,col)]=k;k=prev[col*K+k];}
  }
  return compactPalette({...m,cells,palette:m.palette.slice()});
}
