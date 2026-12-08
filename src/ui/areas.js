import {h,field,numberInput,select,toggle,put,fill} from './dom.js';
import {save} from '../app.js';
import {areaSchedule,checkNDSS,newDwelling,NDSS_NOTES} from '../engine/areas.js';

export function renderAreas(body,p){
  let phase=p.settings.areaPhase||'existing';
  const out=h('div');
  put(body,h('div',{class:'row'},h('span',{},'Show'),select(phase,[['existing','Existing'],['proposed','Proposed']],v=>{phase=p.settings.areaPhase=v;save();draw();})),out);
  function draw(){
    const s=areaSchedule(p,phase);
    fill(out,
      h('h2',{},'Area schedule'),
      h('table',{class:'schedule'},
        h('thead',{},h('tr',{},h('th',{},'Room'),h('th',{},'Use'),h('th',{class:'num'},'Area m²'),h('th',{class:'num'},'Ceiling m'))),
        s.floors.map(f=>h('tbody',{},
          h('tr',{class:'floor-row'},h('th',{colspan:4},f.name)),
          f.rooms.map(r=>h('tr',{class:r.complete?'':'incomplete'},h('td',{},r.name+(r.complete?'':' (not finished)')),h('td',{},r.type),h('td',{class:'num'},(r.area/1e6).toFixed(2)),h('td',{class:'num'},r.height?(r.height/1000).toFixed(2):'–'))),
          h('tr',{class:'sub'},h('td',{colspan:2},'Net internal (rooms)'),h('td',{class:'num'},(f.net/1e6).toFixed(2)),h('td',{})),
          h('tr',{class:'total'},h('td',{colspan:2},'Gross internal area (GIA)'),h('td',{class:'num'},(f.gia/1e6).toFixed(2)),h('td',{})))),
        h('tfoot',{},h('tr',{class:'total'},h('td',{colspan:2},'Total GIA, all floors'),h('td',{class:'num'},(s.totalGIA/1e6).toFixed(2)),h('td',{})))),
      h('p',{class:'hint'},'GIA is measured to the internal face of external walls and includes internal walls. Mark walls as external in each room for this to be right.'),
      ndss());
  }
  function ndss(){
    const rooms=p.floors.flatMap(f=>f.rooms.filter(r=>phase==='proposed'||r.status!=='new').map(r=>({r,f})));
    return h('section',{},
      h('h2',{},'Space standard check (NDSS)'),
      h('p',{class:'hint'},'Checks each dwelling against the Nationally Described Space Standard: overall area, bedroom sizes and widths, built-in storage and ceiling height. Mark bedrooms and storage with the right "Use" in each room.'),
      p.dwellings.map((d,i)=>{
        const res=checkNDSS(p,d,phase);
        return h('fieldset',{class:'card-form'},h('legend',{},d.name),
          h('div',{class:'form-grid'},
            field('Name',h('input',{value:d.name,onchange:e=>{d.name=e.target.value;save();draw();}})),
            field('Bedspaces (people)',numberInput(d.bedspaces,v=>{d.bedspaces=v||1;save();draw();},{plain:true})),
            field('Storeys',select(d.storeys,[[1,'1'],[2,'2'],[3,'3']],v=>{d.storeys=+v;save();draw();})),
            toggle('Studio with a shower room, not a bathroom (1b1p)',d.showerOnly,v=>{d.showerOnly=v;save();draw();})),
          h('details',{},h('summary',{},`Rooms in this dwelling (${d.roomIds.length})`),
            h('div',{class:'check-list'},rooms.map(({r,f})=>toggle(`${f.name}: ${r.name}`,d.roomIds.includes(r.id),v=>{d.roomIds=v?[...d.roomIds,r.id]:d.roomIds.filter(x=>x!==r.id);save();draw();})))),
          h('p',{},h('strong',{},`${res.key.replace('b',' bedroom, ').replace('p',' bedspace')} · GIA ${res.gia.toFixed(1)} m²`)),
          h('ul',{class:'results'},res.results.map(r=>h('li',{class:r.pass?'pass':'fail'},h('strong',{},(r.pass?'Pass':'Fail')+' · '+r.item+': '),r.detail))),
          h('button',{class:'link-btn danger',onclick:()=>{p.dwellings.splice(i,1);save();draw();}},'Remove dwelling'));
      }),
      h('button',{class:'btn',onclick:()=>{const d=newDwelling(`Dwelling ${p.dwellings.length+1}`);p.dwellings.push(d);save();draw();}},'Add a dwelling to check'),
      h('p',{class:'hint'},NDSS_NOTES));
  }
  draw();
}
