// Builds a floor plan drawing from the measured rooms on one floor.

import {union,difference,differenceMulti,ringToPts} from './clip.js';
import {Drawing,fmtMm,fmtArea,fmtM} from './drawing.js';
import {floorPoints,inPhase,solved} from './model.js';
import {sub,add,mul,norm,dist,outwardNormal,offsetPolygon,area,centroid,inside,angleOf,perp,minWidth as minWidthOf} from './geom.js';
import {drawSectionMarks} from './section.js';

const fromRing=ringToPts;

// Wall bands: one four-sided piece of wall per room edge, outside the room's internal face.
export function wallPieces(floor,phase){
  const pieces=[];
  for(const room of floor.rooms){
    if(!inPhase.room(room,phase))continue;
    const pts=floorPoints(room),n=pts.length;
    if(n<3)continue;
    const thick=room.walls.map(w=>Math.max(0,w.thickness||0));
    const outer=offsetPolygon(pts,thick);
    for(let i=0;i<n;i++){
      const w=room.walls[i];
      if(!thick[i])continue;
      const j=(i+1)%n;
      pieces.push({room,wall:i,status:w.status||'existing',pts:[pts[i],pts[j],outer[j],outer[i]],thickness:thick[i]});
    }
  }
  return pieces;
}

// Openings as rectangles cut through the wall, with the data to draw their symbols.
export function openingCuts(floor,phase){
  const cuts=[];
  for(const room of floor.rooms){
    if(!inPhase.room(room,phase))continue;
    const pts=floorPoints(room),n=pts.length;
    for(const o of room.openings){
      if(!inPhase.opening(o,phase))continue;
      const w=room.walls[o.wall];if(!w||!inPhase.wall(w,phase))continue;
      const a=pts[o.wall],b=pts[(o.wall+1)%n],d=norm(sub(b,a)),nrm=outwardNormal(pts,o.wall);
      const t=w.thickness||0;
      const s=add(a,mul(d,o.offset)),e=add(a,mul(d,o.offset+o.width));
      const poly=[add(s,mul(nrm,-2)),add(e,mul(nrm,-2)),add(e,mul(nrm,t+2)),add(s,mul(nrm,t+2))];
      cuts.push({room,opening:o,start:s,end:e,dir:d,normal:nrm,thickness:t,poly});
    }
  }
  return cuts;
}

const minus=difference;

export function buildPlan(project,floor,phase='existing',scale=50,opts={}){
  const dwg=new Drawing(`${floor.name} plan`,scale);
  const pieces=wallPieces(floor,phase);
  const cuts=openingCuts(floor,phase);
  const cutPolys=cuts.map(c=>c.poly);

  const groups={existing:[],new:[],demolish:[]};
  for(const p of pieces){
    if(phase==='existing')groups.existing.push(p.pts);
    else if(p.status==='new')groups.new.push(p.pts);
    else if(p.status==='demolish')groups.demolish.push(p.pts);
    else groups.existing.push(p.pts);
  }
  const existing=minus(union(groups.existing),cutPolys);
  let fresh=minus(union(groups.new),cutPolys);
  fresh=differenceMulti(fresh,existing);
  dwg.region(existing,{layer:'A-WALL',fill:0.22,lw:0.35});
  dwg.region(fresh,{layer:'A-WALL-NEW',fill:0.62,lw:0.35});
  if(phase==='proposed'&&groups.demolish.length){
    let demo=union(groups.demolish);
    const keep=[...existing,...fresh];
    demo=differenceMulti(demo,keep);
    dwg.region(demo,{layer:'A-WALL-DEMO',dash:[1.5,1],lw:0.25});
  }

  for(const c of cuts)drawOpening(dwg,c);

  for(const room of floor.rooms){
    if(!inPhase.room(room,phase))continue;
    const pts=floorPoints(room);
    if(pts.length<3)continue;
    if(opts.dimensions!==false)drawRoomDims(dwg,room,pts,scale,phase);
    const c=labelPoint(pts);
    const lines=[room.name.toUpperCase(),fmtArea(area(pts))];
    if(room.height)lines.push('CH '+fmtM(room.height));
    const gap=3.2*scale;
    // Small rooms (cupboards, WCs) just get their name.
    if(minWidthOf(pts)/scale<16){dwg.text(c,room.name.toUpperCase(),{size:1.8,bold:true});continue;}
    dwg.text({x:c.x,y:c.y+gap},lines[0],{size:2.5,bold:true});
    dwg.text(c,lines[1],{size:2});
    if(lines[2])dwg.text({x:c.x,y:c.y-gap*0.8},lines[2],{size:2});
    if(room.status==='new'&&phase==='proposed')dwg.text({x:c.x,y:c.y-gap*1.6},'(NEW)',{size:1.8});
  }
  if(opts.sectionMarks!==false&&project.sections.length)drawSectionMarks(dwg,project,floorBounds(project,floor,phase),scale);
  return dwg;
}

