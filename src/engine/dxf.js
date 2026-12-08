// DXF writer (AutoCAD R12 / AC1009, the most widely readable version).
// One drawing unit = 1 mm. Each view is placed side by side at full size.

import {LAYERS} from './drawing.js';

const f=v=>(Math.round(v*1000)/1000).toString();
const SUBST={'≈':'~','²':'2','°':'%%d','–':'-','—':'-'};
const clean=t=>[...t].map(ch=>SUBST[ch]??(ch.charCodeAt(0)<128?ch:'?')).join('');

// views: [{drawing, title, scale}] -> string
export function viewsToDXF(views){
  const out=[];
  const g=(code,value)=>out.push(String(code),String(value));
  g(0,'SECTION');g(2,'HEADER');
  g(9,'$ACADVER');g(1,'AC1009');
  g(9,'$INSBASE');g(10,0);g(20,0);g(30,0);
  g(9,'$MEASUREMENT');g(70,1);
  g(9,'$LTSCALE');g(40,100);
  g(0,'ENDSEC');
  g(0,'SECTION');g(2,'TABLES');
  g(0,'TABLE');g(2,'LTYPE');g(70,2);
  g(0,'LTYPE');g(2,'CONTINUOUS');g(70,0);g(3,'Solid line');g(72,65);g(73,0);g(40,0);
  g(0,'LTYPE');g(2,'DASHED');g(70,0);g(3,'Dashed __ __ __');g(72,65);g(73,2);g(40,7.5);g(49,5);g(49,-2.5);
  g(0,'ENDTAB');
  const used=new Set(['0']);
  for(const v of views)for(const it of v.drawing.items)used.add(it.layer);
  g(0,'TABLE');g(2,'LAYER');g(70,used.size);
  for(const name of used){g(0,'LAYER');g(2,name);g(70,0);g(62,LAYERS[name]?.color??7);g(6,'CONTINUOUS');}
  g(0,'ENDTAB');
  g(0,'TABLE');g(2,'STYLE');g(70,1);
  g(0,'STYLE');g(2,'STANDARD');g(70,0);g(40,0);g(41,1);g(50,0);g(71,0);g(42,2.5);g(3,'txt');g(4,'');
  g(0,'ENDTAB');
  g(0,'ENDSEC');

  g(0,'SECTION');g(2,'ENTITIES');
  let offsetX=0;
  for(const v of views){
    const b=v.drawing.bounds(),s=v.scale||50;
    const dx=offsetX-b.minX,dy=-b.minY;
    const P=p=>({x:p.x+dx,y:p.y+dy});
    const lt=it=>{if(it.dash)g(6,'DASHED');};
    for(const it of v.drawing.items){
      if(it.kind==='line'){
        const a=P(it.a),c=P(it.b);
        g(0,'LINE');g(8,it.layer);lt(it);g(10,f(a.x));g(20,f(a.y));g(30,0);g(11,f(c.x));g(21,f(c.y));g(31,0);
      }else if(it.kind==='poly'){
        for(const ring of [it.pts,...(it.holes||[])]){
          g(0,'POLYLINE');g(8,it.layer);lt(it);g(66,1);g(10,0);g(20,0);g(30,0);g(70,it.closed?1:0);
          for(const p0 of ring){const p=P(p0);g(0,'VERTEX');g(8,it.layer);g(10,f(p.x));g(20,f(p.y));g(30,0);}
          g(0,'SEQEND');g(8,it.layer);
        }
      }else if(it.kind==='arc'){
        const c=P(it.c);
        g(0,'ARC');g(8,it.layer);lt(it);g(10,f(c.x));g(20,f(c.y));g(30,0);g(40,f(it.r));g(50,f(it.a0));g(51,f(it.a1));
      }else if(it.kind==='circle'){
        const c=P(it.c);
        g(0,'CIRCLE');g(8,it.layer);g(10,f(c.x));g(20,f(c.y));g(30,0);g(40,f(it.r));
      }else if(it.kind==='text'){
        const p=P(it.p),h=it.size*s;
        const ha=it.align==='center'?1:it.align==='right'?2:0,va=it.valign==='middle'?2:it.valign==='top'?3:0;
        g(0,'TEXT');g(8,it.layer);g(10,f(p.x));g(20,f(p.y));g(30,0);g(40,f(h));g(1,clean(it.text));
        if(it.rot)g(50,f(it.rot));
        if(ha||va){g(72,ha);g(11,f(p.x));g(21,f(p.y));g(31,0);g(73,va);}
      }
    }
    // View title under each view.
    g(0,'TEXT');g(8,'A-TEXT');g(10,f(offsetX+b.w/2));g(20,f(-12*s));g(30,0);g(40,f(4*s));g(1,clean(v.title.toUpperCase()));g(72,1);g(11,f(offsetX+b.w/2));g(21,f(-12*s));g(31,0);
    offsetX+=b.w+Math.max(5000,b.w*0.2);
  }
  g(0,'ENDSEC');g(0,'EOF');
  return out.join('\r\n')+'\r\n';
}
