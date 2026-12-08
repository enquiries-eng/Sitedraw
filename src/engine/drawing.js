// A drawing is a flat list of simple items (lines, polygons, arcs, text) on named CAD layers.
// The same list is written out as SVG (screen), PDF (sheets) and DXF (CAD).
// Model drawings are in millimetres; text sizes are millimetres on paper.

export const LAYERS={
  'A-WALL':{color:7,label:'Walls'},
  'A-WALL-NEW':{color:1,label:'New walls'},
  'A-WALL-DEMO':{color:2,label:'Walls to be removed'},
  'A-DOOR':{color:3,label:'Doors'},
  'A-GLAZ':{color:4,label:'Windows'},
  'A-DIMS':{color:5,label:'Dimensions'},
  'A-TEXT':{color:7,label:'Room names and notes'},
  'A-ROOF':{color:6,label:'Roof'},
  'A-GRND':{color:8,label:'Ground'},
  'A-SECT':{color:7,label:'Cut elements'},
  'A-LEVL':{color:5,label:'Levels'},
  'A-ANNO':{color:8,label:'Annotation'},
  'A-SHEET':{color:7,label:'Sheet'}
};

import {textWidth} from './pdf.js';

export class Drawing{
  // scale: the drawing scale text was sized for (1 for paper drawings).
  constructor(title='',scale=1){this.title=title;this.scale=scale;this.items=[];}
  line(a,b,o={}){this.items.push({kind:'line',a,b,...style(o)});return this;}
  poly(pts,o={}){if(pts.length>1)this.items.push({kind:'poly',pts,closed:o.closed!==false,holes:o.holes||null,...style(o)});return this;}
  // A multipolygon from the clipping library: [[outer, hole, hole], ...] of [x,y] rings.
  region(multi,o={}){
    const toPts=r=>r.slice(0,-1).map(([x,y])=>({x,y}));
    for(const poly of multi)this.poly(toPts(poly[0]),{...o,holes:poly.slice(1).map(toPts)});
    return this;
  }
  arc(c,r,a0,a1,o={}){this.items.push({kind:'arc',c,r,a0,a1,...style(o)});return this;}
  circle(c,r,o={}){this.items.push({kind:'circle',c,r,...style(o)});return this;}
  text(p,text,o={}){if(text!==''&&text!=null)this.items.push({kind:'text',p,text:String(text),size:o.size||2.5,align:o.align||'center',valign:o.valign||'middle',rot:o.rot||0,bold:!!o.bold,layer:o.layer||'A-TEXT',fill:o.fill??0});return this;}
  bounds(){
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    const take=p=>{if(p.x<minX)minX=p.x;if(p.x>maxX)maxX=p.x;if(p.y<minY)minY=p.y;if(p.y>maxY)maxY=p.y;};
    for(const it of this.items){
      if(it.kind==='line'){take(it.a);take(it.b);}
      else if(it.kind==='poly')it.pts.forEach(take);
      else if(it.kind==='arc'||it.kind==='circle'){take({x:it.c.x-it.r,y:it.c.y-it.r});take({x:it.c.x+it.r,y:it.c.y+it.r});}
      else if(it.kind==='text'&&!it.rot){
        const k=this.scale,w=textWidth(it.text,it.size,it.bold)*k,h=it.size*k;
        const x0=it.align==='center'?it.p.x-w/2:it.align==='right'?it.p.x-w:it.p.x;
        take({x:x0,y:it.p.y-h*0.6});take({x:x0+w,y:it.p.y+h*0.6});
      }
    }
    if(minX===Infinity)return {minX:0,minY:0,maxX:1,maxY:1,w:1,h:1};
    return {minX,minY,maxX,maxY,w:maxX-minX,h:maxY-minY};
  }
}

function style(o){
  return {layer:o.layer||'A-ANNO',lw:o.lw??0.25,fill:o.fill??null,stroke:o.stroke??0,dash:o.dash||null};
}

// Copy a model drawing onto paper: scale 1:s, placed so model point `origin` lands at paper point `at`.
// Text sizes are already paper sizes; dash lengths stay in paper mm.
export function placeOnPaper(drawing,scale,origin,at,target){
  const P=p=>({x:at.x+(p.x-origin.x)/scale,y:at.y+(p.y-origin.y)/scale});
  for(const it of drawing.items){
    if(it.kind==='line')target.items.push({...it,a:P(it.a),b:P(it.b)});
    else if(it.kind==='poly')target.items.push({...it,pts:it.pts.map(P),holes:it.holes?it.holes.map(h=>h.map(P)):null});
    else if(it.kind==='arc'||it.kind==='circle')target.items.push({...it,c:P(it.c),r:it.r/scale});
    else if(it.kind==='text')target.items.push({...it,p:P(it.p)});
  }
}

// Text in model units for DXF: paper size x scale.
export function textHeightModel(item,scale){return item.size*scale;}

export function fmtMm(v){return Math.round(v).toString();}
export function fmtM(v,dp=2){return (v/1000).toFixed(dp);}
export function fmtArea(mm2,dp=1){return (mm2/1e6).toFixed(dp)+' m²';}
export function fmtLevel(v){const s=v<0?'-':'+';return s+(Math.abs(v)/1000).toFixed(3);}
