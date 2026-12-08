import {h,field,numberInput,select,confirmBox,put,fill} from './dom.js';
import {setHeader,go,save} from '../app.js';
import {ELEVATION_PRESETS,newElevationOpening,buildElevation} from '../engine/elevation.js';
import {drawingToSVG} from '../engine/svg.js';

export function renderElevation(main,p,id){
  const e=p.elevations.find(x=>x.id===id);
  if(!e){go(`#/p/${p.id}/elevations`);return;}
  const back=`#/p/${p.id}/elevations`;
  setHeader(e.name,back);
  let phase='existing';
  const preview=h('div',{class:'preview'});
  const form=h('div',{class:'panel'});
  put(main,h('div',{class:'editor'},h('div',{class:'canvas-col'},h('div',{class:'preview-wrap'},preview,
    h('div',{class:'canvas-tools'},select(phase,[['existing','Existing'],['proposed','Proposed']],v=>{phase=v;update();},{class:'small','aria-label':'Show'})))),form));

  const update=()=>{preview.innerHTML=drawingToSVG(buildElevation(p,e,phase,100),100,{pad:800});save();};
  const set=(k,full)=>v=>{e[k]=v??0;update();if(full)renderForm();};

  function renderForm(){
    const shape=e.preset==='custom'
      ?h('fieldset',{class:'card-form'},h('legend',{},'Outline points'),
        h('p',{class:'hint'},'Measured points round the facade, in order, from bottom-left. Across is from the left corner; up is height above ground floor level (FFL). Ground is at '+(p.settings.groundLevel??-150)+'.'),
        h('table',{class:'grid-table'},h('thead',{},h('tr',{},h('th',{},'#'),h('th',{},'Across mm'),h('th',{},'Up mm'),h('th',{}))),
          h('tbody',{},e.outline.map((pt,i)=>h('tr',{},h('td',{},i+1),
            h('td',{},numberInput(pt.x,v=>{pt.x=v??0;update();},{measure:true,plain:true})),
            h('td',{},numberInput(pt.y,v=>{pt.y=v??0;update();},{measure:true,plain:true})),
            h('td',{},h('button',{class:'icon-btn small','aria-label':'Remove point',onclick:()=>{e.outline.splice(i,1);update();renderForm();}},'✕')))))),
        h('button',{class:'btn small',onclick:()=>{const last=e.outline.at(-1)||{x:0,y:0};e.outline.push({x:last.x,y:last.y+1000});update();renderForm();}},'Add a point'))
      :h('div',{class:'form-grid'},
        field('Width (mm)',numberInput(e.width,set('width'),{measure:true}),'Overall, corner to corner'),
        field(e.preset==='flat'?'Height to roof edge (mm)':'Eaves height (mm)',numberInput(e.eaves,set('eaves'),{measure:true}),'Above ground floor level'),
        field(e.preset==='flat'?'Parapet / fascia top (mm)':'Ridge height (mm)',numberInput(e.ridge,set('ridge'),{measure:true})),
        e.preset==='hipped'?field('Hip inset at ridge (mm)',numberInput(e.hipInset,set('hipInset')),'Leave 0 for a 45° hip'):null,
        field('Roof overhang (mm)',numberInput(e.overhang,set('overhang'))));
    fill(form,
      h('div',{class:'form-grid'},
        field('Name',h('input',{value:e.name,onchange:ev=>{e.name=ev.target.value||'Elevation';setHeader(e.name,back);update();}})),
        field('Shape',select(e.preset,ELEVATION_PRESETS,v=>{e.preset=v;if(v==='custom'&&(!e.outline||e.outline.length<3)){const g=p.settings.groundLevel??-150;e.outline=[{x:0,y:g},{x:e.width,y:g},{x:e.width,y:e.eaves},{x:0,y:e.eaves}];}update();renderForm();}))),
      shape,
      h('h2',{},'Doors and windows'),
      h('p',{class:'hint'},'Measure across from the left-hand corner of the facade. Heights are above ground floor level.'),
      h('div',{class:'stack'},e.openings.map((o,i)=>h('fieldset',{class:'card-form'},
        h('legend',{},`${o.type==='door'?'Door':'Window'} ${i+1}`),
        h('div',{class:'form-grid'},
          field('Type',select(o.type,[['window','Window'],['door','Door']],v=>{o.type=v;update();renderForm();})),
          field('From left corner (mm)',numberInput(o.x,v=>{o.x=v??0;update();},{measure:true})),
          field('Width (mm)',numberInput(o.width,v=>{o.width=v??0;update();},{measure:true})),
          field(o.type==='door'?'Threshold height (mm)':'Sill height (mm)',numberInput(o.sill,v=>{o.sill=v??0;update();},{measure:true,plain:true})),
          field('Height (mm)',numberInput(o.height,v=>{o.height=v??0;update();},{measure:true})),
          field('Label',h('input',{value:o.label||'',placeholder:'Optional, e.g. W1',onchange:ev=>{o.label=ev.target.value;update();}})),
          field('Status',select(o.status||'existing',[['existing','Existing'],['remove','To be blocked up'],['new','New']],v=>{o.status=v;update();}))),
        h('button',{class:'link-btn danger',onclick:()=>{e.openings.splice(i,1);update();renderForm();}},'Remove')))),
      h('div',{class:'row'},
        h('button',{class:'btn primary',onclick:()=>{e.openings.push(newElevationOpening('window'));update();renderForm();}},'Add window'),
        h('button',{class:'btn',onclick:()=>{e.openings.push(newElevationOpening('door'));update();renderForm();}},'Add door')),
      h('div',{class:'row end'},h('button',{class:'btn danger',onclick:async()=>{if(await confirmBox('Delete elevation?',`${e.name} will be removed.`)){p.elevations.splice(p.elevations.indexOf(e),1);save();go(back);}}},'Delete elevation')));
  }
  renderForm();update();
}
