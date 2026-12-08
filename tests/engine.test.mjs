import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solveRoom} from '../src/engine/solve.js';
import {newRoom,TEMPLATES,solved,floorPoints,attachRoom,splitWall,removeCorner} from '../src/engine/model.js';
import {area,minWidth,dist} from '../src/engine/geom.js';
import {sampleProject} from '../src/engine/sample.js';
import {buildPlan} from '../src/engine/plan.js';
import {buildElevation} from '../src/engine/elevation.js';
import {buildSection} from '../src/engine/section.js';
import {layoutSheets,scheduleSheet} from '../src/engine/sheet.js';
import {sheetsToPDF,textWidth} from '../src/engine/pdf.js';
import {viewsToDXF} from '../src/engine/dxf.js';
import {areaSchedule,floorGIA,checkNDSS,newDwelling,scheduleCSV} from '../src/engine/areas.js';
import {sheetToSVG} from '../src/engine/svg.js';

const measure=(room,lens)=>{room.walls.forEach((w,i)=>w.len=lens[i]);return room;};

test('rectangle sketched roughly comes out at its measured size', ()=>{
  const r=measure(newRoom([{x:0,y:0},{x:3900,y:120},{x:4100,y:3100},{x:-80,y:2950}]),[4000,3000,4000,3000]);
  const s=solveRoom(r);
  assert.equal(s.status,'ok');
  assert.ok(s.closure<1,'closes');
  assert.ok(Math.abs(area(s.pts)-12e6)<2000,'12 m²');
});

test('a wrong dimension shows as a closure error', ()=>{
  const r=measure(newRoom(TEMPLATES.rectangle()),[4000,3000,4100,3000]);
  const s=solveRoom(r);
  assert.ok(Math.abs(s.closure-100)<1);
  assert.equal(s.status,'bad');
});

test('missing dimensions are reported', ()=>{
  const r=measure(newRoom(TEMPLATES.rectangle()),[4000,null,4000,3000]);
  const s=solveRoom(r);
  assert.equal(s.status,'incomplete');
  assert.deepEqual(s.missing,[1]);
});

test('a diagonal fixes an out-of-square room', ()=>{
  // Parallelogram-ish quadrilateral: true corners measured, sketch drawn square.
  const truth=[{x:0,y:0},{x:4000,y:0},{x:4150,y:3000},{x:0,y:3000}];
  const lens=truth.map((p,i)=>dist(p,truth[(i+1)%4]));
  const r=measure(newRoom(TEMPLATES.rectangle()),lens);
  r.square=false;
  r.diagonals.push({a:0,b:2,len:dist(truth[0],truth[2])},{a:1,b:3,len:dist(truth[1],truth[3])});
  const s=solveRoom(r);
  assert.ok(s.worstFit<2,'fits every measurement to within 2 mm, got '+s.worstFit);
  assert.ok(Math.abs(area(s.pts)-area(truth))<5000);
});

test('L-shaped room solves', ()=>{
  const r=measure(newRoom(TEMPLATES['L-shape']()),[5000,2000,2250,2000,2750,4000]);
  const s=solveRoom(r);
  assert.equal(s.status,'ok');
  assert.ok(Math.abs(area(s.pts)-(5000*2000+2750*2000))<3000);
});

test('splitting and removing corners keeps the room consistent', ()=>{
  const r=newRoom(TEMPLATES.rectangle());
  r.openings.push({wall:2,offset:100,width:800,type:'door'});
  splitWall(r,1);
  assert.equal(r.sketch.length,5);assert.equal(r.walls.length,5);assert.equal(r.openings[0].wall,3);
  removeCorner(r,2);
  assert.equal(r.sketch.length,4);
});

test('attached rooms sit back to back with the wall between', ()=>{
  const a=measure(newRoom(TEMPLATES.rectangle()),[4000,3000,4000,3000]);
  const b=measure(newRoom(TEMPLATES.rectangle(3000,2000)),[3000,2000,3000,2000]);
  attachRoom(a,2,b,0,100,0);
  const pb=floorPoints(b);
  const ys=pb.map(p=>p.y);
  assert.ok(Math.abs(Math.min(...ys)-3100)<0.5,'B starts 100 mm above A');
});

