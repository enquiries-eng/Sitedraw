import {h,toast,confirmBox,put,fill} from './dom.js';
import * as store from '../store.js';
import {newProject,upgrade,uid} from '../engine/model.js';
import {sampleProject} from '../engine/sample.js';
import {setHeader,go,app} from '../app.js';
import {pickFile} from '../files.js';
import {solved} from '../engine/model.js';

export async function renderProjects(main){
  setHeader('Surveys');
  const list=await store.listProjects();
  const page=h('div',{class:'page'});
  put(page,
    h('section',{class:'hero'},
      h('p',{class:'lede'},'Measure each room on site, check that it closes, and leave with scaled plans, elevations, sections and an area schedule ready for a planning submission.'),
      h('div',{class:'row'},
        h('button',{class:'btn primary',onclick:async()=>{const p=newProject('New survey');await store.putProject(p);app.project=p;go(`#/p/${p.id}/details`);}},'New survey'),
        h('button',{class:'btn',onclick:importProject},'Open a backup'),
        window.Capacitor?.isNativePlatform?.()?null:h('a',{class:'btn ghost',href:'https://github.com/enquiries-eng/sitedraw/releases/latest/download/SiteDraw.apk'},'Get the Android app'),
        h('button',{class:'btn ghost',onclick:async()=>{const p=sampleProject();p.id=uid();await store.putProject(p);app.project=p;go(`#/p/${p.id}/floors`);}},'Try the example')))
  );
  if(!list.length)put(page,h('p',{class:'empty'},'No surveys yet. Start one, or open the example to see how it works.'));
  else put(page,h('ul',{class:'cards'},list.map(p=>{
    const rooms=p.floors.flatMap(f=>f.rooms);
    const todo=rooms.filter(r=>{try{return solved(r).status!=='ok'&&solved(r).status!=='warn';}catch{return true;}}).length;
    return h('li',{class:'card'},
      h('a',{class:'card-main',href:`#/p/${p.id}/floors`},
        h('strong',{},p.name||'Untitled survey'),
        h('span',{},p.address||'No address yet'),
        h('span',{class:'meta'},`${p.floors.length} floor${p.floors.length===1?'':'s'} · ${rooms.length} room${rooms.length===1?'':'s'}${todo?` · ${todo} to finish`:''} · ${new Date(p.updated).toLocaleDateString('en-GB')}`)),
      h('button',{class:'icon-btn',title:'Delete survey','aria-label':'Delete '+p.name,onclick:async()=>{if(await confirmBox('Delete survey?',`"${p.name}" and its photos will be removed from this device.`)){await store.deleteProject(p);renderProjects(main.replaceChildren()||main);}}},'✕'));
  })));
  put(main,page);
}

async function importProject(){
  const file=await pickFile('.sitedraw,.json,application/json');
  if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    const p=upgrade(data.project||data);
    for(const [id,dataUrl] of Object.entries(data.photos||{})){
      const blob=await (await fetch(dataUrl)).blob();await store.putPhoto(id,blob);
    }
    const existing=await store.getProject(p.id);
    if(existing&&!confirm('This survey is already on this device. Replace it with the backup?'))p.id=uid();
    await store.putProject(p);app.project=p;
    toast('Survey opened','ok');go(`#/p/${p.id}/floors`);
  }catch(e){toast('That file could not be read: '+e.message,'bad');}
}
