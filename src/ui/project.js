import {h,field,numberInput,select,toast,confirmBox,modal,put,fill} from './dom.js';
import {setHeader,go,save,app} from '../app.js';
import {newFloor,newRoom,TEMPLATES,solved,roomTypeLabel,ROOM_TYPES,uid} from '../engine/model.js';
import {buildPlan} from '../engine/plan.js';
import {drawingToSVG} from '../engine/svg.js';
import {newElevation,ELEVATION_PRESETS,buildElevation} from '../engine/elevation.js';
import {newSection,buildSection} from '../engine/section.js';
import {renderAreas} from './areas.js';
import {renderExport} from './export.js';
import {renderDetails} from './details.js';

const TABS=[['floors','Plans'],['elevations','Elevations'],['sections','Sections'],['areas','Areas & NDSS'],['export','Export'],['details','Details']];

export function renderProject(main,p,tab){
  setHeader(p.name||'Survey','#/');
  const nav=h('nav',{class:'tabs',role:'tablist'},TABS.map(([k,l])=>h('a',{href:`#/p/${p.id}/${k}`,role:'tab','aria-selected':String(k===tab),class:k===tab?'on':''},l)));
  const body=h('div',{class:'page'});
  put(main,nav,body);
  if(tab==='floors')floorsTab(body,p);
  else if(tab==='elevations')elevationsTab(body,p);
  else if(tab==='sections')sectionsTab(body,p);
  else if(tab==='areas')renderAreas(body,p);
  else if(tab==='export')renderExport(body,p);
  else renderDetails(body,p);
}

const STATUS_TEXT={ok:'Closes',warn:'Small closure error',bad:'Does not close',incomplete:'Walls to measure'};

export function roomStatusLine(room){
  const s=solved(room);
  if(s.status==='incomplete')return `${s.missing.length} wall${s.missing.length>1?'s':''} to measure`;
  if(room.diagonals.length)return s.status==='ok'?`Fits all measurements (worst ${Math.round(s.worstFit)} mm)`:`Measurements disagree by up to ${Math.round(s.worstFit)} mm`;
  return s.status==='ok'?`Closes within ${Math.max(1,Math.round(s.closure))} mm`:`Misses closing by ${Math.round(s.closure)} mm`;
}

function floorsTab(body,p){
  // Site check: everything that still needs attention before leaving.
  const issues=[];
  for(const f of p.floors)for(const r of f.rooms){
    const s=solved(r);
    if(s.status!=='ok')issues.push({f,r,s});
    if(!r.height)issues.push({f,r,s:{status:'incomplete'},note:'no ceiling height'});
  }
  put(body,h('section',{class:'sitecheck '+(issues.length?'warn':'ok')},
    h('h2',{},issues.length?`Site check: ${issues.length} thing${issues.length>1?'s':''} to fix before you leave`:'Site check: every room closes'),
    issues.length?h('ul',{},issues.slice(0,12).map(({f,r,s,note})=>h('li',{},h('a',{href:`#/p/${p.id}/room/${f.id}/${r.id}`},`${f.name} · ${r.name}: ${note||roomStatusLine(r)}`)))):h('p',{},'All walls are measured and every room closes within tolerance.')));

  for(const f of p.floors){
    const plan=buildPlan(p,f,'existing',100,{sectionMarks:false});
    const preview=f.rooms.length?h('a',{class:'plan-preview',href:`#/p/${p.id}/floor/${f.id}`,'aria-label':'Open '+f.name+' plan',html:drawingToSVG(plan,100,{pad:600,background:null})}):null;
    put(body,h('section',{class:'floor-block'},
      h('div',{class:'section-head'},
        h('h2',{},f.name),
        h('span',{class:'meta'},`FFL ${(f.level/1000).toFixed(3)} m`),
        h('div',{class:'row'},
          h('a',{class:'btn',href:`#/p/${p.id}/floor/${f.id}`},'Arrange plan'),
          h('button',{class:'btn primary',onclick:()=>addRoom(p,f)},'Add room'))),
      preview,
      f.rooms.length?h('ul',{class:'room-list'},f.rooms.map(r=>{
        const s=solved(r);
        return h('li',{},h('a',{href:`#/p/${p.id}/room/${f.id}/${r.id}`},
          h('span',{class:'badge '+s.status,title:STATUS_TEXT[s.status]}),
          h('strong',{},r.name),h('span',{class:'meta'},roomTypeLabel(r.type)+(r.status==='new'?' · new':'')),
          h('span',{class:'meta right'},roomStatusLine(r))));
      })):h('p',{class:'empty'},'No rooms yet. Add the first room and measure its walls.')));
  }
  put(body,h('div',{class:'row'},
    h('button',{class:'btn',onclick:()=>{
      const top=p.floors.at(-1);const level=top?top.level+2850:0;
      const names=['Ground floor','First floor','Second floor','Third floor','Fourth floor'];
      p.floors.push(newFloor(names[p.floors.length]||`Floor ${p.floors.length}`,level));save();go(location.hash);
    }},'Add a floor above'),
    h('button',{class:'btn ghost',onclick:()=>{const f=newFloor('Basement',(p.floors[0]?.level||0)-2700);p.floors.unshift(f);save();go(location.hash);}},'Add a basement')));
}

