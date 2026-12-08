// SVG output for on-screen previews and downloads. Input coordinates have y up; SVG has y down.

import {textWidth} from './pdf.js';

const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const n=v=>(Math.round(v*100)/100).toString();
const grey=v=>{const c=Math.round((v??0)*255);return `rgb(${c},${c},${c})`;};

// items in "paper" units (mm); `scaleText` converts text sizes when drawing model-space items.
export function itemsToSVG(items,{minX,minY,w,h},{pad=0,background='#fff',scaleText=1,lineScale=1,highlight=null}={}){
  const H=minY+h;
  const parts=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w+2*pad)} ${n(h+2*pad)}" font-family="Helvetica, Arial, sans-serif">`];
  if(background)parts.push(`<rect width="100%" height="100%" fill="${background}"/>`);
  parts.push(itemsMarkup(items,{X:x=>x-minX+pad,Y:y=>H-y+pad,scaleText,lineScale}));
  if(highlight)parts.push(highlight);
  parts.push('</svg>');
  return parts.join('');
}

// SVG elements for items. Default mapping: x stays, y flips (screen y = -model y).
export function itemsMarkup(items,{X=x=>x,Y=y=>-y,scaleText=1,lineScale=1}={}){
  const parts=[];
  for(const it of items){
    const sw=n(Math.max(0.05,it.lw||0.18)*lineScale);
    const dash=it.dash?` stroke-dasharray="${it.dash.map(d=>n(d*lineScale)).join(' ')}"`:'';
    const stroke=`stroke="${grey(it.stroke)}" stroke-width="${sw}"${dash} stroke-linejoin="round" stroke-linecap="round"`;
    if(it.kind==='poly'){
      const ring=pts=>pts.map((p,i)=>(i?'L':'M')+n(X(p.x))+' '+n(Y(p.y))).join('')+(it.closed?'Z':'');
      const d=ring(it.pts)+(it.holes||[]).map(ring).join('');
      parts.push(`<path d="${d}" fill-rule="evenodd" fill="${it.fill!=null&&it.closed?grey(it.fill):'none'}" ${stroke} data-layer="${it.layer}"/>`);
    }else if(it.kind==='line'){
      parts.push(`<line x1="${n(X(it.a.x))}" y1="${n(Y(it.a.y))}" x2="${n(X(it.b.x))}" y2="${n(Y(it.b.y))}" ${stroke}/>`);
    }else if(it.kind==='arc'){
      let a0=it.a0,a1=it.a1;while(a1<=a0)a1+=360;
      const r=it.r,p0={x:it.c.x+r*Math.cos(a0*Math.PI/180),y:it.c.y+r*Math.sin(a0*Math.PI/180)},p1={x:it.c.x+r*Math.cos(a1*Math.PI/180),y:it.c.y+r*Math.sin(a1*Math.PI/180)};
      parts.push(`<path d="M${n(X(p0.x))} ${n(Y(p0.y))}A${n(r)} ${n(r)} 0 ${a1-a0>180?1:0} 1 ${n(X(p1.x))} ${n(Y(p1.y))}" fill="none" ${stroke}/>`);
    }else if(it.kind==='circle'){
      parts.push(`<circle cx="${n(X(it.c.x))}" cy="${n(Y(it.c.y))}" r="${n(it.r)}" fill="${it.fill!=null?grey(it.fill):'none'}" ${stroke}/>`);
    }else if(it.kind==='text'){
      const size=it.size*scaleText;
      const anchor=it.align==='center'?'middle':it.align==='right'?'end':'start';
      const dy=it.valign==='middle'?0.35*size:it.valign==='top'?0.72*size:0;
      const x=X(it.p.x),y=Y(it.p.y);
      parts.push(`<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" text-anchor="${anchor}" dy="${n(dy)}"${it.bold?' font-weight="bold"':''} fill="${grey(it.fill)}"${it.rot?` transform="rotate(${n(-it.rot)} ${n(x)} ${n(y)})"`:''}>${esc(it.text)}</text>`);
    }
  }
  return parts.join('');
}

export function sheetToSVG(sheet){
  return itemsToSVG(sheet.items.items,{minX:0,minY:0,w:sheet.size.w,h:sheet.size.h});
}

// A model drawing shown at a given scale (text sized for that scale).
export function drawingToSVG(dwg,scale,{pad=1500,background='#fff'}={}){
  const b=dwg.bounds();
  return itemsToSVG(dwg.items,{minX:b.minX,minY:b.minY,w:b.w,h:b.h},{pad,background,scaleText:scale,lineScale:scale});
}

export {textWidth};
