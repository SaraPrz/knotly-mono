import { makeCanvas } from './canvas';
import { generateCandidates } from './candidates';
import type { ConvertParams } from './imageproc';
import type { Orientation } from './types';
self.addEventListener('message', (e: MessageEvent<{ image: ImageData; params: ConvertParams; orientation: Orientation }>)=>{
  try {
    const {image,params,orientation}=e.data;
    const c=makeCanvas();c.width=image.width;c.height=image.height;c.getContext('2d')!.putImageData(image,0,0);
    self.postMessage({result:generateCandidates(c,params,orientation)});
  } catch(e) { self.postMessage({error:String(e)}); }
});
