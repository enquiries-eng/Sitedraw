// The project data model and the operations on it that don't depend on the screen.
// Units: millimetres. Plan coordinates have y pointing up (north when the north angle is 0).

import {solveRoom} from './solve.js';
import {rot,add,sub,norm,dist,angleOf,outwardNormal,mul,signedArea} from './geom.js';

export const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);

export const ROOM_TYPES=[
  ['living','Living room'],['kitchen','Kitchen'],['kitchen-diner','Kitchen / diner'],['dining','Dining room'],
  ['bedroom-double','Bedroom (double)'],['bedroom-single','Bedroom (single)'],['bathroom','Bathroom'],['shower','Shower room'],
  ['wc','WC'],['hall','Hall / landing'],['stairs','Stairs'],['storage','Store / cupboard'],['utility','Utility'],
  ['office','Office / study'],['garage','Garage'],['other','Other']
];
export const roomTypeLabel=t=>(ROOM_TYPES.find(r=>r[0]===t)||[0,'Room'])[1];

export const DEFAULTS={internalWall:100,externalWall:275,ceiling:2400,slab:250,doorHeight:1980,windowHeight:1200,windowSill:900};

export function newProject(name='New survey'){
  const ground=newFloor('Ground floor',0);
  return {
    id:uid(),version:1,created:Date.now(),updated:Date.now(),
    name,address:'',client:'',jobNo:'',surveyor:'',drawnBy:'',checkedBy:'',surveyDate:new Date().toISOString().slice(0,10),
    practice:'',revision:'-',northAngle:0,notes:'',
    floors:[ground],elevations:[],sections:[],dwellings:[],photos:[],
    settings:{sheet:'A3',scale:'auto',groundLevel:-150}
  };
}

export function newFloor(name,level){
  return {id:uid(),name,level,slab:DEFAULTS.slab,rooms:[]};
}

export function newRoom(sketch,opts={}){
  const n=sketch.length;
  return {
    id:uid(),name:opts.name||'Room',type:opts.type||'other',status:opts.status||'existing',
    x:opts.x||0,y:opts.y||0,rot:opts.rot||0,square:true,
    sketch:sketch.map(p=>({x:p.x,y:p.y})),
    walls:Array.from({length:n},()=>({len:null,thickness:DEFAULTS.internalWall,external:false,status:opts.status==='new'?'new':'existing'})),
    diagonals:[],openings:[],height:DEFAULTS.ceiling,heightNote:'',notes:''
  };
}

// Room shapes to start from; the walls are then measured.
export const TEMPLATES={
  rectangle:(w=4000,h=3000)=>[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}],
  'L-shape':(w=5000,h=4000)=>[{x:0,y:0},{x:w,y:0},{x:w,y:h*0.5},{x:w*0.55,y:h*0.5},{x:w*0.55,y:h},{x:0,y:h}],
  'bay front':(w=4000,h=4000)=>[{x:0,y:0},{x:w*0.2,y:0},{x:w*0.3,y:-600},{x:w*0.7,y:-600},{x:w*0.8,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}],
  'chimney breast':(w=4000,h=3600)=>[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:w*0.65,y:h},{x:w*0.65,y:h-380},{x:w*0.35,y:h-380},{x:w*0.35,y:h},{x:0,y:h}]
};

