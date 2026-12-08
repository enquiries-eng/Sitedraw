// Lays drawings out on titled sheets: picks a standard scale, places the views,
// and adds the border, title panel, scale bar and north point.
// Sheet coordinates are millimetres on paper, origin bottom-left, y up.

import {Drawing,placeOnPaper,fmtArea} from './drawing.js';
import {areaSchedule,checkNDSS} from './areas.js';

export const SHEETS={A4:{w:297,h:210,margin:8,panel:58},A3:{w:420,h:297,margin:10,panel:70},A2:{w:594,h:420,margin:12,panel:85},A1:{w:841,h:594,margin:15,panel:100}};
export const SCALES=[20,50,100,200,500];
const GAP=14,LABEL=11;

// views: [{drawing, title, kind}]  -> [{size, items(Drawing), scale, views}]
export function layoutSheets(project,views,{size='A3',scale='auto',title='Drawings',phase='existing'}={}){
  const S=SHEETS[size]||SHEETS.A3;
  const area={x:S.margin+4,y:S.margin+4,w:S.w-2*S.margin-S.panel-8,h:S.h-2*S.margin-8};
  const fixed=scale!=='auto'&&+scale>0;
  let chosen=null,groups=null;
  if(fixed){chosen=+scale;groups=pack(views,chosen,area,true);}
  else{
    for(const s of SCALES.slice(1)){const g=pack(views,s,area,false);if(g&&g.length===1){chosen=s;groups=g;break;}}
    if(!groups)for(const s of SCALES.slice(1)){const g=pack(views,s,area,false);if(g){chosen=s;groups=g;break;}}
    if(!groups){chosen=500;groups=pack(views,500,area,true);}
  }
  return groups.map((placed,i)=>{
    const dwg=new Drawing(title);
    for(const p of placed){
      const b=p.view.drawing.bounds();
      placeOnPaper(p.view.drawing,chosen,{x:b.minX,y:b.minY},{x:p.x,y:p.y+LABEL},dwg);
      dwg.text({x:p.x+p.w/2,y:p.y+4.5},p.view.title.toUpperCase(),{size:3.2,bold:true,layer:'A-SHEET'});
      dwg.line({x:p.x+p.w/2-Math.min(p.w/2,40),y:p.y+2},{x:p.x+p.w/2+Math.min(p.w/2,40),y:p.y+2},{layer:'A-SHEET',lw:0.35});
      dwg.text({x:p.x+p.w/2,y:p.y-0.5},`SCALE 1:${chosen}`,{size:2,layer:'A-SHEET'});
    }
    const hasPlan=placed.some(p=>p.view.kind==='plan');
    frame(dwg,project,S,{title:groups.length>1?`${title} (${i+1} of ${groups.length})`:title,scale:chosen,size,sheetNo:i+1,hasPlan,phase});
    return {size:S,sizeName:size,items:dwg,scale:chosen,views:placed.map(p=>p.view.title),overflow:placed.some(p=>p.overflow)};
  });
}

// Shelf packing: views left to right, wrapping to new rows, then new sheets.
function pack(views,scale,area,force){
  const sheets=[];let sheet=[],x=area.x,rowTop=area.y+area.h,rowH=0;
  for(const view of views){
    const b=view.drawing.bounds();
    const w=b.w/scale+2,h=b.h/scale+LABEL+2;
    const fits=w<=area.w&&h<=area.h;
    if(!fits&&!force)return null;
    if(x+w>area.x+area.w+0.01&&sheet.length){x=area.x;rowTop-=rowH+GAP;rowH=0;}
    if(rowTop-h<area.y-0.01&&sheet.length){sheets.push(sheet);sheet=[];x=area.x;rowTop=area.y+area.h;rowH=0;}
    sheet.push({view,x,y:rowTop-h,w,h,overflow:!fits});
    x+=w+GAP;rowH=Math.max(rowH,h);
  }
  if(sheet.length)sheets.push(sheet);
  // Centre each sheet's content in the drawing area.
  for(const s of sheets){
    const minX=Math.min(...s.map(p=>p.x)),maxX=Math.max(...s.map(p=>p.x+p.w)),minY=Math.min(...s.map(p=>p.y)),maxY=Math.max(...s.map(p=>p.y+p.h));
    const dx=area.x+(area.w-(maxX-minX))/2-minX,dy=area.y+(area.h-(maxY-minY))/2-minY;
    if(!s.some(p=>p.overflow))for(const p of s){p.x+=dx;p.y+=dy;}
  }
  return sheets;
}

