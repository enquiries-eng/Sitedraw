// AR tape measure using the phone camera (WebXR, Chrome on ARCore Android phones).
// Point at the first point, tap Mark, point at the second, tap Mark: the distance is returned.
// Accuracy is typically within a couple of centimetres: use it as a check or for hard-to-reach
// spots, and the laser for anything that matters. Not available inside the Android app's web view.

export async function arAvailable(){
  try{return !!navigator.xr&&await navigator.xr.isSessionSupported('immersive-ar');}catch{return false;}
}

export function measureWithAR(){
  return new Promise(async(resolve)=>{
    const overlay=document.createElement('div');
    overlay.className='ar-overlay';
    overlay.innerHTML=`<div class="ar-top"><span class="ar-msg">Move the phone slowly to find a surface…</span><button class="btn ghost ar-cancel">Cancel</button></div>
      <div class="ar-cross" aria-hidden="true"></div>
      <div class="ar-bottom"><span class="ar-dist"></span><button class="btn primary ar-mark" disabled>Mark start</button></div>`;
    document.body.append(overlay);
    const msg=overlay.querySelector('.ar-msg'),markBtn=overlay.querySelector('.ar-mark'),distEl=overlay.querySelector('.ar-dist');
    let session,refSpace,hitSource,current=null,start=null,result=null,done=false;
    const finish=value=>{if(done)return;done=true;result=value;try{session?.end();}catch{}overlay.remove();resolve(result);};
    overlay.querySelector('.ar-cancel').onclick=()=>finish(null);
    try{
      session=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['hit-test'],optionalFeatures:['dom-overlay'],domOverlay:{root:overlay}});
    }catch(e){overlay.remove();resolve(null);alert('The camera measure could not start: '+(e.message||e));return;}
    session.addEventListener('end',()=>{if(!done){done=true;overlay.remove();resolve(result);}});
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl',{xrCompatible:true});
    session.updateRenderState({baseLayer:new XRWebGLLayer(session,gl)});
    refSpace=await session.requestReferenceSpace('local');
    const viewer=await session.requestReferenceSpace('viewer');
    hitSource=await session.requestHitTestSource({space:viewer});
    markBtn.onclick=()=>{
      if(!current)return;
      if(!start){start=current;markBtn.textContent='Mark end';msg.textContent='Now point at the end point.';}
      else{const d=Math.hypot(current.x-start.x,current.y-start.y,current.z-start.z);finish(Math.round(d*1000));}
    };
    const frame=(t,xrFrame)=>{
      if(done)return;
      session.requestAnimationFrame(frame);
      const layer=session.renderState.baseLayer;
      gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      const hits=xrFrame.getHitTestResults(hitSource);
      if(hits.length){
        const p=hits[0].getPose(refSpace).transform.position;
        current={x:p.x,y:p.y,z:p.z};markBtn.disabled=false;
        if(!start)msg.textContent='Point the cross at the start point and tap Mark start.';
        else distEl.textContent=Math.round(Math.hypot(current.x-start.x,current.y-start.y,current.z-start.z)*1000)+' mm';
      }else{current=null;markBtn.disabled=true;}
    };
    session.requestAnimationFrame(frame);
  });
}
