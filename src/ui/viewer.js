// A pan-and-zoom SVG canvas in model millimetres. Screen y = -model y.
// Drag empty space to pan, pinch or scroll to zoom. Content is redrawn by the caller.

import {h,put,fill} from './dom.js';

export function createViewer({onBackground,onPointerDown,onView}={}){
  const svg=h('svg',{class:'viewer',xmlns:'http://www.w3.org/2000/svg'});
  const world=h('g',{class:'world'});
  put(svg,world);
  const view={x:-1000,y:-6000,w:8000,h:8000};
  let raf=0;
  const apply=()=>{svg.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);if(onView&&!raf)raf=requestAnimationFrame(()=>{raf=0;onView();});};
  apply();

  const toModel=e=>{
    const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
    const m=svg.getScreenCTM();if(!m)return {x:0,y:0};
    const p=pt.matrixTransform(m.inverse());
    return {x:p.x,y:-p.y};
  };
  // Model units per screen pixel (to size handles and hit areas).
  const px=()=>{const r=svg.getBoundingClientRect();return r.width?Math.max(view.w/r.width,view.h/r.height):10;};

  function fit(b,pad=0.12){
    if(!b||!isFinite(b.minX))return;
    const r=svg.getBoundingClientRect(),aspect=(r.width||400)/(r.height||300);
    let w=Math.max(b.maxX-b.minX,1500),hgt=Math.max(b.maxY-b.minY,1500);
    w*=1+pad*2;hgt*=1+pad*2;
    if(w/hgt<aspect)w=hgt*aspect;else hgt=w/aspect;
    const cx=(b.minX+b.maxX)/2,cy=-(b.minY+b.maxY)/2;
    Object.assign(view,{x:cx-w/2,y:cy-hgt/2,w,h:hgt});apply();
  }
  function zoom(k,cx,cy){
    const nw=Math.min(Math.max(view.w*k,300),300000);k=nw/view.w;
    view.x=cx-(cx-view.x)*k;view.y=cy-(cy-view.y)*k;view.w*=k;view.h*=k;apply();
  }

  // Pointer handling: pan with one finger on background, pinch with two.
  const pointers=new Map();let pan=null,pinch=null;
  svg.addEventListener('pointerdown',e=>{
    if(onPointerDown&&onPointerDown(e,toModel(e)))return; // the caller took it (dragging a handle)
    svg.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===1)pan={x:e.clientX,y:e.clientY,vx:view.x,vy:view.y,moved:false,start:toModel(e)};
    else if(pointers.size===2){
      const [a,b]=[...pointers.values()];
      pinch={d:Math.hypot(a.x-b.x,a.y-b.y),w:view.w,h:view.h,cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,vx:view.x,vy:view.y};pan=null;
    }
  });
  svg.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const r=svg.getBoundingClientRect(),k=view.w/r.width;
    if(pinch&&pointers.size===2){
      const [a,b]=[...pointers.values()];
      const d=Math.hypot(a.x-b.x,a.y-b.y)||1,s=pinch.d/d;
      const nw=Math.min(Math.max(pinch.w*s,300),300000),f=nw/pinch.w;
      const mx=pinch.vx+(pinch.cx-r.left)*(pinch.w/r.width),my=pinch.vy+(pinch.cy-r.top)*(pinch.w/r.width);
      view.w=nw;view.h=pinch.h*f;view.x=mx-(pinch.cx-r.left)*(view.w/r.width);view.y=my-(pinch.cy-r.top)*(view.w/r.width);
      apply();
    }else if(pan){
      const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
      if(Math.hypot(dx,dy)>6)pan.moved=true;
      if(pan.moved){view.x=pan.vx-dx*k;view.y=pan.vy-dy*k;apply();}
    }
  });
  const up=e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.delete(e.pointerId);
    if(pan&&!pan.moved&&pointers.size===0&&onBackground)onBackground(pan.start,e);
    if(pointers.size<2)pinch=null;
    if(pointers.size===0)pan=null;
  };
  svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
  svg.addEventListener('wheel',e=>{
    e.preventDefault();
    const r=svg.getBoundingClientRect();
    const cx=view.x+(e.clientX-r.left)/r.width*view.w,cy=view.y+(e.clientY-r.top)/r.height*view.h;
    zoom(Math.exp(e.deltaY*0.0015),cx,cy);
  },{passive:false});

  return {svg,world,toModel,px,fit,zoomBy:k=>zoom(k,view.x+view.w/2,view.y+view.h/2),
    set(markup){world.innerHTML=markup;}};
}

// Drag helper: call from a handle's pointerdown; move(modelPoint) is called as it moves.
export function dragFrom(viewer,e,move,end){
  e.preventDefault();e.stopPropagation();
  const target=viewer.svg;
  target.setPointerCapture(e.pointerId);
  let moved=false;
  const onMove=ev=>{if(ev.pointerId!==e.pointerId)return;moved=true;move(viewer.toModel(ev),ev);};
  const onUp=ev=>{if(ev.pointerId!==e.pointerId)return;target.removeEventListener('pointermove',onMove,true);target.removeEventListener('pointerup',onUp,true);target.removeEventListener('pointercancel',onUp,true);end?.(moved,viewer.toModel(ev));};
  target.addEventListener('pointermove',onMove,true);target.addEventListener('pointerup',onUp,true);target.addEventListener('pointercancel',onUp,true);
}