export async function addRoom(p,floor){
  let name='Room',type='living',shape='rectangle',status='existing';
  const body=h('div',{},
    field('Room name',h('input',{value:'',placeholder:'e.g. Living room',oninput:e=>name=e.target.value||'Room'})),
    field('Use',select(type,ROOM_TYPES,v=>type=v)),
    field('Start from',select(shape,[['rectangle','Rectangle'],['L-shape','L-shape'],['bay front','Bay window front'],['chimney breast','Chimney breast'],['draw','Draw corners myself']],v=>shape=v),'You can move, add and remove corners afterwards.'),
    field('Existing or new',select(status,[['existing','Existing room'],['new','New (proposed extension)']],v=>status=v)));
  const ok=await modal('Add a room',body,[{label:'Cancel',value:false},{label:'Add room',value:true,kind:'primary'}]);
  if(!ok)return;
  const sketch=shape==='draw'?[]:TEMPLATES[shape]();
  const room=newRoom(sketch,{name,type,status});
  // Place new rooms to the right of what's already drawn.
  if(floor.rooms.length){
    let maxX=-Infinity,minY=Infinity;
    for(const r of floor.rooms){for(const q of solved(r).pts){const x=q.x*Math.cos(r.rot*Math.PI/180)-q.y*Math.sin(r.rot*Math.PI/180)+r.x;if(x>maxX)maxX=x;}minY=Math.min(minY,r.y);}
    room.x=maxX+1500;room.y=minY;
  }
  floor.rooms.push(room);save();
  go(`#/p/${p.id}/room/${floor.id}/${room.id}${shape==='draw'?'/draw':''}`);
}

function elevationsTab(body,p){
  put(body,h('p',{class:'lede'},'Each elevation is a facade: pick a roof shape and enter the measured width, eaves and ridge heights, or enter measured outline points. Then add doors and windows.'));
  if(!p.elevations.length)put(body,h('p',{class:'empty'},'No elevations yet.'));
  for(const e of p.elevations){
    put(body,h('section',{class:'floor-block'},
      h('div',{class:'section-head'},h('h2',{},e.name),h('span',{class:'meta'},(ELEVATION_PRESETS.find(x=>x[0]===e.preset)||[0,''])[1]),
        h('div',{class:'row'},h('a',{class:'btn primary',href:`#/p/${p.id}/elev/${e.id}`},'Edit'))),
      h('a',{class:'plan-preview',href:`#/p/${p.id}/elev/${e.id}`,html:drawingToSVG(buildElevation(p,e,'existing',100),100,{pad:600,background:null})})));
  }
  put(body,h('div',{class:'row'},['Front','Rear','Side (left)','Side (right)'].map(n=>h('button',{class:'btn',onclick:()=>{const e=newElevation(n+' elevation');p.elevations.push(e);save();go(`#/p/${p.id}/elev/${e.id}`);}},'Add '+n.toLowerCase()+' elevation'))));
}

function sectionsTab(body,p){
  put(body,h('p',{class:'lede'},'Sections are cut through your measured floor plans, using each room\'s ceiling height and each floor\'s level. Add the roof heights to complete them.'));
  if(!p.floors.some(f=>f.rooms.length))put(body,h('p',{class:'empty'},'Measure some rooms first; sections are taken from the plans.'));
  if(!p.sections.length)put(body,h('p',{class:'empty'},'No sections yet.'));
  for(const s of p.sections){
    put(body,h('section',{class:'floor-block'},
      h('div',{class:'section-head'},h('h2',{},s.name),h('div',{class:'row'},h('a',{class:'btn primary',href:`#/p/${p.id}/sect/${s.id}`},'Edit'))),
      h('a',{class:'plan-preview',href:`#/p/${p.id}/sect/${s.id}`,html:drawingToSVG(buildSection(p,s,'existing',100),100,{pad:600,background:null})})));
  }
  put(body,h('button',{class:'btn primary',onclick:()=>{
    const letter=String.fromCharCode(65+p.sections.length);
    const s=newSection(`Section ${letter}-${letter}`);
    // Start the cut through the middle of the ground floor.
    const pts=p.floors.flatMap(f=>f.rooms.flatMap(r=>solved(r).pts.map(q=>({x:q.x+r.x,y:q.y+r.y}))));
    if(pts.length){s.axis='x';s.at=Math.round((Math.min(...pts.map(q=>q.x))+Math.max(...pts.map(q=>q.x)))/2);}
    p.sections.push(s);save();go(`#/p/${p.id}/sect/${s.id}`);
  }},'Add a section'));
}
