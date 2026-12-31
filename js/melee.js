export const MELEE_RANGE = 2.5;
export const MELEE_DURATION_MS = 650;
export const MELEE_IMPACT_MS = 250;
export const MELEE_COOLDOWN_MS = 720;

const contact = MELEE_IMPACT_MS / MELEE_DURATION_MS;
const poses = [
  { at: 0, x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 },
  { at: .18, x: .19, y: .05, z: .17, pitch: .22, yaw: -.48, roll: .20 },
  { at: contact, x: -.23, y: .11, z: -.52, pitch: -.48, yaw: 1.48, roll: -.44 },
  { at: .55, x: -.39, y: -.09, z: -.28, pitch: -.20, yaw: 1.65, roll: -.55 },
  { at: 1, x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 },
];

// Wind-up, contact, follow-through and recovery. Contact timing is shared
// with the world so damage is applied when the weapon actually strikes.
export function meleePose(progress) {
  const time = Math.max(0, Math.min(1, progress));
  const next = poses.findIndex(pose => pose.at >= time);
  if (next <= 0) return poses[0];
  const a = poses[next - 1], b = poses[next];
  const t = (time - a.at) / (b.at - a.at);
  const blend = t * t * (3 - 2 * t);
  const lerp = key => a[key] + (b[key] - a[key]) * blend;
  return { x: lerp('x'), y: lerp('y'), z: lerp('z'), pitch: lerp('pitch'), yaw: lerp('yaw'), roll: lerp('roll') };
}

// A modest swing arc around the crosshair, expressed in angles so digital
// zoom and screen orientation do not increase the attack's reach or width.
export function meleeRaySamples(fov, aspect) {
  const halfFov = Math.tan(fov * Math.PI / 360);
  const horizontal = Math.tan(9 * Math.PI / 180) / (halfFov * Math.max(.01, aspect));
  const vertical = Math.tan(6 * Math.PI / 180) / halfFov;
  return [[0, 0], [-horizontal, 0], [horizontal, 0], [0, -vertical], [0, vertical], [-horizontal * .65, -vertical * .65], [horizontal * .65, -vertical * .65]];
}
