// Shared by the furniture and the DRAWING action. The monitor is on the -X side.
export const cadChair = { x: -9.75, top: 0.74, z: 5.18 };

// Measured from the seated typing clips at the characters' existing lab scale.
// contactHeight is the underside of the seated hips above the model origin.
export const typingPose = {
  zawa: { contactHeight: 1.55, yaw: Math.PI },       // clip faces +X
  guchi: { contactHeight: 1.28, yaw: -Math.PI / 2 }, // clip faces +Z
};
