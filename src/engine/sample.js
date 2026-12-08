// A small terraced house used for the demo project and the tests.

import {newProject,newFloor,newRoom,TEMPLATES,attachRoom,DEFAULTS,uid} from './model.js';
import {newElevation,newElevationOpening} from './elevation.js';
import {newSection} from './section.js';

const measured=(room,lengths)=>{room.walls.forEach((w,i)=>{w.len=lengths[i];});return room;};
const ext=(room,walls)=>{for(const i of walls){room.walls[i].external=true;room.walls[i].thickness=DEFAULTS.externalWall;}return room;};
const opening=(room,wall,type,offset,width,extra={})=>{room.openings.push({id:uid(),wall,type,offset,width,
  height:type==='window'?DEFAULTS.windowHeight:DEFAULTS.doorHeight,sill:type==='window'?DEFAULTS.windowSill:0,hinge:'start',swing:'in',status:'existing',...extra});};

export function sampleProject(){
  const p=newProject('12 Sample Road');
  Object.assign(p,{address:'12 Sample Road, Birmingham B1 1AA',client:'Demo client',jobNo:'SD001',surveyor:'Surveyor',drawnBy:'SD',practice:'SiteDraw demo',northAngle:20});
  const gf=p.floors[0];

  // Front room: sketched a little off, measured on site.
  const front=newRoom([{x:0,y:0},{x:4150,y:30},{x:4180,y:3700},{x:-20,y:3600}],{name:'Living room',type:'living'});
  measured(front,[4200,3650,4200,3650]);
  front.diagonals.push({a:0,b:2,len:Math.round(Math.hypot(4200,3650))});
  ext(front,[0,1,3]);
  opening(front,0,'window',900,1800,{sill:850,height:1300});
  opening(front,3,'door',2300,900,{hinge:'end'});
  front.height=2550;

  const back=newRoom(TEMPLATES.rectangle(4200,3300),{name:'Kitchen / diner',type:'kitchen-diner'});
  measured(back,[4200,3300,4200,3300]);
  ext(back,[1,2]);
  opening(back,2,'door',600,1500,{type:'double-door',swing:'in'});
  opening(back,1,'window',800,1200);
  opening(back,0,'opening',500,900);
  back.height=2500;

  const hall=newRoom(TEMPLATES.rectangle(1000,7050),{name:'Hall',type:'hall'});
  measured(hall,[1000,7050,1000,7050]);
  ext(hall,[0,2,3]);
  opening(hall,0,'door',100,800,{swing:'in'});
  hall.height=2500;

  gf.rooms.push(front,back,hall);
  // Kitchen sits behind the living room; hall alongside both.
  attachRoom(front,2,back,0,100,0);
  attachRoom(front,3,hall,1,100,-3400);

  const ff=newFloor('First floor',2850);
  const bed1=newRoom(TEMPLATES.rectangle(4200,3650),{name:'Bedroom 1',type:'bedroom-double'});
  measured(bed1,[4200,3650,4200,3650]);ext(bed1,[0,1]);bed1.height=2400;
  opening(bed1,0,'window',900,1500);
  const bed2=newRoom(TEMPLATES.rectangle(4200,2300),{name:'Bedroom 2',type:'bedroom-single'});
  measured(bed2,[4200,2300,4200,2300]);ext(bed2,[1,2]);bed2.height=2400;
  opening(bed2,2,'window',1200,1000);
  const bath=newRoom(TEMPLATES.rectangle(2000,900),{name:'Bathroom',type:'bathroom'});
  measured(bath,[2000,900,2000,900]);ext(bath,[1]);bath.height=2400;
  ff.rooms.push(bed1,bed2,bath);
  attachRoom(bed1,2,bed2,0,100,0);
  attachRoom(bed2,2,bath,0,100,2200);
  opening(bed1,2,'door',3200,800,{swing:'in',hinge:'end'});
  p.floors.push(ff);

  const e=newElevation('Front elevation');
  Object.assign(e,{preset:'eaves',width:5575,eaves:5300,ridge:7900});
  e.openings.push({...newElevationOpening('door'),x:300,width:900});
  e.openings.push({...newElevationOpening('window'),x:2400,width:1800,sill:850,height:1300});
  e.openings.push({...newElevationOpening('window'),x:2550,width:1500,sill:3800,height:1200});
  p.elevations.push(e);
  const s=newSection('Section A-A');
  s.axis='x';s.at=2000;s.eaves=5300;s.ridge=7900;
  p.sections.push(s);
  return p;
}