function frame(dwg,project,S,{title,scale,size,sheetNo,hasPlan,phase}){
  const m=S.margin,W=S.w,H=S.h,P=S.panel;
  const L={layer:'A-SHEET'};
  dwg.poly([{x:m,y:m},{x:W-m,y:m},{x:W-m,y:H-m},{x:m,y:H-m}],{...L,lw:0.5});
  const px=W-m-P;
  dwg.line({x:px,y:m},{x:px,y:H-m},{...L,lw:0.5});
  const cx=px+P/2,pad=3;
  let y=H-m-8;
  const k=P/70; // text scales a little with the panel
  dwg.text({x:px+pad,y},(project.practice||'Measured survey').toUpperCase(),{size:3.2*k,bold:true,align:'left',...L});
  y-=9*k;
  const field=(label,value,big=false)=>{
    dwg.line({x:px,y:y+5.5*k},{x:W-m,y:y+5.5*k},{...L,lw:0.18});
    dwg.text({x:px+pad,y:y+2.6*k},label.toUpperCase(),{size:1.6*k,align:'left',...L,fill:0.35});
    const lines=wrap(value||'—',big?26:34);
    lines.slice(0,3).forEach((t,i)=>dwg.text({x:px+pad,y:y-1.2*k-i*3.6*k*(big?1.2:1)},t,{size:(big?3:2.4)*k,bold:big,align:'left',...L}));
    y-=(7.5+Math.min(3,lines.length)*3.6*(big?1.2:1))*k;
  };
  field('Project',project.name,true);
  field('Address',project.address);
  field('Client',project.client);
  field('Drawing',title,true);
  field('Status',phase==='proposed'?'Proposed':'Existing / measured survey');
  field('Scale',scale?`1:${scale} @ ${size}`:`Not to scale @ ${size}`);
  field('Survey date',formatDate(project.surveyDate));
  field('Drawn / checked',[project.drawnBy||project.surveyor,project.checkedBy].filter(Boolean).join(' / '));
  const no=(project.jobNo?project.jobNo+'-':'')+(phase==='proposed'?'P':'E')+String(sheetNo).padStart(2,'0');
  field('Drawing no. / revision',`${no}   rev ${project.revision||'-'}`,true);

  // Notes, scale bar and north point at the foot of the panel.
  let fy=m+6;
  for(const t of ['All dimensions in millimetres unless noted.','Do not scale from this drawing.','Measured survey: check critical','dimensions on site.'].reverse()){dwg.text({x:px+pad,y:fy},t,{size:1.7*k,align:'left',...L});fy+=3*k;}
  fy+=4;
  if(scale)scaleBar(dwg,{x:px+pad,y:fy},P-2*pad,scale);
  fy+=12;
  if(hasPlan){
    const r=Math.min(9,P/7);
    northPoint(dwg,{x:cx,y:fy+r+2},r,project.northAngle||0);
  }
}

function scaleBar(dwg,at,maxW,scale){
  // Choose a length in metres that fits the panel at this scale.
  const options=[1,2,5,10,20,50];
  let metres=options[0];
  for(const o of options)if(o*1000/scale<=maxW*0.9)metres=o;
  const steps=5,w=metres*1000/scale,seg=w/steps,h=1.8;
  for(let i=0;i<steps;i++){
    dwg.poly([{x:at.x+i*seg,y:at.y},{x:at.x+(i+1)*seg,y:at.y},{x:at.x+(i+1)*seg,y:at.y+h},{x:at.x+i*seg,y:at.y+h}],{layer:'A-SHEET',lw:0.18,fill:i%2?1:0});
  }
  dwg.text({x:at.x,y:at.y+h+2.2},'0',{size:1.8,layer:'A-SHEET'});
  dwg.text({x:at.x+w,y:at.y+h+2.2},metres+' m',{size:1.8,layer:'A-SHEET'});
  dwg.text({x:at.x+w/2,y:at.y-2.4},`Scale bar 1:${scale}`,{size:1.6,layer:'A-SHEET'});
}

