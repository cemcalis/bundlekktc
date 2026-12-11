/**
 * The hero cluster. Mirrors tools/blender/scenes.py `hero()` one to one (same units, same Euler XYZ in radians),
 * so the Blender still that is shown first and the live WebGL scene line up when they cross-fade.
 * Space: y up, +z toward the camera, camera on the z axis at CAMERA_Z looking at the origin.
 */
const d = (deg: number) => (deg * Math.PI) / 180;

export const CAMERA_Z = 8.2;
/** tan(vertical fov / 2) for an 85 mm lens on a 36 mm sensor, the same camera as the Blender render. */
export const TAN_HALF_FOV = 18 / 85;
export const BOUND_RADIUS = 2.6;

export const SLAB = {
  half: [0.75, 0.5, 0.14] as const,
  round: 0.12,
  pos: [-0.2, 0, 0] as const,
  rot: [d(-14), d(29), d(9)] as const,
};
export const SPHERE = { r: 0.62, pos: [0.95, -0.35, 0.35] as const };
export const TORUS = { R: 0.85, r: 0.17, pos: [0.1, 0.5, -0.1] as const, rot: [d(62), d(-18), 0] as const };

/** Blender "XYZ" Euler -> column-major mat3 (R = Rz * Ry * Rx). */
export function eulerMat3(x: number, y: number, z: number): Float32Array {
  const [a, b] = [Math.cos(x), Math.sin(x)];
  const [c, e] = [Math.cos(y), Math.sin(y)];
  const [f, g] = [Math.cos(z), Math.sin(z)];
  // rows of Rz*Ry*Rx
  const r = [
    [f * c, f * e * b - g * a, f * e * a + g * b],
    [g * c, g * e * b + f * a, g * e * a - f * b],
    [-e, c * b, c * a],
  ];
  return new Float32Array([r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]]);
}
