export function stringsForWidth(cm:number,knotW:number){
 if(!Number.isFinite(cm)||!Number.isFinite(knotW)||knotW<=0)throw new RangeError('Width');
 // Small epsilon keeps exact half-knot values (for example 1.8 / 0.24)
 // stable after decimal sample measurements instead of falling just below .5.
 return Math.max(4,Math.min(40,Math.round(cm/knotW + 1e-9)));
}
