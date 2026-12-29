import * as THREE from 'three';
import { add, ball, box, group } from './kit';

/** You, seen from behind when zoomed out. */
export function buildWalker(kit) {
  const root = new THREE.Group();
  const skin = kit.tint(0.07, 0.4, 0.62, 0.8);
  const coat = kit.tint(0.58, 0.35, 0.36, 0.95);
  const cloth = kit.tint(0.62, 0.18, 0.2, 0.95);
  const pill = (parent, radius, length, material, at) => add(parent, new THREE.CapsuleGeometry(radius, length, 8, 20), material, at);

  const body = group(root);
  pill(body, 0.17, 0.34, coat, [0, 1.13, 0]).scale.z = 0.72;
  pill(body, 0.055, 0.08, skin, [0, 1.42, 0]);
  ball(body, 0.125, skin, [0, 1.58, 0]).scale.set(0.92, 1.08, 1);
  const hair = add(body, new THREE.SphereGeometry(0.135, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), kit.soil, [0, 1.6, 0.012], { rotate: [0.35, 0, 0] });
  hair.scale.set(0.95, 1.06, 1);
  box(body, [0.27, 0.34, 0.13], kit.tint(0.08, 0.5, 0.48, 0.95), [0, 1.15, 0.17], { round: 0.05 });
  box(body, [0.19, 0.13, 0.05], kit.tint(0.08, 0.5, 0.42, 0.95), [0, 1.08, 0.245], { round: 0.02 });

  const limb = (x, y, radius, length, material, end) => {
    const joint = group(body, [x, y, 0]);
    pill(joint, radius, length, material, [0, -length / 2 - radius / 2, 0]);
    end(joint, -length - radius);
    return joint;
  };
  const shoe = (joint, y) => box(joint, [0.105, 0.075, 0.24], kit.black, [0, y - 0.045, -0.045], { round: 0.035 });
  const hand = (joint, y) => ball(joint, 0.05, skin, [0, y - 0.02, 0]);
  const legs = [-1, 1].map((side) => limb(side * 0.085, 0.86, 0.075, 0.66, cloth, shoe));
  const arms = [-1, 1].map((side) => {
    const arm = limb(side * 0.225, 1.33, 0.05, 0.42, coat, hand);
    arm.rotation.z = side * 0.1;
    return arm;
  });

  const shadow = add(root, new THREE.CircleGeometry(0.34, 32), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }), [0, 0.035, 0], { rotate: [-Math.PI / 2, 0, 0] });
  shadow.receiveShadow = false;
  // Shadows are only redrawn when something moves for good, so the walker brings its own.
  root.traverse((node) => {
    node.raycast = () => {};
    node.castShadow = false;
  });

  return {
    root,
    /** In a chair: down by the length of a thigh, legs out in front. */
    sit() {
      legs.forEach((leg) => { leg.rotation.x = 1.4; });
      arms.forEach((arm) => { arm.rotation.x = 0.75; });
      body.position.y = -0.42;
      body.rotation.x = 0.06;
    },
    pose(phase, effort) {
      const swing = Math.sin(phase) * 0.62 * effort;
      legs.forEach((leg, index) => { leg.rotation.x = index ? swing : -swing; });
      arms.forEach((arm, index) => { arm.rotation.x = (index ? -swing : swing) * 0.75; });
      body.position.y = Math.abs(Math.cos(phase)) * 0.03 * effort;
      body.rotation.x = -0.05 * effort;
    },
  };
}
