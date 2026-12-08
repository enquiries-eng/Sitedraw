// Simple building sections cut through the measured floor plans.

import {union,ringToPts} from './clip.js';
import {Drawing,fmtLevel,fmtM} from './drawing.js';
import {floorPoints,inPhase,uid} from './model.js';
import {lineCrossings,outwardNormal,dot} from './geom.js';

export function newSection(name='Section A-A'){
  return {id:uid(),name,axis:'y',at:1500,roof:'pitched',eaves:5200,ridge:8200,overhang:250};
}


// Cut line in plan: axis 'y' = horizontal line (y = at) seen from the south; 'x' = vertical line (x = at) seen from the east.
export function cutLine(section){
  return section.axis==='x'?{origin:{x:section.at,y:0},dir:{x:0,y:1}}:{origin:{x:0,y:section.at},dir:{x:1,y:0}};
}

export function buildSection(project,section,phase='existing',scale=100){
  const dwg=new Drawing(section.name,scale);
  const {origin,dir}=cutLine(section);
  const ground=project.settings.groundLevel??-150;
  const floors=[...project.floors].sort((a,b)=>a.level-b.level);
  const solids=[],spans=[];
  let minS=Infinity,maxS=-Infinity;

  floors.forEach((floor,fi)=>{
    const above=floors[fi+1];
    for(const room of floor.rooms){
      if(!inPhase.room(room,phase))continue;
      const pts=floorPoints(room);
      if(pts.length<3)continue;
      const hits=lineCrossings(origin,dir,pts);
      const h=room.height||2400;
      const top=floor.level+h;
      const wallTop=above?above.level:top+200;
      for(let k=0;k+1<hits.length;k+=2){
        const s0=hits[k].s,s1=hits[k+1].s;
        if(s1-s0<5)continue;
        spans.push({floor,room,s0,s1,level:floor.level,top});
        dwg.poly([{x:s0,y:floor.level},{x:s1,y:floor.level},{x:s1,y:top},{x:s0,y:top}],{layer:'A-ANNO',lw:0.13});
        dwg.text({x:(s0+s1)/2,y:floor.level+h/2+1.5*scale},room.name.toUpperCase(),{size:2,bold:true});
        dwg.text({x:(s0+s1)/2,y:floor.level+h/2-1.5*scale},'CH '+fmtM(h),{size:1.8});
        // Ceiling / floor above as a solid band.
        const slab=above?above.slab||250:200;
        solids.push([{x:s0,y:wallTop-slab},{x:s1,y:wallTop-slab},{x:s1,y:wallTop},{x:s0,y:wallTop}]);
        if(fi===0)solids.push([{x:s0,y:-(floor.slab||150)},{x:s1,y:-(floor.slab||150)},{x:s1,y:0},{x:s0,y:0}]);
        // Walls cut at each end of the span.
        for(const [hit,side] of [[hits[k],-1],[hits[k+1],1]]){
          const w=room.walls[hit.edge];
          if(!w||!inPhase.wall(w,phase)||!(w.thickness>0))continue;
          const nrm=outwardNormal(pts,hit.edge);
          const c=Math.abs(dot(nrm,dir))||1;
          const t=Math.min(w.thickness/c,w.thickness*4);
          const a=hit.s,b=hit.s+side*t;
          const bottom=fi===0?ground-300:floor.level-(floor.slab||250);
          solids.push([{x:Math.min(a,b),y:bottom},{x:Math.max(a,b),y:bottom},{x:Math.max(a,b),y:wallTop},{x:Math.min(a,b),y:wallTop}]);
          minS=Math.min(minS,a,b);maxS=Math.max(maxS,a,b);
        }
      }
    }
  });

  if(!spans.length){
    dwg.text({x:0,y:0},'The cut line does not cross any rooms. Move it in the section settings.',{size:2.5});
    return dwg;
  }
  const merged=union(solids);
  dwg.region(merged,{layer:'A-SECT',fill:0.22,lw:0.35});

  // Roof over the whole width.
  const ov=section.overhang||0;
  const topFloor=floors.at(-1);
  if(section.roof==='pitched'){
    const E=section.eaves,R=Math.max(section.ridge,E),mid=(minS+maxS)/2;
    const slope=(R-E)/((maxS-minS)/2||1);
    const left={x:minS-ov,y:E-ov*slope},right={x:maxS+ov,y:E-ov*slope},apex={x:mid,y:R};
    const t=200;
    dwg.poly([left,apex,right,{x:right.x,y:right.y+t},{x:mid,y:R+t},{x:left.x,y:left.y+t}],{layer:'A-ROOF',fill:0.75,lw:0.25});
    // Ceiling ties at the top floor ceiling height.
    const topSpan=spans.filter(s=>s.floor===topFloor);
    if(topSpan.length)dwg.line({x:minS,y:Math.max(...topSpan.map(s=>s.top))+200},{x:maxS,y:Math.max(...topSpan.map(s=>s.top))+200},{layer:'A-ROOF',lw:0.18});
  }else if(section.roof==='flat'){
    const y=Math.max(...spans.map(s=>s.top))+200;
    dwg.poly([{x:minS-ov,y},{x:maxS+ov,y},{x:maxS+ov,y:y+250},{x:minS-ov,y:y+250}],{layer:'A-ROOF',fill:0.75,lw:0.25});
  }

  // Ground and levels.
  const gx0=minS-1500,gx1=maxS+1500;
  dwg.line({x:gx0,y:ground},{x:minS,y:ground},{layer:'A-GRND',lw:0.5});
  dwg.line({x:maxS,y:ground},{x:gx1,y:ground},{layer:'A-GRND',lw:0.5});
  const levels=floors.map(f=>({y:f.level,label:'FFL '+fmtLevel(f.level)+' '+f.name}));
  if(section.roof==='pitched'){levels.push({y:section.eaves,label:'Eaves '+fmtLevel(section.eaves)},{y:section.ridge,label:'Ridge '+fmtLevel(section.ridge)});}
  for(const l of levels){
    dwg.line({x:gx0,y:l.y},{x:minS-200,y:l.y},{layer:'A-LEVL',lw:0.13,dash:[4,1,0.5,1]});
    dwg.poly([{x:gx0,y:l.y},{x:gx0+0.9*scale,y:l.y+1.2*scale},{x:gx0-0.9*scale,y:l.y+1.2*scale}],{layer:'A-LEVL',lw:0.18});
    dwg.text({x:gx0-1.6*scale,y:l.y+0.9*scale},l.label,{size:1.8,align:'right',layer:'A-LEVL'});
  }
  return dwg;
}

