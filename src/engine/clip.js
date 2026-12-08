// Safe wrappers round polygon-clipping. Coordinates are snapped to a grid first; near-coincident
// edges (rooms placed back to back) otherwise trip the library. If it still fails, a coarser grid
// is tried, and finally the shapes are returned unmerged so a drawing is always produced.

import polygonClipping from 'polygon-clipping';

const snap=(pts,g)=>{const r=pts.map(p=>[Math.round(p.x/g)*g,Math.round(p.y/g)*g]);r.push(r[0]);return r;};
const snapMulti=(multi,g)=>multi.map(poly=>poly.map(ring=>ring.map(([x,y])=>[Math.round(x/g)*g,Math.round(y/g)*g])));

function attempt(fn){
  for(const g of [0.5,1,2,5]){
    try{return fn(g);}catch(e){/* try a coarser grid */}
  }
  return null;
}

// polys: arrays of {x,y} points
export function union(polys){
  if(!polys.length)return [];
  const res=attempt(g=>polygonClipping.union(...polys.map(p=>[snap(p,g)])));
  return res??polys.map(p=>[snap(p,1)]);
}

export function difference(multi,cuts){
  if(!multi.length||!cuts.length)return multi;
  const res=attempt(g=>polygonClipping.difference(snapMulti(multi,g),...cuts.map(c=>[snap(c,g)])));
  return res??multi;
}

export function differenceMulti(a,b){
  if(!a.length||!b.length)return a;
  const res=attempt(g=>polygonClipping.difference(snapMulti(a,g),snapMulti(b,g)));
  return res??a;
}

export function unionMulti(multis){
  const list=multis.filter(m=>m.length);
  if(!list.length)return [];
  const res=attempt(g=>polygonClipping.union(...list.map(m=>snapMulti(m,g))));
  return res??list.flat();
}

export const ringToPts=ring=>ring.slice(0,-1).map(([x,y])=>({x,y}));
