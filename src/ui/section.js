import {h,field,numberInput,select,confirmBox,put,fill} from './dom.js';
import {setHeader,go,save} from '../app.js';
import {buildSection} from '../engine/section.js';
import {buildPlan} from '../engine/plan.js';
import {drawingToSVG} from '../engine/svg.js';
import {floorPoints} from '../engine/model.js';

export function renderSection(main,p,id){
  const s=p.sections.find(x=>x.id===id);
  if(!s){go(`#/p/${p.id}/sections`);return;}
  const back=`#/p/${p.id}/sections`;
  setHeader(s.name,back);
  let phase='existing';
  const preview=h('div',{class:'preview'}),planPreview=h('div',{class:'preview small'});
  const form=h('div',{class:'panel'});
  const pts=p.floors.flatMap(f=>f.rooms.flatMap(r=>floorPoints(r)));
  const range=axis=>pts.length?[Math.floor(Math.min(...pts.map(q=>q[axis]))-500),Math.ceil(Math.max(...pts.map(q=>q[axis]))+500)]:[0,10000];
  const ground=p.floors.find(f=>f.level===0)||p.floors[0];
  put(main,h('div',{class:'editor'},h('div',{class:'canvas-col'},h('div',{class:'preview-wrap'},preview,
    h('div',{class:'canvas-tools'},select(phase,[['existing','Existing'],['proposed','Proposed']],v=>{phase=v;update();},{class:'small','aria-label':'Show'}))),planPreview),form));

  const update=()=>{
    preview.innerHTML=drawingToSVG(buildSection(p,s,phase,100),100,{pad:800});
    if(ground)planPreview.innerHTML=drawingToSVG(buildPlan(p,ground,phase,100),100,{pad:500});
    save();
  };
  function renderForm(){
    const axis=s.axis==='x'?'x':'y';
    const [lo,hi]=range(axis);
    const slider=h('input',{type:'range',min:lo,max:hi,step:50,value:s.at,'aria-label':'Cut position',oninput:e=>{s.at=+e.target.value;atInput.value=s.at;update();}});
    const atInput=numberInput(s.at,v=>{s.at=v??0;slider.value=s.at;update();},{plain:true});
    fill(form,h('div',{class:'form-grid'},
      field('Name',h('input',{value:s.name,onchange:e=>{s.name=e.target.value||'Section';setHeader(s.name,back);update();}})),
      field('Cut direction',select(s.axis,[['x','Front to back (cut line runs up the plan)'],['y','Side to side (cut line runs across the plan)']],v=>{s.axis=v;const [a,b]=range(v==='x'?'x':'y');s.at=Math.round((a+b)/2);update();renderForm();})),
      field('Cut position (mm on plan)',h('div',{class:'stack'},slider,atInput),'Move the line until it passes through the rooms you want to show. The line is drawn on the plans as A, B…'),
      field('Roof',select(s.roof,[['pitched','Pitched'],['flat','Flat'],['none','None']],v=>{s.roof=v;update();renderForm();})),
      s.roof==='pitched'?field('Eaves height (mm)',numberInput(s.eaves,v=>{s.eaves=v??0;update();},{measure:true}),'Above ground floor level'):null,
      s.roof==='pitched'?field('Ridge height (mm)',numberInput(s.ridge,v=>{s.ridge=v??0;update();},{measure:true})):null,
      s.roof!=='none'?field('Overhang (mm)',numberInput(s.overhang,v=>{s.overhang=v??0;update();})):null,
      field('Ground level (mm, relative to ground floor FFL)',numberInput(p.settings.groundLevel,v=>{p.settings.groundLevel=v??-150;update();},{plain:true}),'Usually about -150')),
      h('p',{class:'hint'},'Room heights come from each room\'s ceiling height and floor levels from each floor\'s settings.'),
      h('div',{class:'row end'},h('button',{class:'btn danger',onclick:async()=>{if(await confirmBox('Delete section?',`${s.name} will be removed.`)){p.sections.splice(p.sections.indexOf(s),1);save();go(back);}}},'Delete section')));
  }
  renderForm();update();
}
