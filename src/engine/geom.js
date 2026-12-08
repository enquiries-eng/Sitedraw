// Small 2D geometry helpers. All lengths are millimetres, y points up.

export const add=(a,b)=>({x:a.x+b.x,y:a.y+b.y});
export const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
export const mul=(a,k)=>({x:a.x*k,y:a.y*k});
export const dot=(a,b)=>a.x*b.x+a.y*b.y;
export const cross=(a,b)=>a.x*b.y-a.y*b.x;
export const len=a=>Math.hypot(a.x,a.y);
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const norm=a=>{const l=len(a)||1;return {x:a.x/l,y:a.y/l};};
export const perp=a=>({x:-a.y,y:a.x});
export const lerp=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
export const rot=(p,deg)=>{const r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return {x:p.x*c-p.y*s,y:p.x*s+p.y*c};};
export const DEG=180/Math.PI;

export function signedArea(pts){
  let a=0;
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length];a+=p.x*q.y-q.x*p.y;}
  return a/2;
}
export const area=pts=>Math.abs(signedArea(pts));
export const perimeter=pts=>pts.reduce((s,p,i)=>s+dist(p,pts[(i+1)%pts.length]),0);

export function centroid(pts){
  const a=signedArea(pts);
  if(Math.abs(a)<1e-9)return pts.reduce((s,p)=>add(s,mul(p,1/pts.length)),{x:0,y:0});
  let cx=0,cy=0;
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length],f=p.x*q.y-q.x*p.y;cx+=(p.x+q.x)*f;cy+=(p.y+q.y)*f;}
  return {x:cx/(6*a),y:cy/(6*a)};
}

export function bbox(pts){
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const p of pts){if(p.x<minX)minX=p.x;if(p.y<minY)minY=p.y;if(p.x>maxX)maxX=p.x;if(p.y>maxY)maxY=p.y;}
  return {minX,minY,maxX,maxY,w:maxX-minX,h:maxY-minY};
}

// Point inside polygon (even-odd).
export function inside(p,pts){
  let c=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i],b=pts[j];
    if(((a.y>p.y)!==(b.y>p.y))&&(p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x))c=!c;
  }
  return c;
}

// Intersection of infinite lines p+t*r and q+u*s. Returns null if parallel.
export function lineIntersect(p,r,q,s){
  const d=cross(r,s);
  if(Math.abs(d)<1e-9)return null;
  const t=cross(sub(q,p),s)/d;
  return add(p,mul(r,t));
}

// Unit normal pointing out of a polygon for edge i (works for either winding).
export function outwardNormal(pts,i){
  const a=pts[i],b=pts[(i+1)%pts.length];
  const n=norm(perp(sub(b,a)));
  return signedArea(pts)>0?mul(n,-1):n;
}

// Corner points of a polygon pushed outwards by a different distance on each edge (mitred).
export function offsetPolygon(pts,dists){
  const n=pts.length,out=[];
  for(let i=0;i<n;i++){
    const prev=(i-1+n)%n;
    const nA=outwardNormal(pts,prev),nB=outwardNormal(pts,i);
    const pA=add(pts[prev],mul(nA,dists[prev])),rA=sub(pts[i],pts[prev]);
    const pB=add(pts[i],mul(nB,dists[i])),rB=sub(pts[(i+1)%n],pts[i]);
    let q=lineIntersect(pA,rA,pB,rB);
    const limit=Math.max(dists[prev],dists[i])*4+1;
    if(!q||dist(q,pts[i])>limit)q=add(pts[i],mul(nB,dists[i]));
    out.push(q);
  }
  return out;
}

// Where an infinite line (point + direction) crosses each polygon edge.
// Returns [{s, edge}] sorted by s, the distance along the direction.
export function lineCrossings(origin,dir,pts){
  const hits=[];
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length],e=sub(b,a);
    const d=cross(dir,e);
    if(Math.abs(d)<1e-9)continue;
    const w=sub(a,origin);
    const s=cross(w,e)/d,u=cross(w,dir)/d;
    if(u>=-1e-9&&u<1-1e-9)hits.push({s,edge:i});
  }
  return hits.sort((x,y)=>x.s-y.s);
}

// Least width of a polygon: smallest extent across any edge direction of its convex hull.
export function minWidth(pts){
  const hull=convexHull(pts);
  let best=Infinity;
  for(let i=0;i<hull.length;i++){
    const a=hull[i],b=hull[(i+1)%hull.length],n=norm(perp(sub(b,a)));
    let lo=Infinity,hi=-Infinity;
    for(const p of hull){const v=dot(sub(p,a),n);if(v<lo)lo=v;if(v>hi)hi=v;}
    if(hi-lo<best)best=hi-lo;
  }
  return best;
}

export function convexHull(points){
  const p=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
  if(p.length<3)return p;
  const lower=[],upper=[];
  for(const q of p){while(lower.length>=2&&cross(sub(lower.at(-1),lower.at(-2)),sub(q,lower.at(-2)))<=0)lower.pop();lower.push(q);}
  for(const q of p.reverse()){while(upper.length>=2&&cross(sub(upper.at(-1),upper.at(-2)),sub(q,upper.at(-2)))<=0)upper.pop();upper.push(q);}
  return lower.slice(0,-1).concat(upper.slice(0,-1));
}

// Angle of a vector in degrees, 0..360.
export const angleOf=v=>((Math.atan2(v.y,v.x)*DEG)%360+360)%360;
// Smallest signed difference between two angles in degrees.
export const angleDiff=(a,b)=>((a-b+540)%360)-180;
