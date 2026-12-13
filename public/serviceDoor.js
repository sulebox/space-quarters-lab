import { serviceHatch } from './reaperVisit.js';

// The welding-side hatch is shared by every visitor. Only one visitor may use
// it at a time; the panel follows the widest opening any of them requests.
export function createServiceDoor(hatch) {
  let owner = null;
  const openings = new Map();
  return {
    claim(id) {
      if (owner && owner !== id) return false;
      owner = id;
      return true;
    },
    release(id) {
      if (owner === id) owner = null;
    },
    set(id, open) {
      openings.set(id, open);
      let widest = 0;
      for (const value of openings.values()) widest = Math.max(widest, value);
      if (hatch) hatch.position.z = serviceHatch.z - serviceHatch.travel * widest;
      return widest;
    },
    get owner() { return owner; },
  };
}
