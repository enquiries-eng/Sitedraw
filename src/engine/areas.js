// Area schedules (room areas and gross internal area) and the Nationally Described Space Standard check.

import {union} from './clip.js';
import {floorPoints,inPhase,solved} from './model.js';
import {area,offsetPolygon,minWidth} from './geom.js';
import {roomTypeLabel} from './model.js';

const toRing=pts=>{const r=pts.map(p=>[p.x,p.y]);r.push(r[0]);return r;};
const multiArea=multi=>multi.reduce((s,poly)=>s+poly.reduce((t,ring,i)=>{const a=area(ring.slice(0,-1).map(([x,y])=>({x,y})));return t+(i===0?a:-a);},0),0);

export const roomArea=room=>area(floorPoints(room));

// Gross internal area of a floor: everything inside the internal face of the external walls,
// so internal walls between rooms count. Each room is grown by half the thickness of its
// internal walls, then the rooms are merged.
export function floorGIA(floor,phase='existing'){
  const polys=[];
  for(const room of floor.rooms){
    if(!inPhase.room(room,phase))continue;
    const pts=floorPoints(room);if(pts.length<3)continue;
    const grow=room.walls.map(w=>w.external?0:(w.thickness||0)/2+1);
    polys.push(offsetPolygon(pts,grow));
  }
  if(!polys.length)return 0;
  return multiArea(union(polys));
}

export function areaSchedule(project,phase='existing'){
  const floors=project.floors.map(floor=>{
    const rooms=floor.rooms.filter(r=>inPhase.room(r,phase)&&r.sketch.length>=3).map(r=>({
      name:r.name,type:roomTypeLabel(r.type),area:roomArea(r),height:r.height,status:r.status,
      complete:solved(r).status==='ok'||solved(r).status==='warn'
    }));
    return {name:floor.name,level:floor.level,rooms,net:rooms.reduce((s,r)=>s+r.area,0),gia:floorGIA(floor,phase)};
  });
  return {floors,totalGIA:floors.reduce((s,f)=>s+f.gia,0),totalNet:floors.reduce((s,f)=>s+f.net,0)};
}

export function scheduleCSV(project,phase='existing'){
  const s=areaSchedule(project,phase),q=v=>'"'+String(v).replaceAll('"','""')+'"',rows=[['Floor','Room','Type','Area (m2)','Ceiling height (m)','Status']];
  for(const f of s.floors){
    for(const r of f.rooms)rows.push([f.name,r.name,r.type,(r.area/1e6).toFixed(2),r.height?(r.height/1000).toFixed(2):'',r.status]);
    rows.push([f.name,'Net internal (rooms)','',(f.net/1e6).toFixed(2),'','']);
    rows.push([f.name,'Gross internal area (GIA)','',(f.gia/1e6).toFixed(2),'','']);
  }
  rows.push(['All floors','Total GIA','',(s.totalGIA/1e6).toFixed(2),'','']);
  return rows.map(r=>r.map(q).join(',')).join('\r\n')+'\r\n';
}

// Technical housing standards – nationally described space standard (DCLG, March 2015).
// Minimum gross internal floor areas (m²) by bedrooms/bedspaces for 1, 2 and 3 storey dwellings,
// and built-in storage (m²). Check against the current published version before relying on it.
export const NDSS_TABLE={
  '1b1p':[39,null,null,1.0],
  '1b2p':[50,58,null,1.5],
  '2b3p':[61,70,null,2.0],'2b4p':[70,79,null,2.0],
  '3b4p':[74,84,90,2.5],'3b5p':[86,93,99,2.5],'3b6p':[95,102,108,2.5],
  '4b5p':[90,97,103,3.0],'4b6p':[99,106,112,3.0],'4b7p':[108,115,121,3.0],'4b8p':[117,124,130,3.0],
  '5b6p':[103,110,116,3.5],'5b7p':[112,119,125,3.5],'5b8p':[121,128,134,3.5],
  '6b7p':[116,123,129,4.0],'6b8p':[125,132,138,4.0]
};

export function newDwelling(name='Flat 1'){return {id:Math.random().toString(36).slice(2,10),name,bedspaces:2,storeys:1,showerOnly:false,roomIds:[]};}