function northPoint(dwg,c,r,angle){
  const R=a=>{const t=(90+angle+a)*Math.PI/180;return {x:c.x+Math.cos(t)*r,y:c.y+Math.sin(t)*r};};
  dwg.circle(c,r,{layer:'A-SHEET',lw:0.25});
  dwg.poly([R(0),R(150),c],{layer:'A-SHEET',fill:0,lw:0.18});
  dwg.poly([R(0),c,R(210)],{layer:'A-SHEET',fill:1,lw:0.18});
  const t=(90+angle)*Math.PI/180;
  dwg.text({x:c.x+Math.cos(t)*(r+3),y:c.y+Math.sin(t)*(r+3)},'N',{size:3,bold:true,layer:'A-SHEET'});
}

function wrap(text,n){
  const words=String(text).split(/\s+/),lines=[];let cur='';
  for(const w of words){if((cur+' '+w).trim().length>n&&cur){lines.push(cur);cur=w;}else cur=(cur+' '+w).trim();}
  if(cur)lines.push(cur);
  return lines.length?lines:[''];
}
function formatDate(d){if(!d)return '';const [y,m,day]=d.split('-');return day&&m?`${day}/${m}/${y}`:d;}

// A sheet holding the area schedule (and NDSS results if dwellings are set up).
export function scheduleSheet(project,{size='A3',phase='existing'}={}){
  const S=SHEETS[size]||SHEETS.A3;
  const dwg=new Drawing('Area schedule');
  const sch=areaSchedule(project,phase);
  const left=S.margin+10,colW=[60,40,28,22];
  let y=S.h-S.margin-14;
  dwg.text({x:left,y},'AREA SCHEDULE',{size:4,bold:true,align:'left',layer:'A-SHEET'});
  y-=9;
  const row=(cells,bold=false,rule=false)=>{
    let x=left;
    cells.forEach((c,i)=>{dwg.text({x:i>=2?x+colW[i]-2:x,y},c,{size:2.4,bold,align:i>=2?'right':'left',layer:'A-SHEET'});x+=colW[i];});
    if(rule)dwg.line({x:left,y:y-2.2},{x:left+colW.reduce((a,b)=>a+b),y:y-2.2},{layer:'A-SHEET',lw:0.18});
    y-=5;
  };
  row(['Room','Use','Area m²','CH m'],true,true);
  for(const f of sch.floors){
    row([f.name.toUpperCase()],true);
    for(const r of f.rooms)row([r.name,r.type,(r.area/1e6).toFixed(2),r.height?(r.height/1000).toFixed(2):''].map(String));
    row(['Net internal (rooms)','',(f.net/1e6).toFixed(2),''],false);
    row(['Gross internal area','',(f.gia/1e6).toFixed(2),''],true,true);
  }
  row(['TOTAL GIA, ALL FLOORS','',(sch.totalGIA/1e6).toFixed(2),''],true,true);
  dwg.text({x:left,y:y-2},'GIA is measured to the internal face of external walls and includes internal walls, as RICS practice.',{size:1.8,align:'left',layer:'A-SHEET'});
  y-=12;
  if(project.dwellings.length){
    dwg.text({x:left,y},'NATIONALLY DESCRIBED SPACE STANDARD CHECK',{size:3.2,bold:true,align:'left',layer:'A-SHEET'});
    y-=7;
    for(const d of project.dwellings){
      const res=checkNDSS(project,d,phase);
      dwg.text({x:left,y},`${d.name}: ${res.key}, ${d.storeys} storey, GIA ${res.gia.toFixed(1)} m²`,{size:2.4,bold:true,align:'left',layer:'A-SHEET'});
      y-=5;
      for(const r of res.results){dwg.text({x:left+2,y},`${r.pass?'PASS':'FAIL'}  ${r.item}: ${r.detail}`,{size:2,align:'left',layer:'A-SHEET'});y-=4;}
      y-=3;
    }
  }
  frame(dwg,project,S,{title:'Area schedule',scale:null,size,sheetNo:99,hasPlan:false,phase});
  return {size:S,sizeName:size,items:dwg,scale:null,views:['Area schedule']};
}
