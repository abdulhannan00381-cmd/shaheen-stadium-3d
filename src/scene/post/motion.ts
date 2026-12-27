import * as THREE from 'three';

/**
 * Camera-motion blur input. The camera rig is the only writer.
 * strength: 0..1 during flights, 0 at rest and always 0 under reduced motion.
 * centre: screen point the camera is heading to, in UV (0,0 = bottom left).
 */
export const MOTION = { strength: { value: 0 }, centre: { value: new THREE.Vector2(0.5, 0.5) } };