export function checkNDSS(project,dwelling,phase='proposed'){
  const all=project.floors.flatMap(f=>f.rooms.map(r=>({room:r,floor:f})));
  const rooms=all.filter(x=>dwelling.roomIds.includes(x.room.id)&&inPhase.room(x.room,phase));
  const results=[];
  const beds=rooms.filter(x=>x.room.type==='bedroom-double'||x.room.type==='bedroom-single');
  const b=beds.length,p=dwelling.bedspaces;
  const key=`${b}b${p}p`;
  // Dwelling GIA: the chosen rooms grown by half their internal walls.
  const polys=rooms.map(({room})=>offsetPolygon(floorPoints(room),room.walls.map(w=>w.external?0:(w.thickness||0)/2+1)));
  const gia=polys.length?multiArea(union(polys))/1e6:0;
  const row=NDSS_TABLE[key];
  if(!rooms.length){results.push({item:'Rooms',pass:false,detail:'No rooms are assigned to this dwelling yet.'});return {key,gia,results};}
  if(!row){
    results.push({item:'Dwelling type',pass:false,detail:`${b} bedroom, ${p} bedspace isn't in the standard's table. Check the bedroom count and bedspaces.`});
  }else{
    let need=row[Math.min(3,Math.max(1,dwelling.storeys))-1];
    if(key==='1b1p'&&dwelling.showerOnly)need=37;
    if(need==null)results.push({item:'Gross internal area',pass:false,detail:`The standard gives no figure for ${key} over ${dwelling.storeys} storeys.`});
    else results.push({item:'Gross internal area',pass:gia>=need,detail:`${gia.toFixed(1)} m² measured, ${need} m² minimum for ${key} on ${dwelling.storeys} storey${dwelling.storeys>1?'s':''}.`});
    const store=rooms.filter(x=>x.room.type==='storage').reduce((s,x)=>s+roomArea(x.room),0)/1e6;
    results.push({item:'Built-in storage',pass:store>=row[3],detail:`${store.toFixed(2)} m² in rooms marked "Store / cupboard", ${row[3]} m² minimum.`});
  }
  let firstDouble=true;
  const doubles=beds.filter(x=>x.room.type==='bedroom-double').sort((a,c)=>minWidth(floorPoints(c.room))-minWidth(floorPoints(a.room)));
  for(const {room} of doubles){
    const a=roomArea(room)/1e6,w=minWidth(floorPoints(room))/1000,needW=firstDouble?2.75:2.55;
    results.push({item:`${room.name} (double)`,pass:a>=11.5&&w>=needW,detail:`${a.toFixed(1)} m² (min 11.5) and ${w.toFixed(2)} m wide (min ${needW.toFixed(2)}${firstDouble?', main double bedroom':''}).`});
    firstDouble=false;
  }
  for(const {room} of beds.filter(x=>x.room.type==='bedroom-single')){
    const a=roomArea(room)/1e6,w=minWidth(floorPoints(room))/1000;
    results.push({item:`${room.name} (single)`,pass:a>=7.5&&w>=2.15,detail:`${a.toFixed(1)} m² (min 7.5) and ${w.toFixed(2)} m wide (min 2.15).`});
  }
  const bedspaceCap=doubles.length*2+beds.filter(x=>x.room.type==='bedroom-single').length;
  if(bedspaceCap!==p)results.push({item:'Bedspaces',pass:false,detail:`The bedrooms hold ${bedspaceCap} people (doubles ×2, singles ×1) but the dwelling is set to ${p} bedspaces.`});
  // Ceiling height: at least 2.3 m over 75% of the GIA.
  const total=rooms.reduce((s,x)=>s+roomArea(x.room),0);
  const tall=rooms.filter(x=>(x.room.height||0)>=2300).reduce((s,x)=>s+roomArea(x.room),0);
  const share=total?tall/total:0;
  results.push({item:'Ceiling height',pass:share>=0.75,detail:`${Math.round(share*100)}% of the floor area has a ceiling of 2.3 m or more (75% needed).`});
  return {key,gia,results};
}

export const NDSS_NOTES='Widths are the least width across each room\'s overall shape, so L-shaped rooms can read wider than they are. Areas with headroom under 1.5 m, and built-in wardrobe allowances, are not adjusted for. Check the result against the published standard.';
