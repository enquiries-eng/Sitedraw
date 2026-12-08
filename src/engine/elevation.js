// Elevations: a facade outline (from a preset roof shape or measured points) plus its doors and windows.
// Heights are millimetres above ground floor finished floor level (FFL = 0).

import {Drawing,fmtLevel,fmtMm} from './drawing.js';
import {inPhase} from './model.js';
import {uid,DEFAULTS} from './model.js';

export const ELEVATION_PRESETS=[
  ['gable','Gable end (pitched roof, ridge runs away from you)'],
  ['eaves','Eaves front (pitched roof, ridge runs across)'],
  ['hipped','Hipped roof'],
  ['flat','Flat roof'],
  ['custom','Measured outline (points)']
];

export function newElevation(name='Front elevation'){
  return {id:uid(),name,preset:'eaves',width:7000,eaves:5200,ridge:8200,hipInset:0,overhang:250,
    outline:[{x:0,y:0},{x:7000,y:0},{x:7000,y:5200},{x:0,y:5200}],openings:[],notes:''};
}

export function newElevationOpening(type='window'){
  return {id:uid(),type,x:1000,width:type==='door'?900:1200,
    sill:type==='door'?0:DEFAULTS.windowSill,height:type==='door'?2100:DEFAULTS.windowHeight,status:'existing',label:''};
}

// Wall and roof shapes for an elevation.
export function elevationShapes(e,ground){
  const W=e.width,E=e.eaves,R=Math.max(e.ridge,E),ov=e.overhang||0;
  if(e.preset==='custom'){
    const pts=(e.outline||[]).map(p=>({x:p.x,y:p.y}));
    return {wall:pts,roof:null,ridgeLine:null};
  }
  if(e.preset==='gable'){
    return {wall:[{x:0,y:ground},{x:W,y:ground},{x:W,y:E},{x:W/2,y:R},{x:0,y:E}],
      roof:[{x:-ov,y:E-ov*(R-E)/(W/2)},{x:W/2,y:R+150},{x:W+ov,y:E-ov*(R-E)/(W/2)},{x:W+ov,y:E-ov*(R-E)/(W/2)+150},{x:W/2,y:R+300},{x:-ov,y:E-ov*(R-E)/(W/2)+150}],ridgeLine:null};
  }
  const wall=[{x:0,y:ground},{x:W,y:ground},{x:W,y:E},{x:0,y:E}];
  if(e.preset==='flat'){
    const top=R>E?R:E+300;
    return {wall,roof:[{x:-ov,y:E},{x:W+ov,y:E},{x:W+ov,y:top},{x:-ov,y:top}],ridgeLine:null};
  }
  if(e.preset==='hipped'){
    const h=e.hipInset>0?e.hipInset:Math.min(W/2,R-E);
    return {wall,roof:[{x:-ov,y:E},{x:W+ov,y:E},{x:W-h,y:R},{x:h,y:R}],ridgeLine:[{x:h,y:R},{x:W-h,y:R}]};
  }
  return {wall,roof:[{x:-ov,y:E},{x:W+ov,y:E},{x:W+ov,y:R},{x:-ov,y:R}],ridgeLine:[{x:-ov,y:R},{x:W+ov,y:R}]};
}

