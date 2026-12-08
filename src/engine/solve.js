// Turns a hand sketch plus site measurements into the true shape of a room.
//
// 1. Each wall keeps the direction it has in the sketch (snapped to 90 degrees when the
//    room is "square-ish") and takes its measured length.
// 2. Walking round the walls in order (a traverse) should arrive back at the start.
//    The gap left over is the closure error: the sign of a wrong or missing dimension.
// 3. A least-squares adjustment then shares out the error. Measured diagonals are given
//    priority over the sketched angles, so out-of-square rooms come out right.

import {sub,add,mul,dist,angleOf,angleDiff,perimeter} from './geom.js';

export const SNAP_DEGREES=12;
const SIGMA_LEN=3;          // mm: how much a measured length is trusted
const SIGMA_GUESS=250;      // mm: an unmeasured wall only loosely keeps its sketched length
const SIGMA_ANGLE_FREE=4;   // degrees: sketched angles when diagonals are measured
const SIGMA_ANGLE_SKETCH=0.4;// degrees: sketched angles when they are all we have

export function wallDirections(room){
  const pts=room.sketch,n=pts.length,dirs=[];
  for(let i=0;i<n;i++)dirs.push(angleOf(sub(pts[(i+1)%n],pts[i])));
  if(room.square===false)return dirs;
  return dirs.map(a=>{
    const snapped=Math.round(a/90)*90%360;
    return Math.abs(angleDiff(a,snapped))<=SNAP_DEGREES?snapped:a;
  });
}

export function solveRoom(room){
  const n=room.sketch.length;
  if(n<3)return {pts:room.sketch.map(p=>({...p})),closure:0,closureVec:{x:0,y:0},missing:[],residuals:[],status:'incomplete',perimeter:0};
  const dirs=wallDirections(room);
  const lengths=room.walls.map((w,i)=>w.len>0?w.len:dist(room.sketch[i],room.sketch[(i+1)%n]));
  const missing=room.walls.map((w,i)=>w.len>0?-1:i).filter(i=>i>=0);

  // Traverse.
  const trav=[{x:0,y:0}];
  for(let i=0;i<n;i++){const r=dirs[i]*Math.PI/180;trav.push(add(trav[i],{x:Math.cos(r)*lengths[i],y:Math.sin(r)*lengths[i]}));}
  const closureVec=sub(trav[n],trav[0]);
  const closure=Math.hypot(closureVec.x,closureVec.y);

  // Starting guess: share the misclosure along the walls in proportion to length (Bowditch).
  const total=lengths.reduce((a,b)=>a+b,0)||1;
  let run=0;const start=[{x:0,y:0}];
  for(let i=0;i<n-1;i++){run+=lengths[i];start.push(sub(trav[i+1],mul(closureVec,run/total)));}

  const diagonals=(room.diagonals||[]).filter(d=>d.len>0&&d.a!==d.b&&d.a<n&&d.b<n);
  const sigmaAngle=diagonals.length?SIGMA_ANGLE_FREE:SIGMA_ANGLE_SKETCH;

  // Unknowns: x,y of corners 1..n-1. Corner 0 is fixed at the origin.
  const x0=[];for(let i=1;i<n;i++)x0.push(start[i].x,start[i].y);
  const point=(x,i)=>i===0?{x:0,y:0}:{x:x[2*(i-1)],y:x[2*(i-1)+1]};
  const residuals=x=>{
    const r=[];
    for(let i=0;i<n;i++){
      const a=point(x,i),b=point(x,(i+1)%n),L=dist(a,b);
      r.push((L-lengths[i])/(room.walls[i].len>0?SIGMA_LEN:SIGMA_GUESS));
      const ang=angleOf(sub(b,a));
      // Wall 0 sets the orientation, so its direction is held firmly.
      r.push(angleDiff(ang,dirs[i])/(i===0?0.01:sigmaAngle));
    }
    for(const d of diagonals)r.push((dist(point(x,d.a),point(x,d.b))-d.len)/SIGMA_LEN);
    return r;
  };
  const x=levenbergMarquardt(residuals,x0);
  const pts=[];for(let i=0;i<n;i++)pts.push(point(x,i));

  const fit=[];
  for(let i=0;i<n;i++)if(room.walls[i].len>0)fit.push({kind:'wall',index:i,error:dist(pts[i],pts[(i+1)%n])-room.walls[i].len});
  for(const d of diagonals)fit.push({kind:'diagonal',a:d.a,b:d.b,error:dist(pts[d.a],pts[d.b])-d.len});
  const worstFit=fit.reduce((m,f)=>Math.max(m,Math.abs(f.error)),0);

  // A room checks out when every wall is measured and the shape closes within tolerance.
  const per=perimeter(pts);
  const tolerance=Math.max(10,per*0.0015);
  const check=diagonals.length?worstFit:closure;
  let status='ok';
  if(missing.length)status='incomplete';
  else if(check>tolerance*3)status='bad';
  else if(check>tolerance)status='warn';
  return {pts,closure,closureVec,missing,residuals:fit,worstFit,status,tolerance,perimeter:per};
}

