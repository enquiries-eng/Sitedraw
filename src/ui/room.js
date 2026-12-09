// The room editor: sketch the shape, measure each wall, add openings, diagonals, heights and photos.

import {h,field,numberInput,select,toggle,toast,confirmBox,letter,mm,put,fill} from './dom.js';
import {setHeader,go,save,app} from '../app.js';
import {solved,splitWall,removeCorner,ROOM_TYPES,uid,DEFAULTS,TEMPLATES,newRoom} from '../engine/model.js';
import {offsetPolygon,dist,sub,add,mul,norm,outwardNormal,area,centroid,perimeter} from '../engine/geom.js';
import {createViewer,dragFrom} from './viewer.js';
import {roomStatusLine} from './project.js';
import {takePhoto,shrinkImage} from '../files.js';
import * as store from '../store.js';
import {arAvailable,measureWithAR} from '../ar.js';
import {tofAvailable,measureWithTof} from '../tof.js';

const OPENING_TYPES=[['door','Door'],['double-door','Double door'],['window','Window'],['opening','Opening (no door)']];
const STATUS=[['existing','Existing'],['demolish','To be removed'],['new','New']];
const OPENING_STATUS=[['existing','Existing'],['remove','To be blocked up'],['new','New']];

export function renderRoom(main,p,floorId,roomId,mode){
  const floor=p.floors.find(f=>f.id===floorId);
  const room=floor?.rooms.find(r=>r.id===roomId);
  if(!room){go(`#/p/${p.id}/floors`);return;}
  const back=`#/p/${p.id}/floors`;
  setHeader(room.name,back);

  const ui={selWall:room.sketch.length?0:null,tab:'walls',drawing:mode==='draw'||room.sketch.length<3,corners:false,placingPhoto:null,thumbs:{}};
  let canAR=false,canTof=false;
  arAvailable().then(v=>{canAR=v;if(v&&ui.tab==='walls')renderPanel();});
  tofAvailable().then(v=>{canTof=v;if(v&&ui.tab==='walls')renderPanel();});

  const viewer=createViewer({
    onView:()=>draw(),
    onPointerDown:(e,pt)=>{
      const t=e.target.closest?.('[data-handle]');
      if(!t)return false;
      const kind=t.dataset.handle,i=+t.dataset.i;
      if(kind==='corner'){
        // Dragging a corner changes the sketch; measured lengths still win, so mainly angles change.
        const s=solved(room);room.sketch=s.pts.map(q=>({...q}));
        dragFrom(viewer,e,q=>{room.sketch[i]={x:Math.round(q.x),y:Math.round(q.y)};draw();},moved=>{if(moved){save();refresh();}});
        return true;
      }
      if(kind==='split'){splitWall(room,i);ui.selWall=i;save();refresh(true);return true;}
      if(kind==='pin'){
        const ph=p.photos.find(x=>x.id===t.dataset.id);
        dragFrom(viewer,e,q=>{ph.x=q.x;ph.y=q.y;draw();},moved=>{if(moved)save();else{ui.tab='photos';renderPanel();}});
        return true;
      }
      return false;
    },
    onBackground:(pt)=>{
      if(ui.drawing){room.sketch.push({x:Math.round(pt.x/10)*10,y:Math.round(pt.y/10)*10});draw();renderDrawBar();return;}
      if(ui.placingPhoto){const ph=p.photos.find(x=>x.id===ui.placingPhoto);if(ph){ph.x=pt.x;ph.y=pt.y;save();}ui.placingPhoto=null;toast('Photo pinned');draw();return;}
      // Select the nearest wall.
      const pts=solved(room).pts;let best=null,bd=Infinity;
      pts.forEach((a,i)=>{const b=pts[(i+1)%pts.length];const d=segDist(pt,a,b);if(d<bd){bd=d;best=i;}});
      if(best!=null&&bd<viewer.px()*40){ui.selWall=best;refresh();focusWall(best);}
    }
  });

  const status=h('div',{class:'room-status',role:'status'});
  const drawBar=h('div',{class:'draw-bar'});
  const toolbar=h('div',{class:'canvas-tools'},
    h('button',{class:'icon-btn',title:'Fit to screen','aria-label':'Fit to screen',onclick:()=>fit()},'⤢'),
    h('button',{class:'icon-btn',title:'Zoom in','aria-label':'Zoom in',onclick:()=>viewer.zoomBy(0.7)},'+'),
    h('button',{class:'icon-btn',title:'Zoom out','aria-label':'Zoom out',onclick:()=>viewer.zoomBy(1.4)},'−'),
    h('button',{class:'btn small',id:'corner-toggle',onclick:()=>{ui.corners=!ui.corners;draw();toolbar.querySelector('#corner-toggle').classList.toggle('on',ui.corners);}},'Edit corners'));
  const canvasWrap=h('div',{class:'canvas'},viewer.svg,toolbar,drawBar);
  const panel=h('div',{class:'panel'});
  put(main,h('div',{class:'editor'},h('div',{class:'canvas-col'},canvasWrap,status),panel));

  let fitted=null;
  function fit(){
    const pts=solved(room).pts;
    fitted=pts.length>2?Math.max(...pts.map(q=>Math.abs(q.x)),...pts.map(q=>Math.abs(q.y))):null;
    if(pts.length<2){viewer.fit({minX:-500,minY:-500,maxX:5000,maxY:4000});return;}
    const xs=pts.map(q=>q.x),ys=pts.map(q=>q.y);
    viewer.fit({minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)},0.2);
  }

  // ---- Canvas drawing ----
  function draw(){
    const k=viewer.px();
    const S=q=>`${q.x.toFixed(1)},${(-q.y).toFixed(1)}`;
    const parts=[];
    // Grid (1 m).
    parts.push(gridMarkup(viewer,k));
    if(ui.drawing){
      const pts=room.sketch;
      if(pts.length)parts.push(`<polyline points="${pts.map(S).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="${2*k}"/>`);
      pts.forEach((q,i)=>parts.push(`<circle cx="${q.x}" cy="${-q.y}" r="${7*k}" fill="var(--accent)"/><text x="${q.x+10*k}" y="${-q.y-10*k}" font-size="${12*k}">${i+1}</text>`));
      viewer.set(parts.join(''));return;
    }
    const s=solved(room),pts=s.pts,n=pts.length;
    if(n<3){viewer.set(parts.join(''));return;}
    const outer=offsetPolygon(pts,room.walls.map(w=>w.thickness||0));
    for(let i=0;i<n;i++){
      const j=(i+1)%n,w=room.walls[i];
      const cls=w.status==='new'?'wall new':w.status==='demolish'?'wall demo':'wall';
      parts.push(`<polygon class="${cls}${i===ui.selWall?' sel':''}" points="${[pts[i],pts[j],outer[j],outer[i]].map(S).join(' ')}"/>`);
    }
    parts.push(`<polygon class="room-fill ${s.status}" points="${pts.map(S).join(' ')}"/>`);
    // Openings.
    for(const o of room.openings){
      const a=pts[o.wall],b=pts[(o.wall+1)%n];if(!a||!b)continue;
      const d=norm(sub(b,a)),nn=outwardNormal(pts,o.wall),t=room.walls[o.wall]?.thickness||0;
      const s0=add(a,mul(d,o.offset)),s1=add(a,mul(d,o.offset+o.width));
      parts.push(`<polygon class="opening ${o.type}" points="${[s0,s1,add(s1,mul(nn,t)),add(s0,mul(nn,t))].map(S).join(' ')}"/>`);
    }
    // Diagonals.
    for(const dg of room.diagonals){const a=pts[dg.a],b=pts[dg.b];if(a&&b)parts.push(`<line class="diag" x1="${a.x}" y1="${-a.y}" x2="${b.x}" y2="${-b.y}" stroke-width="${1.5*k}" stroke-dasharray="${8*k} ${5*k}"/>`);}
    // Wall labels and lengths.
    for(let i=0;i<n;i++){
      const a=pts[i],b=pts[(i+1)%n],m=mul(add(a,b),0.5),nn=outwardNormal(pts,i);
      const lp=add(m,mul(nn,(room.walls[i].thickness||0)+22*k));
      const w=room.walls[i];
      const txt=w.len>0?mm(w.len):'?';
      parts.push(`<g class="wall-label${i===ui.selWall?' sel':''}${w.len>0?'':' missing'}"><circle cx="${lp.x}" cy="${-lp.y}" r="${11*k}"/><text x="${lp.x}" y="${-lp.y}" font-size="${12*k}" dy="${4*k}">${letter(i)}</text></g>`);
      const ip=add(m,mul(nn,-16*k));
      parts.push(`<text class="len${w.len>0?'':' missing'}" x="${ip.x}" y="${-ip.y}" font-size="${11*k}" dy="${4*k}">${txt}</text>`);
    }
    // Corner numbers (for diagonals), handles, and the split handle on the selected wall.
    pts.forEach((q,i)=>{
      if(ui.corners)parts.push(`<circle data-handle="corner" data-i="${i}" class="handle" cx="${q.x}" cy="${-q.y}" r="${12*k}"/>`);
      parts.push(`<text class="corner-no" x="${q.x}" y="${-q.y}" font-size="${10*k}" dy="${3.5*k}">${i+1}</text>`);
    });
    if(ui.corners&&ui.selWall!=null&&pts[ui.selWall]){
      const a=pts[ui.selWall],b=pts[(ui.selWall+1)%n],m=mul(add(a,b),0.5);
      parts.push(`<g data-handle="split" data-i="${ui.selWall}" class="split"><circle cx="${m.x}" cy="${-m.y}" r="${12*k}"/><text x="${m.x}" y="${-m.y}" font-size="${16*k}" dy="${5.5*k}">+</text></g>`);
    }
    // Closure gap arrow when the room doesn't close.
    if(!room.diagonals.length&&s.closure>s.tolerance&&!s.missing.length){
      parts.push(`<text class="closure-note" x="${pts[0].x}" y="${-pts[0].y+26*k}" font-size="${11*k}">gap ${Math.round(s.closure)} mm</text>`);
    }
    // Photo pins.
    for(const ph of p.photos.filter(x=>x.roomId===room.id)){
      if(ph.x==null)continue;
      parts.push(`<g data-handle="pin" data-id="${ph.id}" class="pin"><circle cx="${ph.x}" cy="${-ph.y}" r="${10*k}"/><text x="${ph.x}" y="${-ph.y}" font-size="${11*k}" dy="${4*k}">📷</text></g>`);
    }
    viewer.set(parts.join(''));
  }

  function renderStatus(){
    const s=solved(room);
    const a=s.pts.length>2?(area(s.pts)/1e6).toFixed(2)+' m²':'';
    status.className='room-status '+s.status;
    fill(status,h('span',{class:'badge '+s.status}),h('strong',{},roomStatusLine(room)),h('span',{class:'meta'},a?` · ${a} · perimeter ${(perimeter(s.pts)/1000).toFixed(2)} m`:''),
      s.status==='bad'||s.status==='warn'?h('span',{class:'hint'},room.diagonals.length?' Re-measure the walls or diagonals with the largest error (shown in the Diagonals tab).':' Re-measure a wall, or add a diagonal (Diagonals tab) if the room is out of square.'):null);
  }

  function renderDrawBar(){
    if(!ui.drawing){drawBar.replaceChildren();drawBar.hidden=true;return;}
    drawBar.hidden=false;
    fill(drawBar,
      h('span',{},room.sketch.length<3?`Tap each corner in order round the room (${room.sketch.length} so far). Grid squares are 1 m.`:`${room.sketch.length} corners. Tap more, or finish.`),
      h('button',{class:'btn small',disabled:!room.sketch.length,onclick:()=>{room.sketch.pop();draw();renderDrawBar();}},'Undo'),
      h('button',{class:'btn small primary',disabled:room.sketch.length<3,onclick:()=>{
        const n=room.sketch.length;
        room.walls=Array.from({length:n},()=>({len:null,thickness:DEFAULTS.internalWall,external:false,status:room.status==='new'?'new':'existing'}));
        room.openings=[];room.diagonals=[];
        ui.drawing=false;ui.selWall=0;save();
        if(location.hash.endsWith('/draw'))history.replaceState(null,'',location.hash.replace(/\/draw$/,''));
        refresh(true);fit();focusWall(0);
      }},'Finish shape'));
  }

  // ---- Panel ----
  function renderPanel(){
    const tabs=[['walls','Walls'],['openings','Doors & windows'],['diagonals','Diagonals'],['room','Room'],['photos','Photos']];
    fill(panel,
      h('nav',{class:'tabs small'},tabs.map(([k,l])=>h('button',{class:ui.tab===k?'on':'','aria-pressed':String(ui.tab===k),onclick:()=>{ui.tab=k;renderPanel();}},l))),
      ui.tab==='walls'?wallsPanel():ui.tab==='openings'?openingsPanel():ui.tab==='diagonals'?diagonalsPanel():ui.tab==='room'?roomPanel():photosPanel());
  }

  function wallsPanel(){
    if(ui.drawing)return h('p',{class:'hint'},'Finish the shape first.');
    const n=room.walls.length;
    return h('div',{class:'walls'},
      h('p',{class:'hint'},'Measure each wall corner to corner, inside the room. Tap a box, then fire the laser or type it in. Whole numbers are millimetres; 3.45 means metres.'),
      h('table',{class:'grid-table'},
        h('thead',{},h('tr',{},h('th',{},'Wall'),h('th',{},'Length mm'),h('th',{},'Thickness'),h('th',{},'External'),h('th',{},'Status'))),
        h('tbody',{},room.walls.map((w,i)=>h('tr',{class:i===ui.selWall?'sel':'','data-wall':i},
          h('th',{},h('button',{class:'wall-tag',onclick:()=>{ui.selWall=i;refresh();}},letter(i)),h('span',{class:'corners'},`${i+1}→${(i+1)%n+1}`)),
          h('td',{},h('div',{class:'measure-cell'},
            numberInput(w.len,v=>{w.len=v;save();refresh();},{measure:true,label:`Wall ${letter(i)} length`}),
            canTof?h('button',{class:'icon-btn small',title:'Measure with the phone depth sensor (ToF)','aria-label':'Measure wall '+letter(i)+' with the phone depth sensor',onclick:async()=>{try{const v=await measureWithTof();if(v){w.len=v;toast(`Wall ${letter(i)}: ${v} mm`,'ok');save();refresh(true);}}catch(e){toast(e.message,'bad');}}},'ToF'):null,
            canAR?h('button',{class:'icon-btn small',title:'Measure with the camera','aria-label':'Measure wall '+letter(i)+' with the camera',onclick:async()=>{const v=await measureWithAR();if(v){w.len=v;save();refresh(true);}}},'AR'):null)),
          h('td',{},numberInput(w.thickness,v=>{w.thickness=v??0;save();refresh();},{label:`Wall ${letter(i)} thickness`,placeholder:'100'})),
          h('td',{},h('input',{type:'checkbox',checked:w.external,'aria-label':`Wall ${letter(i)} is an external wall`,onchange:e=>{w.external=e.target.checked;if(w.external&&(w.thickness||0)<=DEFAULTS.internalWall)w.thickness=DEFAULTS.externalWall;else if(!w.external&&w.thickness===DEFAULTS.externalWall)w.thickness=DEFAULTS.internalWall;save();refresh(true);}})),
          h('td',{},select(w.status,STATUS,v=>{w.status=v;save();refresh();},{'aria-label':`Wall ${letter(i)} status`})))))),
      h('div',{class:'row'},
        h('button',{class:'btn small',disabled:ui.selWall==null,onclick:()=>{splitWall(room,ui.selWall);save();refresh(true);}},ui.selWall!=null?`Add a corner on wall ${letter(ui.selWall)}`:'Add a corner'),
        h('button',{class:'btn small',disabled:ui.selWall==null||room.sketch.length<=3,onclick:()=>{removeCorner(room,(ui.selWall+1)%room.sketch.length);ui.selWall=Math.min(ui.selWall,room.sketch.length-1);save();refresh(true);}},ui.selWall!=null?`Remove corner ${(ui.selWall+1)%room.sketch.length+1}`:'Remove a corner')),
      h('p',{class:'hint'},'Thickness is the wall beyond this room\'s face (100 internal, 275 cavity external by default). To join rooms, use Arrange plan.'));
  }

  function openingsPanel(){
    const n=room.walls.length;
    const wallOpts=room.walls.map((_,i)=>[i,`Wall ${letter(i)}`]);
    const list=h('div',{class:'stack'});
    room.openings.forEach((o,idx)=>{
      put(list,h('fieldset',{class:'card-form'},
        h('legend',{},`${OPENING_TYPES.find(t=>t[0]===o.type)?.[1]||'Opening'} on wall ${letter(o.wall)}`),
        h('div',{class:'form-grid'},
          field('Type',select(o.type,OPENING_TYPES,v=>{o.type=v;if(v==='window'&&!o.sill)o.sill=DEFAULTS.windowSill;save();refresh(true);})),
          field('Wall',select(o.wall,wallOpts,v=>{o.wall=+v;save();refresh(true);})),
          field(`From corner ${o.wall+1} (mm)`,numberInput(o.offset,v=>{o.offset=v??0;save();refresh();},{measure:true}),'Corner to the near edge of the opening'),
          field('Width (mm)',numberInput(o.width,v=>{o.width=v??0;save();refresh();},{measure:true}),'Structural opening'),
          field('Height (mm)',numberInput(o.height,v=>{o.height=v;save();},{measure:true})),
          o.type==='window'?field('Sill height (mm)',numberInput(o.sill,v=>{o.sill=v;save();},{measure:true})):null,
          o.type==='door'?field('Hinged at',select(o.hinge||'start',[['start',`Corner ${o.wall+1} end`],['end',`Corner ${(o.wall+1)%n+1} end`]],v=>{o.hinge=v;save();refresh();})):null,
          o.type==='door'||o.type==='double-door'?field('Opens',select(o.swing||'in',[['in','Into this room'],['out','Away from this room']],v=>{o.swing=v;save();refresh();})):null,
          field('Status',select(o.status||'existing',OPENING_STATUS,v=>{o.status=v;save();refresh();}))),
        h('button',{class:'link-btn danger',onclick:()=>{room.openings.splice(idx,1);save();refresh(true);}},'Remove')));
    });
    return h('div',{},
      room.openings.length?list:h('p',{class:'empty'},'No doors or windows yet.'),
      h('div',{class:'row'},
        h('button',{class:'btn primary',onclick:()=>addOpening('door')},`Add door${ui.selWall!=null?' on wall '+letter(ui.selWall):''}`),
        h('button',{class:'btn',onclick:()=>addOpening('window')},`Add window${ui.selWall!=null?' on wall '+letter(ui.selWall):''}`),
        h('button',{class:'btn',onclick:()=>addOpening('opening')},'Add opening')));
  }
  function addOpening(type){
    const wall=ui.selWall??0;
    const L=dist(solved(room).pts[wall],solved(room).pts[(wall+1)%room.sketch.length]);
    const width=type==='window'?1200:type==='opening'?900:838;
    room.openings.push({id:uid(),wall,type,offset:Math.max(0,Math.round((L-width)/2)),width,height:type==='window'?DEFAULTS.windowHeight:DEFAULTS.doorHeight,sill:type==='window'?DEFAULTS.windowSill:0,hinge:'start',swing:'in',status:room.status==='new'?'new':'existing'});
    save();refresh(true);
    const inputs=panel.querySelectorAll('fieldset:last-of-type input.measure');inputs[0]?.focus();
  }

  function diagonalsPanel(){
    const n=room.sketch.length,corners=Array.from({length:n},(_,i)=>[i,`Corner ${i+1}`]);
    const s=solved(room);
    return h('div',{},
      h('p',{class:'hint'},'A diagonal from corner to corner fixes the shape of a room that isn\'t square. For an out-of-square room, add two and turn off "Walls are square" in the Room tab.'),
      room.diagonals.length?h('table',{class:'grid-table'},h('thead',{},h('tr',{},h('th',{},'From'),h('th',{},'To'),h('th',{},'Length mm'),h('th',{},'Fit'),h('th',{}))),
        h('tbody',{},room.diagonals.map((d,idx)=>{
          const fit=s.residuals.find(r=>r.kind==='diagonal'&&r.a===d.a&&r.b===d.b);
          return h('tr',{},
            h('td',{},select(d.a,corners,v=>{d.a=+v;save();refresh(true);})),
            h('td',{},select(d.b,corners,v=>{d.b=+v;save();refresh(true);})),
            h('td',{},numberInput(d.len,v=>{d.len=v;save();refresh(true);},{measure:true})),
            h('td',{class:fit&&Math.abs(fit.error)>s.tolerance?'bad-text':''},fit?`${fit.error>0?'+':''}${Math.round(fit.error)} mm`:''),
            h('td',{},h('button',{class:'icon-btn small','aria-label':'Remove diagonal',onclick:()=>{room.diagonals.splice(idx,1);save();refresh(true);}},'✕')));
        }))):h('p',{class:'empty'},'No diagonals.'),
      s.residuals.some(r=>r.kind==='wall'&&Math.abs(r.error)>s.tolerance)?h('div',{class:'callout warn'},h('strong',{},'Walls that don\'t fit: '),s.residuals.filter(r=>r.kind==='wall'&&Math.abs(r.error)>s.tolerance).map(r=>`${letter(r.index)} (${r.error>0?'+':''}${Math.round(r.error)} mm)`).join(', ')):null,
      h('button',{class:'btn',disabled:n<4,onclick:()=>{room.diagonals.push({a:0,b:2,len:null});save();refresh(true);}},'Add a diagonal'));
  }

  function roomPanel(){
    return h('div',{class:'form-grid'},
      field('Name',h('input',{value:room.name,onchange:e=>{room.name=e.target.value||'Room';setHeader(room.name,back);save();}})),
      field('Use',select(room.type,ROOM_TYPES,v=>{room.type=v;save();})),
      field('Ceiling height (mm)',numberInput(room.height,v=>{room.height=v;save();},{measure:true})),
      field('Ceiling note',h('input',{value:room.heightNote||'',placeholder:'e.g. sloping to 1.6 m at eaves',onchange:e=>{room.heightNote=e.target.value;save();}})),
      field('Existing or new',select(room.status,[['existing','Existing room'],['new','New (proposed)']],v=>{room.status=v;if(v==='new')room.walls.forEach(w=>{if(w.status==='existing')w.status='new';});save();refresh(true);})),
      toggle('Walls are square (snap to 90°)',room.square!==false,v=>{room.square=v;save();refresh();}),
      field('Notes',h('textarea',{rows:3,onchange:e=>{room.notes=e.target.value;save();}},room.notes||'')),
      h('div',{class:'row'},
        h('button',{class:'btn',onclick:()=>{ui.drawing=true;room.sketch=[];save();refresh(true);}},'Redraw shape'),
        h('button',{class:'btn',onclick:()=>{
          const copy=JSON.parse(JSON.stringify(room));copy.id=uid();copy.name=room.name+' (copy)';copy.x+=500;copy.y-=500;copy.openings.forEach(o=>o.id=uid());
          floor.rooms.push(copy);save();go(`#/p/${p.id}/room/${floor.id}/${copy.id}`);
        }},'Duplicate room'),
        h('button',{class:'btn danger',onclick:async()=>{if(await confirmBox('Delete room?',`${room.name} and its measurements will be removed.`)){floor.rooms.splice(floor.rooms.indexOf(room),1);p.photos=p.photos.filter(x=>x.roomId!==room.id);save();go(back);}}},'Delete room')));
  }

  function photosPanel(){
    const mine=p.photos.filter(x=>x.roomId===room.id);
    const grid=h('div',{class:'photo-grid'});
    for(const ph of mine){
      const img=h('img',{alt:ph.note||'Site photo'});
      store.getPhoto(ph.id).then(b=>{if(b){const u=URL.createObjectURL(b);img.src=u;}});
      put(grid,h('figure',{},img,
        h('textarea',{rows:2,placeholder:'Note (what this shows)',onchange:e=>{ph.note=e.target.value;save();}},ph.note||''),
        h('div',{class:'row'},
          h('button',{class:'btn small',onclick:()=>{ui.placingPhoto=ph.id;toast('Tap the plan where the photo was taken');}},'Pin on plan'),
          h('button',{class:'btn small danger',onclick:async()=>{p.photos.splice(p.photos.indexOf(ph),1);await store.deletePhoto(ph.id);save();refresh(true);}},'Delete'))));
    }
    return h('div',{},
      h('button',{class:'btn primary',onclick:async()=>{
        const file=await takePhoto();if(!file)return;
        const blob=await shrinkImage(file);
        const id=uid();await store.putPhoto(id,blob);
        const c=solved(room).pts.length>2?centroid(solved(room).pts):{x:0,y:0};
        p.photos.push({id,roomId:room.id,x:c.x,y:c.y,note:'',created:Date.now()});save();refresh(true);
        ui.placingPhoto=id;toast('Photo saved. Tap the plan where it was taken.');
      }},'Take a photo'),
      mine.length?grid:h('p',{class:'empty'},'No photos for this room. Photos stay on this device and go into backups.'));
  }

  function focusWall(i){
    if(ui.tab!=='walls')return;
    const input=panel.querySelector(`tr[data-wall="${i}"] input.measure`);
    if(input&&matchMedia('(pointer: fine)').matches)input.focus();
  }

  // full=true rebuilds the panel (structure changed); otherwise just status, canvas and selection.
  function refresh(full){
    const pts=solved(room).pts;
    if(!ui.drawing&&pts.length>2&&fitted){const size=Math.max(...pts.map(q=>Math.abs(q.x)),...pts.map(q=>Math.abs(q.y)));if(size>fitted*1.6||size<fitted*0.5)fit();}
    draw();renderStatus();
    if(full)renderPanel();
    else panel.querySelectorAll('tr[data-wall]').forEach(tr=>tr.classList.toggle('sel',+tr.dataset.wall===ui.selWall));
    renderDrawBar();
  }

  // Laser readings go to the selected wall when no box has focus, then move on to the next unmeasured wall.
  app.laserTarget=mmValue=>{
    if(document.activeElement?.classList?.contains('measure'))return false;
    if(ui.drawing||ui.selWall==null)return false;
    room.walls[ui.selWall].len=mmValue;
    const next=room.walls.findIndex((w,i)=>i>ui.selWall&&!(w.len>0));
    toast(`Wall ${letter(ui.selWall)}: ${mmValue} mm`,'ok');
    if(next>=0)ui.selWall=next;
    save();refresh(true);return true;
  };

  renderPanel();refresh();
  requestAnimationFrame(()=>{fit();draw();});
  const ro=new ResizeObserver(()=>draw());ro.observe(viewer.svg);
  app.cleanup=()=>ro.disconnect();
}

function segDist(p,a,b){
  const ab=sub(b,a),t=Math.max(0,Math.min(1,((p.x-a.x)*ab.x+(p.y-a.y)*ab.y)/((ab.x**2+ab.y**2)||1)));
  return dist(p,add(a,mul(ab,t)));
}

export function gridMarkup(viewer,k){
  const vb=viewer.svg.viewBox.baseVal;if(!vb||!vb.width)return '';
  const step=vb.width>40000?5000:1000;
  const x0=Math.floor(vb.x/step)*step,y0=Math.floor(vb.y/step)*step;
  let d='';
  for(let x=x0;x<vb.x+vb.width;x+=step)d+=`M${x} ${vb.y}V${vb.y+vb.height}`;
  for(let y=y0;y<vb.y+vb.height;y+=step)d+=`M${vb.x} ${y}H${vb.x+vb.width}`;
  return `<path d="${d}" class="grid" stroke-width="${k}"/>`;
}