// Insert a corner part-way along a wall (for a nib, recess or change of direction).
export function splitWall(room,i){
  const n=room.sketch.length,a=room.sketch[i],b=room.sketch[(i+1)%n];
  room.sketch.splice(i+1,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const w=room.walls[i];
  room.walls.splice(i+1,0,{...w,len:null});
  room.walls[i]={...w,len:null};
  room.openings.forEach(o=>{if(o.wall>i)o.wall++;});
  room.diagonals.forEach(d=>{if(d.a>i)d.a++;if(d.b>i)d.b++;});
}

export function removeCorner(room,i){
  const n=room.sketch.length;if(n<=3)return;
  room.sketch.splice(i,1);
  const prev=(i-1+n)%n;
  room.walls.splice(i,1);
  if(room.walls[prev%room.walls.length])room.walls[prev%room.walls.length].len=null;
  room.openings=room.openings.filter(o=>o.wall!==i&&o.wall!==prev).map(o=>({...o,wall:o.wall>i?o.wall-1:o.wall}));
  room.diagonals=room.diagonals.filter(d=>d.a!==i&&d.b!==i).map(d=>({...d,a:d.a>i?d.a-1:d.a,b:d.b>i?d.b-1:d.b}));
}

// Solved corner positions in floor coordinates.
const cache=new WeakMap();
export function solved(room){
  const key=JSON.stringify([room.sketch,room.walls.map(w=>w.len),room.diagonals,room.square]);
  const hit=cache.get(room);
  if(hit&&hit.key===key)return hit.value;
  const value=solveRoom(room);
  cache.set(room,{key,value});
  return value;
}
export function toFloor(room,p){return add(rot(p,room.rot),{x:room.x,y:room.y});}
export function toLocal(room,p){return rot(sub(p,{x:room.x,y:room.y}),-room.rot);}
export function floorPoints(room){return solved(room).pts.map(p=>toFloor(room,p));}

// Which elements belong in a drawing of a given phase.
//  existing: the building as surveyed (including anything that will be demolished).
//  proposed: what is kept, plus new work.
export const inPhase={
  room:(r,phase)=>phase==='existing'?r.status!=='new':true,
  wall:(w,phase)=>phase==='existing'?w.status!=='new':w.status!=='demolish',
  opening:(o,phase)=>phase==='existing'?o.status!=='new':o.status!=='remove'
};

// Move room B so its wall j sits back-to-back with room A's wall i, separated by the wall thickness.
// `along` slides B along the shared wall (mm from A's wall start to B's wall end).
export function attachRoom(roomA,i,roomB,j,gap,along=0){
  const pa=floorPoints(roomA),na=pa.length;
  const a0=pa[i],a1=pa[(i+1)%na],dirA=norm(sub(a1,a0));
  const outA=outwardNormal(pa,i);
  const pbLocal=solved(roomB).pts,nb=pbLocal.length;
  const b0=pbLocal[j],b1=pbLocal[(j+1)%nb];
  // With both rooms drawn the same way round, B's wall runs opposite to A's so that B sits
  // on the outside of A. If one was drawn the other way round, the walls run the same way.
  const same=Math.sign(signedArea(pa))===Math.sign(signedArea(pbLocal));
  const wantAngle=angleOf(same?mul(dirA,-1):dirA);
  roomB.rot=Math.round((((wantAngle-angleOf(sub(b1,b0)))%360+360)%360)*1e6)/1e6%360;
  // The end of B's wall nearest A's wall start lines up with it, moved out by the gap and slid along.
  const target=add(add(a0,mul(outA,gap)),mul(dirA,along));
  const anchor=rot(same?b1:b0,roomB.rot);
  roomB.x=target.x-anchor.x;roomB.y=target.y-anchor.y;
  roomB.walls[j].thickness=gap;roomA.walls[i].thickness=gap;
  roomA.walls[i].external=false;roomB.walls[j].external=false;
}

export function wallLength(room,i){const p=solved(room).pts;return dist(p[i],p[(i+1)%p.length]);}

export function touch(project){project.updated=Date.now();return project;}

// Fill in anything an older saved project is missing.
export function upgrade(p){
  const fresh=newProject();
  for(const k of Object.keys(fresh))if(p[k]===undefined)p[k]=fresh[k];
  p.settings={...fresh.settings,...p.settings};
  for(const f of p.floors){f.slab??=DEFAULTS.slab;for(const r of f.rooms){r.diagonals??=[];r.openings??=[];r.status??='existing';r.square??=true;for(const w of r.walls){w.status??='existing';w.thickness??=DEFAULTS.internalWall;}for(const o of r.openings)o.status??='existing';}}
  for(const e of p.elevations){e.openings??=[];for(const o of e.openings)o.status??='existing';}
  return p;
}
