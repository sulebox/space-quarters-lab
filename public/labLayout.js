import { cadChair } from './cadStation.js';

// Shared by the scenery and walking code so the collision footprint follows
// the tabletop and stools, including the thin metal trim around the top.
export const SNACK_TABLE_TOP = Object.freeze({
  x: 0, y: 1.28, z: 1.6, width: 5.23, height: .1, depth: 2.77,
});
export const SNACK_STOOLS = Object.freeze([
  Object.freeze({ x: -2.96, z: 1.02, radius: .38 }),
  Object.freeze({ x: 3.04, z: 1.34, radius: .38 }),
  Object.freeze({ x: 2.98, z: 2.7, radius: .38 }),
]);
const top = SNACK_TABLE_TOP;
export const SNACK_OBSTACLES = Object.freeze([
  Object.freeze({
    xMin: top.x - top.width / 2 - .06, xMax: top.x + top.width / 2 + .06,
    zMin: top.z - top.depth / 2 - .06, zMax: top.z + top.depth / 2 + .06,
  }),
  ...SNACK_STOOLS.map(({ x, z, radius }) => Object.freeze({
    xMin: x - radius, xMax: x + radius, zMin: z - radius, zMax: z + radius,
  })),
]);

export const LAB_BOUNDS = Object.freeze({
  xMin: -11.5, xMax: 11.5, zMin: -7.5, zMax: 12,
});

// Stand at the control panel, to the right of the moving cover.
export const vacuumConsole = { x: 2.70, z: -3.23 };
// The open corner between the CAD desk and the front edge of the slab.
export const rocketPad = { x: -9.65, z: 9.72, radius: 1.82, deck: .22 };
export const rocketButton = { x: rocketPad.x + 2.04, y: 1.99, z: rocketPad.z + .39, stroke: .09 };
export const rocketStand = { x: rocketPad.x + 2.87, z: rocketPad.z };
export const weldingStation = {
  workpiece: { x: -8.65, z: -4.3 },
  approach: { x: -8.65, z: -2.85 },
};

// Additional solids in the reviewed lab layout. Near the door and the narrow
// end of the bowl, allow six centimetres more clearance for the approach.
const furnishings = [
  [rocketPad.x-rocketPad.radius, rocketPad.x+rocketPad.radius,
    rocketPad.z-rocketPad.radius, rocketPad.z+rocketPad.radius],
  [rocketButton.x-.29, rocketButton.x+.29, rocketButton.z-.37, rocketButton.z+.37],
  [-11.8, -10.12, 3.48, 6.88],                  // CAD desk
  [cadChair.x-.39, cadChair.x+.5, cadChair.z-.39, cadChair.z+.39],
  [-11.2, -6.52, -7.8, -3.375], [-6.5, -5.65, -6.51, -4.42], // welding bay
  [-5.01, -2.73, -7.75, -6.64],                 // storage rack
  [-1.70, 3.34, -7.85, -4.10],                  // vacuum, pump and console
  [-.76, 1.95, -4.15, -1.98],                   // swept volume of cover and handle
  [4.70, 10.02, -7.7, -4.17], [5.38, 8.72, -4.55, -3.37], // X-ray / rollers
  [4.92, 8.02, 9.40, 10.84], [-3.62, -1.45, 10.15, 11.20], // cabinet and crates
  [-7.42, -6.3, 7.19, 8.24], [-4.36, -4.12, 7.82, 8.06], // gym weights/bottle
  [-11.71, -11.25, -1.13, -.75],                // extinguisher
  [8.10, 11.73, 5.80, 5.96], [8.08, 8.28, 5.88, 6.45], // toilet back / door jambs
  [8.08, 8.28, 8.43, 9.61, -.06],                // tighter clearance inside the doorway
  [8.66, 9.56, 6.18, 7.27], [8.86, 9.36, 7.27, 7.54, -.06], // bowl narrows at its tip
  [10.38, 11.25, 6.04, 6.70],                   // washbasin
].map(([xMin, xMax, zMin, zMax, marginOffset = 0]) => ({ xMin, xMax, zMin, zMax, marginOffset }));
export const LAB_OBSTACLES = [...SNACK_OBSTACLES, ...furnishings];
// SQ patrols the lab, but is too wide for the toilet doorway. Don't choose
// an apparently empty patrol point inside a room it cannot enter.
export const ROBOT_OBSTACLES = [...LAB_OBSTACLES, { xMin: 8.28, xMax: 12, zMin: 5.88, zMax: 9.61 }];
