import { makeCanvas } from './canvas';
import { generateCandidates } from './candidates';
import type { ConvertParams } from './imageproc';
import type { Orientation } from './types';
import type { ProtectedPoint } from './narrow-strategies';
self.addEventListener('message', (e: MessageEvent<{ image: ImageData; params: ConvertParams; orientation: Orientation; protectedPoints?: ProtectedPoint[] }>)=>{
  try {
    const {image,params,orientation,protectedPoints}=e.data;
    const c=makeCanvas();c.width=image.width;c.height=image.height;c.getContext('2d')!.putImageData(image,0,0);
    self.postMessage({result:generateCandidates(c,params,orientation,protectedPoints??[])});
  } catch(e) { self.postMessage({error:String(e)}); }
});