// Section marks drawn on plans.
export function drawSectionMarks(dwg,project,floorPts,scale){
  if(!floorPts.length)return;
  const minX=Math.min(...floorPts.map(p=>p.x))-1500,maxX=Math.max(...floorPts.map(p=>p.x))+1500;
  const minY=Math.min(...floorPts.map(p=>p.y))-1500,maxY=Math.max(...floorPts.map(p=>p.y))+1500;
  project.sections.forEach((s,i)=>{
    const letter=String.fromCharCode(65+i);
    const [a,b]=s.axis==='x'?[{x:s.at,y:minY},{x:s.at,y:maxY}]:[{x:minX,y:s.at},{x:maxX,y:s.at}];
    dwg.line(a,b,{layer:'A-ANNO',lw:0.25,dash:[6,1,1,1]});
    // Arrows show the viewing direction (north for horizontal cuts, west for vertical).
    const look=s.axis==='x'?{x:-1,y:0}:{x:0,y:1};
    for(const p of [a,b]){
      dwg.circle(p,2.2*scale,{layer:'A-ANNO',lw:0.25,fill:1});
      dwg.text(p,letter,{size:2.5,bold:true,layer:'A-ANNO'});
      const tip={x:p.x+look.x*4.5*scale,y:p.y+look.y*4.5*scale};
      const side={x:look.y,y:-look.x};
      dwg.poly([{x:p.x+look.x*2.4*scale+side.x*1.3*scale,y:p.y+look.y*2.4*scale+side.y*1.3*scale},tip,{x:p.x+look.x*2.4*scale-side.x*1.3*scale,y:p.y+look.y*2.4*scale-side.y*1.3*scale}],{layer:'A-ANNO',fill:0,lw:0.18});
    }
  });
}
