// Phone time-of-flight (ToF) depth sensor, in the Android app on phones that let apps use it.
// Returns the distance in millimetres to the point under the crosshair, like a laser.
// Typically within about 1-2% from 0.3 to 4 m on matt surfaces; a laser is still better
// for anything critical.

import {Capacitor,registerPlugin} from '@capacitor/core';

const TofMeter=registerPlugin('TofMeter');
let cached=null;

export async function tofAvailable(){
  if(!Capacitor.isNativePlatform())return false;
  if(cached===null){try{cached=!!(await TofMeter.isAvailable()).available;}catch{cached=false;}}
  return cached;
}

// Resolves to millimetres, or null if cancelled. Throws with a readable message on failure.
export async function measureWithTof(){
  const r=await TofMeter.measure();
  if(r.error)throw new Error(r.error);
  return r.mm>0?Math.round(r.mm):null;
}
