// SiteDraw: measure on site, leave with planning-ready existing drawings.

import {h,toast,put,fill} from './ui/dom.js';
import * as store from './store.js';
import {upgrade,touch} from './engine/model.js';
import {tofAvailable,measureWithTof} from './tof.js';
import {connectLaser,disconnectLaser,onLaser,laserState,bluetoothAvailable,triggerLaser} from './laser.js';
import {renderProjects} from './ui/projects.js';
import {renderProject} from './ui/project.js';
import {renderRoom} from './ui/room.js';
import {renderFloor} from './ui/floor.js';
import {renderElevation} from './ui/elevation.js';
import {renderSection} from './ui/section.js';

export const app={project:null,laserTarget:null,cleanup:null};

let saveTimer=null;
export function save(){
  if(!app.project)return;
  touch(app.project);
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>store.putProject(app.project).catch(e=>toast('Could not save: '+e.message,'bad')),300);
}
export function saveNow(){clearTimeout(saveTimer);return app.project?store.putProject(app.project):null;}

export function go(hash){if(location.hash===hash)route();else location.hash=hash;}

// ---- Header with the laser button ----
const root=document.getElementById('app');
const header=h('header',{class:'top'});
const main=h('main',{id:'main',tabindex:'-1'});
put(root,header,main);

export function setHeader(title,back,extra){
  fill(header,
    back?h('a',{class:'back',href:back,'aria-label':'Back'},h('span',{'aria-hidden':'true'},'‹')):h('a',{class:'wordmark',href:'#/'},'SiteDraw'),
    h('h1',{class:'title'},title||''),
    extra||null,
    tofButton(),
    laserButton()
  );
}

// Phone depth sensor (ToF): shown only in the Android app on phones that offer it.
let hasTof=false,lastMeasure=null;
document.addEventListener('focusin',e=>{if(e.target.classList?.contains('measure'))lastMeasure=e.target;});
tofAvailable().then(v=>{hasTof=v;const old=header.querySelector('.tof');const b=tofButton();if(b&&!old)header.querySelector('.laser:not(.tof)')?.before(b);});
function tofButton(){
  if(!hasTof)return null;
  return h('button',{class:'laser tof',title:'Measure with the phone\'s depth sensor',onclick:async()=>{
    const target=lastMeasure&&lastMeasure.isConnected?lastMeasure:null;
    try{
      const mm=await measureWithTof();
      if(!mm)return;
      if(target)target.focus();
      deliverReading(mm);
    }catch(e){toast(e.message||String(e),'bad');}
  }},'Phone ToF');
}

function laserButton(){
  const s=laserState();
  if(!bluetoothAvailable())return h('span',{class:'laser off',title:'Bluetooth lasers need Chrome or the Android app. Keyboard-mode lasers still work.'},'Laser: keyboard');
  const label=s.connected?(s.brand+(s.last?' · '+s.last+' mm':'')):'Connect laser';
  return h('button',{class:'laser'+(s.connected?' on':''),onclick:async()=>{
    if(laserState().connected){if(await triggerLaser())return;if(confirm('Disconnect '+laserState().name+'?'))disconnectLaser();}
    else connectLaser();
  }},h('span',{class:'dot','aria-hidden':'true'}),label);
}

onLaser((type,s)=>{
  const btn=header.querySelector('.laser:not(.tof)');
  if(btn)btn.replaceWith(laserButton());
  if(type==='connected')toast(`${s.brand} connected. Readings go into the selected box.`,'ok');
  if(type==='error'&&s.error)toast(s.error,'bad');
  if(type==='disconnected')toast('Laser disconnected');
  if(type==='reading')deliverReading(s.last);
});

// A reading goes to the screen's own target if it has one, otherwise into the focused measurement box.
function deliverReading(mm){
  if(app.laserTarget&&app.laserTarget(mm))return;
  const el=document.activeElement;
  if(el&&el.classList?.contains('measure')){
    el.value=String(mm);el.dispatchEvent(new Event('change'));
    const all=[...document.querySelectorAll('input.measure')];
    const next=all.slice(all.indexOf(el)+1).find(i=>!i.value);
    if(next)next.focus();
    toast(mm+' mm','ok');
  }else toast(`Reading ${mm} mm: select a box first`);
}

// ---- Routing ----
async function loadProject(id){
  if(app.project?.id===id)return app.project;
  const p=await store.getProject(id);
  app.project=p?upgrade(p):null;
  return app.project;
}

async function route(){
  app.cleanup?.();app.cleanup=null;app.laserTarget=null;
  const parts=location.hash.replace(/^#\/?/,'').split('/').filter(Boolean);
  main.replaceChildren();
  try{
    if(parts[0]!=='p'){app.project=null;await renderProjects(main);return;}
    const p=await loadProject(parts[1]);
    if(!p){go('#/');return;}
    const [, ,kind,a,b]=parts;
    if(kind==='room')renderRoom(main,p,a,b,parts[5]);
    else if(kind==='floor')renderFloor(main,p,a);
    else if(kind==='elev')renderElevation(main,p,a);
    else if(kind==='sect')renderSection(main,p,a);
    else renderProject(main,p,kind||'floors');
  }catch(e){
    console.error(e);
    fill(main,h('div',{class:'page'},h('h2',{},'Something went wrong'),h('p',{},e.message||String(e)),h('a',{class:'btn',href:'#/'},'Back to projects')));
  }
  main.scrollTop=0;
}
window.addEventListener('hashchange',route);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveNow();});
store.persist();
route();

if('serviceWorker' in navigator&&location.protocol==='https:'&&!window.Capacitor?.isNativePlatform?.())navigator.serviceWorker.register('./sw.js').catch(()=>{});