export function buildElevation(project,e,phase='existing',scale=100){
  const dwg=new Drawing(e.name,scale);
  const ground=project.settings.groundLevel??-150;
  const {wall,roof,ridgeLine}=elevationShapes(e,ground);
  if(wall.length>2)dwg.poly(wall,{layer:'A-WALL',lw:0.35});
  if(roof){dwg.poly(roof,{layer:'A-ROOF',lw:0.35,fill:0.85});}
  if(ridgeLine)dwg.line(ridgeLine[0],ridgeLine[1],{layer:'A-ROOF',lw:0.25});
  // Roof tile courses, lightly.
  if(roof&&(e.preset==='eaves'||e.preset==='hipped')){
    const E=e.eaves,R=e.ridge;
    for(let y=E+250;y<R-100;y+=250){
      const t=(y-E)/(R-E||1),inset=e.preset==='hipped'?(e.hipInset>0?e.hipInset:Math.min(e.width/2,R-E))*t:0;
      const ov=(e.overhang||0)*(1-t)*(e.preset==='hipped'?1:0)+(e.preset==='hipped'?0:(e.overhang||0));
      dwg.line({x:-ov+inset,y},{x:e.width+ov-inset,y},{layer:'A-ROOF',lw:0.09});
    }
  }

  for(const o of e.openings){
    if(!inPhase.opening(o,phase))continue;
    const x0=o.x,x1=o.x+o.width,y0=o.sill,y1=o.sill+o.height;
    const layer=o.type==='door'?'A-DOOR':'A-GLAZ';
    const lw=o.status==='new'&&phase==='proposed'?0.35:0.25;
    dwg.poly([{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}],{layer,lw,fill:1});
    const f=60;
    if(o.type==='door'){
      dwg.poly([{x:x0+f,y:y0},{x:x1-f,y:y0},{x:x1-f,y:y1-f},{x:x0+f,y:y1-f}],{layer,lw:0.13});
      dwg.circle({x:x1-f-90,y:y0+1000},25,{layer,lw:0.13});
      dwg.line({x:x0-50,y:y0},{x:x1+50,y:y0},{layer,lw:0.25});
    }else{
      dwg.poly([{x:x0+f,y:y0+f},{x:x1-f,y:y0+f},{x:x1-f,y:y1-f},{x:x0+f,y:y1-f}],{layer,lw:0.13});
      if(o.width>=1100)dwg.line({x:(x0+x1)/2,y:y0+f},{x:(x0+x1)/2,y:y1-f},{layer,lw:0.13});
      dwg.poly([{x:x0-50,y:y0-60},{x:x1+50,y:y0-60},{x:x1+50,y:y0},{x:x0-50,y:y0}],{layer,lw:0.18});
    }
    if(o.status==='new'&&phase==='proposed')dwg.text({x:(x0+x1)/2,y:(y0+y1)/2},'NEW',{size:1.8,layer:'A-ANNO'});
    if(o.label)dwg.text({x:(x0+x1)/2,y:y1+2.5*scale},o.label,{size:1.8,layer:'A-ANNO'});
  }

  // Ground line with hatching.
  const xs=wall.map(p=>p.x).concat(roof?roof.map(p=>p.x):[]);
  const minX=Math.min(...xs,0)-1000,maxX=Math.max(...xs,e.width||0)+1000;
  dwg.line({x:minX,y:ground},{x:maxX,y:ground},{layer:'A-GRND',lw:0.5});
  for(let x=minX;x<maxX-150;x+=2*scale)dwg.line({x,y:ground},{x:x+1.5*scale,y:ground-1.5*scale},{layer:'A-GRND',lw:0.13});

  // Levels on the right.
  const tagX=maxX+1.5*scale;
  const levels=[{y:0,label:'FFL '+fmtLevel(0)+' '+(project.floors[0]?.name||'')}];
  for(const f of project.floors.slice(1))levels.push({y:f.level,label:'FFL '+fmtLevel(f.level)+' '+f.name});
  if(e.preset!=='custom'){levels.push({y:e.eaves,label:'Eaves '+fmtLevel(e.eaves)});if(e.ridge>e.eaves)levels.push({y:e.ridge,label:(e.preset==='flat'?'Parapet ':'Ridge ')+fmtLevel(e.ridge)});}
  for(const l of levels){
    dwg.line({x:minX+600,y:l.y},{x:maxX,y:l.y},{layer:'A-LEVL',lw:0.13,dash:[4,1,0.5,1]});
    dwg.poly([{x:maxX,y:l.y},{x:maxX+0.9*scale,y:l.y+1.2*scale},{x:maxX-0.9*scale,y:l.y+1.2*scale}],{layer:'A-LEVL',lw:0.18});
    dwg.text({x:tagX+0.4*scale,y:l.y+0.9*scale},l.label,{size:1.8,align:'left',layer:'A-LEVL'});
  }
  // Overall width below the ground.
  if(e.width>0){
    const y=ground-6*scale;
    dwg.line({x:0,y},{x:e.width,y},{layer:'A-DIMS',lw:0.13});
    for(const x of [0,e.width]){dwg.line({x,y:y-scale},{x,y:y+scale},{layer:'A-DIMS',lw:0.13});dwg.line({x:x-0.8*scale,y:y-0.8*scale},{x:x+0.8*scale,y:y+0.8*scale},{layer:'A-DIMS',lw:0.25});}
    dwg.text({x:e.width/2,y:y+1.4*scale},fmtMm(e.width),{size:1.8,layer:'A-DIMS'});
  }
  return dwg;
}
