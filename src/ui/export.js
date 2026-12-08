import {h,select,toggle,toast,put,fill} from './dom.js';
import {save} from '../app.js';
import {buildPlan} from '../engine/plan.js';
import {buildElevation} from '../engine/elevation.js';
import {buildSection} from '../engine/section.js';
import {layoutSheets,scheduleSheet} from '../engine/sheet.js';
import {sheetsToPDF} from '../engine/pdf.js';
import {viewsToDXF} from '../engine/dxf.js';
import {sheetToSVG} from '../engine/svg.js';
import {scheduleCSV} from '../engine/areas.js';
import {solved} from '../engine/model.js';
import {saveFile,safeName} from '../files.js';
import * as store from '../store.js';

export function renderExport(body,p){
  const o=p.settings;
  o.include??={};
  const items=[
    ...p.floors.filter(f=>f.rooms.length).map(f=>({key:'plan:'+f.id,label:f.name+' plan',kind:'plan',make:(phase,s)=>buildPlan(p,f,phase,s)})),
    ...p.elevations.map(e=>({key:'elev:'+e.id,label:e.name,kind:'elevation',make:(phase,s)=>buildElevation(p,e,phase,s)})),
    ...p.sections.map(x=>({key:'sect:'+x.id,label:x.name,kind:'section',make:(phase,s)=>buildSection(p,x,phase,s)}))
  ];
  const on=k=>o.include[k]!==false;
  const previews=h('div',{class:'sheets'});
  const unfinished=p.floors.flatMap(f=>f.rooms).filter(r=>!['ok','warn'].includes(solved(r).status));

  put(body,
    unfinished.length?h('div',{class:'callout warn'},`${unfinished.length} room${unfinished.length>1?'s are':' is'} not finished (${unfinished.map(r=>r.name).join(', ')}). They are drawn from the sketch where measurements are missing, marked ≈.`):null,
    h('div',{class:'form-grid export-opts'},
      h('label',{class:'field'},h('span',{class:'field-label'},'Drawings of'),select(o.phase||'existing',[['existing','Existing building (measured survey)'],['proposed','Proposed (existing kept + new work)']],v=>{o.phase=v;save();refresh();})),
      h('label',{class:'field'},h('span',{class:'field-label'},'Sheet size'),select(o.sheet||'A3',[['A4','A4 landscape'],['A3','A3 landscape'],['A2','A2 landscape'],['A1','A1 landscape']],v=>{o.sheet=v;save();refresh();})),
      h('label',{class:'field'},h('span',{class:'field-label'},'Scale'),select(o.scale||'auto',[['auto','Best fit (1:50, 1:100 or 1:200)'],['50','1:50'],['100','1:100'],['200','1:200']],v=>{o.scale=v;save();refresh();}))),
    h('fieldset',{class:'card-form'},h('legend',{},'Include'),
      items.length?items.map(it=>toggle(it.label,on(it.key),v=>{o.include[it.key]=v;save();refresh();})):h('p',{class:'empty'},'Nothing to draw yet.'),
      toggle('Area schedule sheet',o.include.schedule!==false,v=>{o.include.schedule=v;save();refresh();})),
    h('div',{class:'row'},
      h('button',{class:'btn primary',onclick:()=>download('pdf')},'Download PDF sheets'),
      h('button',{class:'btn',onclick:()=>download('dxf')},'Download DXF for CAD'),
      h('button',{class:'btn',onclick:()=>download('csv')},'Area schedule (CSV)'),
      h('button',{class:'btn ghost',onclick:backup},'Back up survey')),
    h('p',{class:'hint'},'PDF: titled sheets at true scale, ready to print or submit. DXF (AutoCAD R12, millimetres) opens in AutoCAD, DraftSight, BricsCAD, LibreCAD, Vectorworks and most other CAD; layers follow A-WALL, A-DOOR, A-GLAZ, A-DIMS and so on. The backup holds everything including photos, to open on another device.'),
    h('h2',{},'Sheet preview'),
    previews);

  function groups(){
    const phase=o.phase||'existing';
    const chosen=items.filter(it=>on(it.key));
    // Plans share sheets; elevations and sections share sheets.
    const sets=[['plan',phase==='proposed'?'Proposed floor plans':'Existing floor plans'],['elevation',phase==='proposed'?'Proposed elevations':'Existing elevations'],['section',phase==='proposed'?'Proposed sections':'Existing sections']];
    const sheets=[];
    for(const [kind,title] of sets){
      const list=chosen.filter(it=>it.kind===kind);
      if(!list.length)continue;
      // Build at 1:100 first to judge the layout, then rebuild at the chosen scale so text is sized right.
      const trial=layoutSheets(p,list.map(it=>({drawing:it.make(phase,100),title:it.label,kind})),{size:o.sheet||'A3',scale:o.scale||'auto',title,phase});
      const scale=trial[0].scale;
      sheets.push(...layoutSheets(p,list.map(it=>({drawing:it.make(phase,scale),title:it.label,kind})),{size:o.sheet||'A3',scale:String(scale),title,phase}));
    }
    if(o.include.schedule!==false&&p.floors.some(f=>f.rooms.length))sheets.push(scheduleSheet(p,{size:o.sheet||'A3',phase}));
    return sheets;
  }
  function refresh(){
    let sheets=[];
    try{sheets=groups();}catch(e){fill(previews,h('p',{class:'callout bad'},'Could not lay out the sheets: '+e.message));return;}
    fill(previews,...sheets.map((s,i)=>h('figure',{class:'sheet'},h('div',{class:'sheet-svg',html:sheetToSVG(s)}),h('figcaption',{},`Sheet ${i+1}: ${s.views.join(', ')}${s.scale?` · 1:${s.scale}`:''}${s.overflow?' · too big for this sheet at this scale':''}`))));
    if(!sheets.length)put(previews,h('p',{class:'empty'},'Nothing selected.'));
  }
  const base=()=>safeName(p.name)+' '+((o.phase||'existing')==='proposed'?'proposed':'existing');
  async function download(kind){
    try{
      const phase=o.phase||'existing';
      if(kind==='pdf'){const sheets=groups();if(!sheets.length)return toast('Nothing to export');await saveFile(base()+'.pdf',sheetsToPDF(sheets,{title:p.name}),'application/pdf');}
      else if(kind==='dxf'){
        const chosen=items.filter(it=>on(it.key));if(!chosen.length)return toast('Nothing to export');
        const scale=+(o.scale==='auto'||!o.scale?50:o.scale);
        await saveFile(base()+'.dxf',viewsToDXF(chosen.map(it=>({drawing:it.make(phase,it.kind==='plan'?scale:Math.max(scale,100)),title:it.label,scale:it.kind==='plan'?scale:Math.max(scale,100)}))),'application/dxf');
      }else if(kind==='csv')await saveFile(safeName(p.name)+' area schedule.csv',scheduleCSV(p,phase),'text/csv');
    }catch(e){console.error(e);toast('Export failed: '+e.message,'bad');}
  }
  async function backup(){
    const photos={};
    for(const ph of p.photos){
      const blob=await store.getPhoto(ph.id);if(!blob)continue;
      photos[ph.id]=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(blob);});
    }
    await saveFile(safeName(p.name)+'.sitedraw',JSON.stringify({app:'SiteDraw',saved:new Date().toISOString(),project:p,photos}),'application/json');
  }
  refresh();
}
