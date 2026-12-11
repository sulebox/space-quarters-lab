// The screen faces +Z. Leave room in front of the conveyor for Guchi to crouch.
export const xrayScreen = { x: 7.12, y: 2.2, z: -4.72 };
export const xrayApproach = { x: xrayScreen.x, z: -2.20 };

// Travel is controlled by the floor navigation. Guchi's armature is rotated
// 90° about X, so the hips' local Z supplies the crouch's vertical motion.
export function prepareInPlaceClip(clip, model) {
  const hips = clip.name.toLowerCase() === 'xsen' && model.getObjectByName('mixamorigHips');
  clip.tracks = clip.tracks.filter(track => {
    if (!track.name.endsWith('.position')) return true;
    if (!hips || track.name !== hips.name + '.position') return false;
    // GLTFLoader can share sampler buffers between clips.
    track.values = track.values.slice();
    for (let i = 0; i < track.values.length; i += 3) {
      track.values[i] = hips.position.x;
      track.values[i + 1] = hips.position.y;
    }
    return true;
  });
}