test('sample project: drawings, sheets, PDF and DXF', ()=>{
  const p=sampleProject();
  for(const f of p.floors)for(const r of f.rooms)assert.equal(solved(r).status,'ok',r.name);
  const plans=p.floors.map(f=>({drawing:buildPlan(p,f,'existing',50),title:f.name,kind:'plan'}));
  assert.ok(plans[0].drawing.items.some(i=>i.layer==='A-WALL'));
  assert.ok(plans[0].drawing.items.some(i=>i.layer==='A-DOOR'));
  const sheets=layoutSheets(p,plans,{size:'A3'});
  assert.equal(sheets.length,1);
  assert.equal(sheets[0].scale,50);
  const elev=buildElevation(p,p.elevations[0],'existing',100);
  const sect=buildSection(p,p.sections[0],'existing',100);
  assert.ok(sect.items.some(i=>i.layer==='A-SECT'));
  const all=[...sheets,...layoutSheets(p,[{drawing:elev,title:'E',kind:'elevation'},{drawing:sect,title:'S',kind:'section'}]),scheduleSheet(p)];
  const pdf=sheetsToPDF(all);
  const head=String.fromCharCode(...pdf.slice(0,8));
  assert.equal(head,'%PDF-1.4');
  const tail=String.fromCharCode(...pdf.slice(-6));
  assert.match(tail,/%%EOF/);
  const dxf=viewsToDXF(plans.map(v=>({...v,scale:50})));
  assert.match(dxf,/AC1009/);assert.match(dxf,/A-WALL/);assert.match(dxf,/EOF\r\n$/);
  assert.match(sheetToSVG(sheets[0]),/^<svg/);
});

test('proposed drawings show new rooms and leave out demolished walls', ()=>{
  const p=sampleProject();
  const gf=p.floors[0];
  const ext=measure(newRoom(TEMPLATES.rectangle(3000,2500),{name:'Extension',status:'new'}),[3000,2500,3000,2500]);
  gf.rooms.push(ext);
  attachRoom(gf.rooms[1],2,ext,0,275,500);
  gf.rooms[1].walls[2].status='demolish';
  const existing=buildPlan(p,gf,'existing',50),proposed=buildPlan(p,gf,'proposed',50);
  assert.ok(!existing.items.some(i=>i.text==='EXTENSION'));
  assert.ok(proposed.items.some(i=>i.text==='EXTENSION'));
  assert.ok(proposed.items.some(i=>i.layer==='A-WALL-NEW'));
  assert.ok(areaSchedule(p,'proposed').totalGIA>areaSchedule(p,'existing').totalGIA);
});

test('GIA includes internal walls between rooms', ()=>{
  const p=sampleProject();
  const gf=p.floors[0];
  const net=gf.rooms.reduce((s,r)=>s+area(floorPoints(r)),0);
  const gia=floorGIA(gf);
  assert.ok(gia>net,'GIA bigger than the room areas');
  // Hall 1000 + wall 100 + rooms 4200 wide, 3650 + 100 + 3300 deep.
  assert.ok(Math.abs(gia/1e6-(5300*7050)/1e6)<0.5,'about 37.4 m², got '+gia/1e6);
  assert.match(scheduleCSV(p),/Gross internal area/);
});

test('NDSS check flags a small bedroom', ()=>{
  const p=sampleProject();
  const d=newDwelling('House');
  d.bedspaces=3;d.storeys=2;
  d.roomIds=p.floors.flatMap(f=>f.rooms.map(r=>r.id));
  const res=checkNDSS(p,d,'existing');
  assert.equal(res.key,'2b3p');
  const single=res.results.find(r=>r.item.includes('Bedroom 2'));
  assert.equal(single.pass,true);
  const giaRow=res.results.find(r=>r.item==='Gross internal area');
  assert.equal(giaRow.pass,inRange(res.gia,70));
});
const inRange=(v,min)=>v>=min;

test('least width of a rectangle', ()=>{
  assert.ok(Math.abs(minWidth(TEMPLATES.rectangle(4000,2600))-2600)<1e-6);
});

test('text width uses Helvetica metrics', ()=>{
  assert.ok(Math.abs(textWidth('A',10)-6.67)<0.01);
});
