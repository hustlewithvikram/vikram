import RAPIER from "@dimforge/rapier3d-compat";
import { initializeRapier } from "./RapierRuntime";
import * as THREE from "three";

export type RapierCharacterPhysics = {
  move: (x: number, z: number, deltaX: number, deltaZ: number) => THREE.Vector2;
  setGroundHeight: (y: number) => void;
  dispose: () => void;
};

/**
 * Static-world character collision powered by Rapier's kinematic character
 * controller. Vehicle collision remains handled by the vehicle system.
 */
export async function createRapierCharacterPhysics(
  buildingColliders: THREE.Box3[],
  treeColliders: THREE.Box3[],
  startX: number,
  startZ: number,
  startY = 0,
): Promise<RapierCharacterPhysics> {
  await initializeRapier();

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;

  const addStaticBox = (bounds: THREE.Box3) => {
    const center = bounds.getCenter(new THREE.Vector3());
    const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const collider = RAPIER.ColliderDesc.cuboid(
      Math.max(0.02, half.x),
      Math.max(0.02, half.y),
      Math.max(0.02, half.z),
    ).setTranslation(center.x, center.y, center.z);
    world.createCollider(collider);
  };

  buildingColliders.forEach(addStaticBox);
  treeColliders.forEach(addStaticBox);

  // The capsule bottom aligns with the avatar's ground-level root position.
  const capsuleHalfHeight = 0.82;
  const capsuleRadius = 0.42;
  const capsuleCenterY = capsuleHalfHeight + capsuleRadius;
  const characterCollider = world.createCollider(
    RAPIER.ColliderDesc.capsule(capsuleHalfHeight, capsuleRadius)
      .setTranslation(startX, startY + capsuleCenterY, startZ),
  );

  const controller = world.createCharacterController(0.025);
  controller.setMaxSlopeClimbAngle(Math.PI / 4);
  controller.setMinSlopeSlideAngle(Math.PI / 3);
  controller.enableAutostep(0.38, 0.2, true);
  controller.setSlideEnabled(true);
  controller.setApplyImpulsesToDynamicBodies(false);

  const desired = { x: 0, y: 0, z: 0 };

  return {
    setGroundHeight(y) {
      const current = characterCollider.translation();
      characterCollider.setTranslation({ x: current.x, y: y + capsuleCenterY, z: current.z });
    },
    move(x, z, deltaX, deltaZ) {
      const current = characterCollider.translation();
      characterCollider.setTranslation({ x, y: current.y, z });
      desired.x = deltaX;
      desired.y = 0;
      desired.z = deltaZ;

      controller.computeColliderMovement(characterCollider, desired);
      const movement = controller.computedMovement();
      const nextX = x + movement.x;
      const nextZ = z + movement.z;

      characterCollider.setTranslation({
        x: nextX,
        y: current.y + movement.y,
        z: nextZ,
      });
      return new THREE.Vector2(nextX, nextZ);
    },
    dispose() {
      world.removeCharacterController(controller);
      world.free();
    },
  };
}