function labelPoint(pts){
  const c=centroid(pts);
  if(inside(c,pts))return c;
  // L-shaped rooms: try points along the longest edge's inward normal.
  let best=pts[0],bestD=-1;
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length],m=mul(add(a,b),0.5),n=mul(outwardNormal(pts,i),-1);
    for(let s=200;s<4000;s+=200){const q=add(m,mul(n,s));if(!inside(q,pts))break;if(s>bestD){bestD=s;best=add(m,mul(n,s/2));}}
  }
  return best;
}

function drawOpening(dwg,c){
  const {opening:o,start:s,end:e,dir:d,normal:n,thickness:t}=c;
  const w=o.width;
  if(o.type==='window'){
    const mid=t/2;
    for(const k of [mid-20,mid+20])dwg.line(add(s,mul(n,k)),add(e,mul(n,k)),{layer:'A-GLAZ',lw:0.18});
    dwg.line(add(s,mul(n,0)),add(e,mul(n,0)),{layer:'A-GLAZ',lw:0.13});
    dwg.line(add(s,mul(n,t)),add(e,mul(n,t)),{layer:'A-GLAZ',lw:0.13});
    dwg.line(s,add(s,mul(n,t)),{layer:'A-GLAZ',lw:0.18});
    dwg.line(e,add(e,mul(n,t)),{layer:'A-GLAZ',lw:0.18});
  }else if(o.type==='door'||o.type==='double-door'){
    const leaves=o.type==='double-door'?[[s,d,w/2],[e,mul(d,-1),w/2]]:[[o.hinge==='end'?e:s,o.hinge==='end'?mul(d,-1):d,w]];
    for(const [hingeAt,along,leaf] of leaves){
      // Inward doors open into the room; outward doors open from the outer face.
      const face=o.swing==='out'?add(hingeAt,mul(n,t)):hingeAt;
      const into=o.swing==='out'?n:mul(n,-1);
      const tip=add(face,mul(into,leaf));
      dwg.line(face,tip,{layer:'A-DOOR',lw:0.25});
      const a0=angleOf(along),a1=angleOf(into);
      let sweep=((a1-a0)%360+360)%360;
      if(sweep>180)dwg.arc(face,leaf,a1,a0,{layer:'A-DOOR',lw:0.13,dash:[1,0.7]});
      else dwg.arc(face,leaf,a0,a1,{layer:'A-DOOR',lw:0.13,dash:[1,0.7]});
    }
  }else{
    // Plain opening: dashed head line.
    dwg.line(add(s,mul(n,t/2)),add(e,mul(n,t/2)),{layer:'A-ANNO',lw:0.13,dash:[1.5,1]});
  }
}

// Internal dimension along each wall, just inside the room.
function drawRoomDims(dwg,room,pts,scale,phase){
  const n=pts.length;
  for(let i=0;i<n;i++){
    const w=room.walls[i];
    if(!inPhase.wall(w,phase)&&phase!=='existing')continue;
    const a=pts[i],b=pts[(i+1)%n],L=dist(a,b);
    if(L<150)continue;
    const inward=mul(outwardNormal(pts,i),-1),d=norm(sub(b,a));
    const off=4.5*scale;
    const p=add(a,mul(inward,off)),q=add(b,mul(inward,off));
    dwg.line(p,q,{layer:'A-DIMS',lw:0.13});
    const tick=1*scale,diag=norm(add(d,inward));
    for(const x of [p,q]){
      dwg.line(add(x,mul(diag,-tick)),add(x,mul(diag,tick)),{layer:'A-DIMS',lw:0.25});
      dwg.line(add(x,mul(inward,-off+0.6*scale)),add(x,mul(inward,0.9*scale)),{layer:'A-DIMS',lw:0.13});
    }
    let ang=angleOf(d);if(ang>90.5&&ang<=270.5)ang-=180;
    const up=perp({x:Math.cos(ang*Math.PI/180),y:Math.sin(ang*Math.PI/180)});
    const label=(w.len>0?'':'≈')+fmtMm(w.len>0?w.len:L);
    dwg.text(add(mul(add(p,q),0.5),mul(up,0.6*scale)),label,{size:1.8,rot:ang,valign:'bottom',layer:'A-DIMS'});
  }
}

export function floorBounds(project,floor,phase){
  const pts=[];
  for(const room of floor.rooms)if(inPhase.room(room,phase))pts.push(...floorPoints(room));
  return pts;
}

export {solved};
