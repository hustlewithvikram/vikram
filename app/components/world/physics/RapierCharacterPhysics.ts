import RAPIER from "@dimforge/rapier3d-compat";
import { initializeRapier } from "./RapierRuntime";
import * as THREE from "three";

export type RapierCharacterPhysics = {
  move: (x: number, z: number, deltaX: number, deltaZ: number, downwardStep?: number) => THREE.Vector3;
  setGroundHeight: (y: number) => void;
  dispose: () => void;
};

/**
 * Builds real static collision from the imported walkable meshes and moves the
 * player capsule through Rapier's kinematic character controller. Terrain must
 * be part of the physics world: raycasting the render mesh after free movement
 * only changes the visual Y and cannot prevent the capsule passing through hills.
 */
export async function createRapierCharacterPhysics(
  buildingColliders: THREE.Box3[],
  treeColliders: THREE.Box3[],
  groundMeshes: THREE.Mesh[],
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

  // Convert each authored terrain/road mesh into a world-space triangle mesh.
  // Rapier uses triangle winding for contact normals, so orient walkable faces
  // upward and discard near-vertical faces that are not ground surfaces.
  const worldVertex = new THREE.Vector3();
  const edgeA = new THREE.Vector3();
  const edgeB = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  for (const mesh of groundMeshes) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute("position");
    if (!position || position.count < 3) continue;

    mesh.updateWorldMatrix(true, false);
    const vertices = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      worldVertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      vertices[i * 3] = worldVertex.x;
      vertices[i * 3 + 1] = worldVertex.y;
      vertices[i * 3 + 2] = worldVertex.z;
    }

    const sourceIndices = geometry.index
      ? geometry.index.array
      : Array.from({ length: position.count }, (_, index) => index);
    const walkableIndices: number[] = [];
    for (let i = 0; i + 2 < sourceIndices.length; i += 3) {
      let a = Number(sourceIndices[i]);
      let b = Number(sourceIndices[i + 1]);
      let c = Number(sourceIndices[i + 2]);
      edgeA.set(
        vertices[b * 3] - vertices[a * 3],
        vertices[b * 3 + 1] - vertices[a * 3 + 1],
        vertices[b * 3 + 2] - vertices[a * 3 + 2],
      );
      edgeB.set(
        vertices[c * 3] - vertices[a * 3],
        vertices[c * 3 + 1] - vertices[a * 3 + 1],
        vertices[c * 3 + 2] - vertices[a * 3 + 2],
      );
      faceNormal.crossVectors(edgeA, edgeB);
      if (faceNormal.lengthSq() < 1e-10 || Math.abs(faceNormal.y) / faceNormal.length() < 0.08) continue;
      if (faceNormal.y < 0) [b, c] = [c, b];
      walkableIndices.push(a, b, c);
    }

    if (walkableIndices.length >= 3) {
      world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, new Uint32Array(walkableIndices)));
    }
  }

  // Capsule dimensions match the visible human/robot player's ground footprint.
  const capsuleHalfHeight = 0.82;
  const capsuleRadius = 0.42;
  const capsuleCenterY = capsuleHalfHeight + capsuleRadius;
  const characterCollider = world.createCollider(
    RAPIER.ColliderDesc.capsule(capsuleHalfHeight, capsuleRadius)
      .setTranslation(startX, startY + capsuleCenterY, startZ),
  );

  const controller = world.createCharacterController(0.035);
  controller.setUp({ x: 0, y: 1, z: 0 });
  controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
  controller.setMinSlopeSlideAngle((58 * Math.PI) / 180);
  controller.enableAutostep(0.42, 0.2, true);
  controller.enableSnapToGround(0.55);
  controller.setSlideEnabled(true);
  controller.setApplyImpulsesToDynamicBodies(false);

  return {
    setGroundHeight(y) {
      const current = characterCollider.translation();
      characterCollider.setTranslation({ x: current.x, y: y + capsuleCenterY, z: current.z });
    },
    move(x, z, deltaX, deltaZ, downwardStep = 0.18) {
      const current = characterCollider.translation();
      // Keep the collider's vertical position authoritative; a small downward
      // request activates Rapier's snap-to-ground when walking over uneven ground.
      characterCollider.setTranslation({ x, y: current.y, z });
      const desired = { x: deltaX, y: -Math.max(0, downwardStep), z: deltaZ };
      controller.computeColliderMovement(characterCollider, desired);
      const movement = controller.computedMovement();
      const next = {
        x: x + movement.x,
        y: current.y + movement.y,
        z: z + movement.z,
      };
      characterCollider.setTranslation({
        x: next.x,
        y: next.y,
        z: next.z,
      });
      return new THREE.Vector3(next.x, next.y - capsuleCenterY, next.z);
    },
    dispose() {
      world.removeCharacterController(controller);
      world.free();
    },
  };
}