// Damped least squares with a numeric Jacobian. Sizes here are tiny (a room has < 40 corners).
export function levenbergMarquardt(f,x0,iterations=60){
  let x=x0.slice(),r=f(x),cost=sumSq(r),lambda=1e-3;
  const m=x.length;
  for(let it=0;it<iterations&&m;it++){
    const J=[];
    for(let j=0;j<m;j++){
      const h=1e-3,xp=x.slice();xp[j]+=h;
      const rp=f(xp);J.push(rp.map((v,k)=>(v-r[k])/h));
    }
    const A=Array.from({length:m},()=>new Float64Array(m)),g=new Float64Array(m);
    for(let a=0;a<m;a++){
      for(let b=a;b<m;b++){let s=0;const Ja=J[a],Jb=J[b];for(let k=0;k<r.length;k++)s+=Ja[k]*Jb[k];A[a][b]=A[b][a]=s;}
      let s=0;for(let k=0;k<r.length;k++)s+=J[a][k]*r[k];g[a]=-s;
    }
    let improved=false;
    for(let tries=0;tries<10;tries++){
      const M=A.map((row,i)=>{const c=Float64Array.from(row);c[i]+=lambda*(row[i]||1);return c;});
      const step=solveLinear(M,Float64Array.from(g));
      if(!step){lambda*=10;continue;}
      const xn=x.map((v,i)=>v+step[i]),rn=f(xn),cn=sumSq(rn);
      if(cn<cost){x=xn;r=rn;const gain=cost-cn;cost=cn;lambda=Math.max(lambda/10,1e-9);improved=true;if(gain<1e-10)it=iterations;break;}
      lambda*=10;
    }
    if(!improved)break;
  }
  return x;
}

const sumSq=r=>r.reduce((s,v)=>s+v*v,0);

function solveLinear(A,b){
  const n=b.length;
  for(let c=0;c<n;c++){
    let p=c;for(let i=c+1;i<n;i++)if(Math.abs(A[i][c])>Math.abs(A[p][c]))p=i;
    if(Math.abs(A[p][c])<1e-12)return null;
    [A[c],A[p]]=[A[p],A[c]];[b[c],b[p]]=[b[p],b[c]];
    for(let i=c+1;i<n;i++){const f=A[i][c]/A[c][c];if(!f)continue;for(let j=c;j<n;j++)A[i][j]-=f*A[c][j];b[i]-=f*b[c];}
  }
  const x=new Float64Array(n);
  for(let i=n-1;i>=0;i--){let s=b[i];for(let j=i+1;j<n;j++)s-=A[i][j]*x[j];x[i]=s/A[i][i];}
  return x;
}
