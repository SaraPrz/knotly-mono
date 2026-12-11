export function stringsForWidth(cm:number,knotW:number){
 if(!Number.isFinite(cm)||!Number.isFinite(knotW)||knotW<=0)throw new RangeError('Width');
 return Math.max(4,Math.min(40,Math.round(cm/knotW)));
}
