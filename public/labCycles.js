// Times in seconds. The controller uses simulation time, including after a tab
// is restored. No timeouts or global clock that can desynchronise the operators.
export const durations = { WELD: 6, XRAY: 6.6, VACUUM: 9, DRAWING: 8, COFFEE: 4.8 };
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// Link dimensions stay constant; the elbow is the upper intersection of two
// circles in the vertical plane through the base and the tool centre point.
export const upper = .89, fore = .92;
export function armPose(side, t) {
  const base = [side < 0 ? -9.8 : -7.2, 1.62, side < 0 ? -4.85 : -4.93];
  const reach = smooth(.25, 1.45, t) * smooth(5.9, 4.62, t);
  const sweep = smooth(1.45, 4.62, t);
  const angle = side * (sweep - .5) * 1.92;
  const mix = (a,b) => a + (b-a)*reach;
  const tip = [mix(base[0] - side*.58, -8.65 + side*.21),
    mix(2.12, 1.61 + .241*Math.cos(angle)), mix(base[2]+.23, -4.3 + .241*Math.sin(angle))];
  const wrist = [tip[0] + side*.13, tip[1] + .44, tip[2] - .04];
  const dx = wrist[0]-base[0], dy = wrist[1]-base[1], dz = wrist[2]-base[2];
  const r = Math.hypot(dx,dz), d = Math.hypot(r,dy);
  const along = (upper*upper - fore*fore + d*d)/(2*d);
  const off = Math.sqrt(Math.max(0,upper*upper - along*along));
  const h = (r*along - dy*off)/d;
  const elbow = [base[0] + dx*h/r, base[1] + (dy*along + r*off)/d, base[2] + dz*h/r];
  return { base, elbow, wrist, tip, arc: reach > .999 && t >= 1.45 && t < 4.62, sweep };
}

// The hatch opens and closes at ambient pressure. Then pump down, dwell,
// and equalise before the next visit. Illustrative, accelerated timing.
export function vacuumPhase(t) {
  const open = smooth(.12, 1.64, t) * smooth(3.95, 2.62, t);
  const vacuum = smooth(4.12, 6.65, t) * smooth(8.95, 7.35, t);
  return { angle: open * 1.14, vacuum, mbar: Math.pow(10, 3 - 8.6 * vacuum) };
}

export function xrayPhase(t) {
  const scan = smooth(1.55, 4.73, t);
  const progress = .5 * (smooth(.1, 1.55, t) + smooth(4.83, 6.43, t));
  return { x: 6.05 + 2.14*progress, scan, scanning: t >= 1.55 && t < 4.73 };
}

// Staying on one station does not restart its cycle. A second visitor can
// arrive while the first is still sipping coffee. Finish the mechanical
// cycle even if its operator is interrupted to answer a chat message.
export function createCycles() {
  const timers = new Map(), previous = new Set();
  return function advance(dt, visitors) {
    for (const [task, t] of timers) {
      if (t + dt >= durations[task]) timers.delete(task);
      else timers.set(task, t + dt);
    }
    const active = new Set();
    for (const { userData: u } of visitors) {
      if (u.state !== 'action' || !Object.hasOwn(durations, u.actionType)) continue;
      active.add(u.actionType);
      if (!previous.has(u.actionType) && !timers.has(u.actionType)) timers.set(u.actionType, 0);
    }
    previous.clear();
    for (const task of active) previous.add(task);
    if (!active.has('DRAWING')) timers.delete('DRAWING');
    return timers;
  };
}
