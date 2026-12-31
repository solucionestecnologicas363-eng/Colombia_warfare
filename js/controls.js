// A circular joystick has a capped visual displacement and a small dead
// zone so tapping the center fires without moving the player's view.
export function stickVector(x,y,centerX,centerY,radius,deadZone=.15){
  if(radius<=0)return {x:0,y:0,visualX:0,visualY:0};
  const dx=(x-centerX)/radius,dy=(y-centerY)/radius;
  const magnitude=Math.hypot(dx,dy);
  if(!magnitude)return {x:0,y:0,visualX:0,visualY:0};
  const extent=Math.min(1,magnitude),ux=dx/magnitude,uy=dy/magnitude;
  const strength=extent<=deadZone?0:(extent-deadZone)/(1-deadZone);
  return {x:ux*strength,y:uy*strength,visualX:ux*strength*radius,visualY:uy*strength*radius};
}

// The zoom multiplier is independent of the normal look sensitivity. Blend
// it in as the scope opens, so entering or leaving ADS does not cause a jump.
export function zoomLookSensitivity(normal,scoped,zoom){
  const magnification=Math.max(1,zoom||1);
  const blend=Math.min(1,(magnification-1)/.5);
  return normal*(1+(scoped-1)*blend)/magnification;
}
