// Arrange the rooms of a floor: move, rotate and join them wall to wall.

import {h,field,numberInput,select,toast,modal,letter,put,fill} from './dom.js';
import {setHeader,go,save,app} from '../app.js';
import {floorPoints,solved,attachRoom,wallLength,DEFAULTS} from '../engine/model.js';
import {buildPlan} from '../engine/plan.js';
import {itemsMarkup} from '../engine/svg.js';
import {inside,outwardNormal,add,mul,sub} from '../engine/geom.js';
import {createViewer,dragFrom} from './viewer.js';
import {addRoom} from './project.js';
import {gridMarkup} from './room.js';

export function renderFloor(main,p,floorId){
  const floor=p.floors.find(f=>f.id===floorId);
  if(!floor){go(`#/p/${p.id}/floors`);return;}
  setHeader(floor.name+' plan',`#/p/${p.id}/floors`);
  const ui={sel:floor.rooms[0]?.id||null,phase:'existing'};

  const viewer=createViewer({
    onView:()=>draw(),
    onPointerDown:(e,pt)=>{
      const hit=e.target.closest?.('[data-room]');
      if(!hit)return false;
      const room=floor.rooms.find(r=>r.id===hit.dataset.room);
      ui.sel=room.id;
      const start={x:room.x,y:room.y},from=pt;
      dragFrom(viewer,e,q=>{room.x=Math.round((start.x+q.x-from.x)/5)*5;room.y=Math.round((start.y+q.y-from.y)/5)*5;draw();},()=>{save();draw();renderTools();});
      draw();renderTools();
      return true;
    },
    onBackground:()=>{ui.sel=null;draw();renderTools();}
  });
  const tools=h('div',{class:'panel'});
  put(main,h('div',{class:'editor wide'},h('div',{class:'canvas-col'},h('div',{class:'canvas'},viewer.svg,
    h('div',{class:'canvas-tools'},
      h('button',{class:'icon-btn','aria-label':'Fit to screen',title:'Fit',onclick:()=>fit()},'⤢'),
      h('button',{class:'icon-btn','aria-label':'Zoom in',onclick:()=>viewer.zoomBy(0.7)},'+'),
      h('button',{class:'icon-btn','aria-label':'Zoom out',onclick:()=>viewer.zoomBy(1.4)},'−'),
      select(ui.phase,[['existing','Existing'],['proposed','Proposed']],v=>{ui.phase=v;draw();},{class:'small','aria-label':'Show'})))),tools));

  function fit(){
    const pts=floor.rooms.flatMap(r=>floorPoints(r));
    if(!pts.length){viewer.fit({minX:0,minY:0,maxX:6000,maxY:5000});return;}
    viewer.fit({minX:Math.min(...pts.map(q=>q.x)),maxX:Math.max(...pts.map(q=>q.x)),minY:Math.min(...pts.map(q=>q.y)),maxY:Math.max(...pts.map(q=>q.y))},0.15);
  }

  function draw(){
    const k=viewer.px();
    const scale=Math.max(20,Math.min(200,k*3.2));
    const dwg=buildPlan(p,floor,ui.phase,scale,{sectionMarks:true});
    const parts=[gridMarkup(viewer,k),itemsMarkup(dwg.items,{scaleText:scale,lineScale:scale})];
    for(const r of floor.rooms){
      const pts=floorPoints(r);if(pts.length<3)continue;
      const sel=r.id===ui.sel;
      parts.push(`<polygon data-room="${r.id}" class="room-hit${sel?' sel':''}" points="${pts.map(q=>`${q.x},${-q.y}`).join(' ')}"/>`);
      if(sel)pts.forEach((a,i)=>{const b=pts[(i+1)%pts.length],m=mul(add(a,b),0.5),n=outwardNormal(pts,i),lp=add(m,mul(n,-28*k));
        parts.push(`<g class="wall-label sel"><circle cx="${lp.x}" cy="${-lp.y}" r="${10*k}"/><text x="${lp.x}" y="${-lp.y}" font-size="${11*k}" dy="${4*k}">${letter(i)}</text></g>`);});
    }
    viewer.set(parts.join(''));
  }

  function renderTools(){
    const room=floor.rooms.find(r=>r.id===ui.sel);
    fill(tools,
      h('h2',{},'Floor'),
      h('div',{class:'form-grid'},
        field('Name',h('input',{value:floor.name,onchange:e=>{floor.name=e.target.value||'Floor';setHeader(floor.name+' plan',`#/p/${p.id}/floors`);save();}})),
        field('Floor level (mm above ground floor)',numberInput(floor.level,v=>{floor.level=v??0;save();},{plain:true}),'Ground floor FFL is 0. A typical first floor is 2600-3000.'),
        field('Floor zone / slab (mm)',numberInput(floor.slab,v=>{floor.slab=v??250;save();},{plain:true}))),
      h('div',{class:'row'},h('button',{class:'btn primary',onclick:()=>addRoom(p,floor)},'Add room')),
      h('h2',{},room?room.name:'Rooms'),
      room?h('div',{class:'stack'},
        h('p',{class:'hint'},'Drag a room to move it. For an accurate plan, join it to a room it shares a wall with.'),
        h('div',{class:'row'},
          h('button',{class:'btn',onclick:()=>{room.rot=((room.rot||0)+90)%360;save();draw();}},'Rotate 90° ↺'),
          h('button',{class:'btn',onclick:()=>{room.rot=((room.rot||0)+270)%360;save();draw();}},'Rotate 90° ↻')),
        field('Rotation (degrees)',numberInput(room.rot||0,v=>{room.rot=((v||0)%360+360)%360;save();draw();},{plain:true})),
        h('div',{class:'row'},
          h('button',{class:'btn primary',disabled:floor.rooms.length<2,onclick:()=>joinDialog(room)},'Join to another room…'),
          h('a',{class:'btn',href:`#/p/${p.id}/room/${floor.id}/${room.id}`},'Edit walls'))
      ):h('p',{class:'hint'},'Tap a room to select it.'),
      h('ul',{class:'room-list compact'},floor.rooms.map(r=>h('li',{class:r.id===ui.sel?'sel':''},h('button',{class:'link-btn',onclick:()=>{ui.sel=r.id;draw();renderTools();}},h('span',{class:'badge '+solved(r).status}),r.name)))));
  }

  async function joinDialog(room){
    const others=floor.rooms.filter(r=>r!==room);
    let other=others[0],myWall=0,theirWall=0,gap=DEFAULTS.internalWall,line='start',slide=0;
    const wallOpts=r=>r.walls.map((w,i)=>[i,`Wall ${letter(i)} (${Math.round(wallLength(r,i))} mm)`]);
    const theirSel=h('div');
    const renderTheir=()=>fill(theirSel,field(`${other.name}: which wall?`,select(theirWall,wallOpts(other),v=>theirWall=+v)));
    renderTheir();
    const body=h('div',{class:'form-grid'},
      h('p',{class:'hint'},`Pick the wall of ${room.name} and the wall of the other room that face each other. Wall letters are shown on the plan when a room is selected, and in each room's Walls tab.`),
      field(`${room.name}: which wall?`,select(myWall,wallOpts(room),v=>myWall=+v)),
      field('Other room',select(other.id,others.map(r=>[r.id,r.name]),v=>{other=others.find(r=>r.id===v);theirWall=0;renderTheir();})),
      theirSel,
      field('Wall thickness between them (mm)',numberInput(gap,v=>gap=v??0,{plain:true,measure:true}),'Measure through a door opening.'),
      field('Line up',select(line,[['start','Corners at one end'],['end','Corners at the other end'],['centre','Centres']],v=>line=v)),
      field('Then slide along by (mm)',numberInput(slide,v=>slide=v??0,{plain:true}),'Use a measurement from a shared corner or door, if the walls are different lengths.'));
    const ok=await modal(`Join ${room.name}`,body,[{label:'Cancel',value:false},{label:'Join',value:true,kind:'primary'}]);
    if(!ok)return;
    const La=wallLength(other,theirWall),Lb=wallLength(room,myWall);
    const along=(line==='start'?0:line==='end'?La-Lb:(La-Lb)/2)+slide;
    attachRoom(other,theirWall,room,myWall,gap,along);
    save();draw();renderTools();toast(`${room.name} joined to ${other.name}`,'ok');
  }

  renderTools();
  requestAnimationFrame(()=>{fit();draw();});
}
