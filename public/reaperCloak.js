// Ragged-cloak flutter for the reaper model, done in the vertex shader so the
// static scan comes alive without a rig. The weight is 0 on the hood, hands,
// scythe and staff, and grows towards the loose strands at the bottom left.
// Coordinates are the mesh's normalised (quantised) positions, mapped to 0..1.
const RAW_MIN = [-.7076, -1, -.2967], RAW_SIZE = [1.4152, 2, .5934];

const shaderHead = /* glsl */`
uniform float cloakTime;
uniform float cloakTrail;
uniform float cloakDebug;
varying float cloakWeight;
float cloakWeightAt(vec3 p) {
  vec3 u = (p - vec3(${RAW_MIN.join(',')})) / vec3(${RAW_SIZE.join(',')});
  float low = smoothstep(.78, .2, u.y);              // hem more than shoulders
  float left = .3 + .7 * smoothstep(.78, .18, u.x);  // strands trail left
  float staff = smoothstep(.83, .76, u.x);           // keep the staff rigid
  return low * left * staff;
}
`;
const shaderBody = /* glsl */`
float w = cloakWeightAt(transformed);
cloakWeight = w;
vec3 u = (transformed - vec3(${RAW_MIN.join(',')})) / vec3(${RAW_SIZE.join(',')});
float t = cloakTime;
// Two travelling waves down the strands plus a slow billow of the whole hem.
float wave = sin(t * 3.1 + u.y * 11. + u.x * 6.) * .6 + sin(t * 1.7 + u.x * 9. - u.y * 4.) * .4;
transformed.x += w * (.05 * wave - cloakTrail * .14 * (1. - u.y));
transformed.y += w * .03 * sin(t * 2.3 + u.x * 7.);
transformed.z += w * .07 * (sin(t * 2.6 + u.y * 8. + u.x * 3.) + .4 * sin(t * 1.3 + u.x * 5.));
`;

export function createCloakUniforms() {
  return { cloakTime:{ value:0 }, cloakTrail:{ value:0 }, cloakDebug:{ value:0 } };
}

export function patchCloak(material, uniforms, key) {
  material.customProgramCacheKey = () => `reaper-cloak-${key}`;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shaderHead + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n' + shaderBody);
    shader.fragmentShader = 'uniform float cloakDebug;\nvarying float cloakWeight;\n' +
      shader.fragmentShader.replace(/}\s*$/,
        '  if (cloakDebug > .5) gl_FragColor = vec4(cloakWeight, .15, 1. - cloakWeight, 1.);\n}');
  };
  material.needsUpdate = true;
}

// Which way the figure faces on screen (+1 as authored, -1 mirrored). Only
// turn after a clear, sustained drift the other way, then turn quickly, so
// the figure is never left part-way through the turn looking flattened.
export function createFacing({ threshold=.55, hold=.4, turnSeconds=.24 }={}) {
  let facing=1, width=1, pending=0;
  return (dt, across, lock=false) => {
    const want = lock ? 1 : Math.abs(across) > threshold ? Math.sign(across) : facing;
    pending = want !== facing ? pending+dt : 0;
    if (pending >= hold || (lock && want !== facing)) { facing = want; pending = 0; }
    const step = 2*dt/turnSeconds;
    width = facing > 0 ? Math.min(1, width+step) : Math.max(-1, width-step);
    return width;
  };
}
