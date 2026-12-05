import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";

export type VehicleSpawn = {
  id: string;
  x: number;
  z: number;
  rotation: number;
};

export type VehicleInput = {
  throttle: number;
  steering: number;
};

export type VehicleTransform = {
  x: number;
  z: number;
  y: number;
  rotation: number;
  speed: number;
};

export type RapierVehiclePhysics = {
  step: (delta: number, activeVehicleId: string | null, input: VehicleInput) => void;
  getTransform: (id: string) => VehicleTransform | null;
  dispose: () => void;
};

export async function createRapierVehiclePhysics(
  buildingColliders: THREE.Box3[],
  treeColliders: THREE.Box3[],
  vehicles: VehicleSpawn[],
): Promise<RapierVehiclePhysics> {
  await RAPIER.init();

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const fixedStep = 1 / 60;
  world.timestep = fixedStep;

  world.createCollider(
    RAPIER.ColliderDesc.cuboid(310, 0.12, 310)
      .setTranslation(0, -0.12, 0)
      .setFriction(1),
  );

  const addStaticBox = (bounds: THREE.Box3) => {
    const center = bounds.getCenter(new THREE.Vector3());
    const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        Math.max(0.02, half.x),
        Math.max(0.02, half.y),
        Math.max(0.02, half.z),
      )
        .setTranslation(center.x, center.y, center.z)
        .setFriction(0.85),
    );
  };

  buildingColliders.forEach(addStaticBox);
  treeColliders.forEach(addStaticBox);

  const bodies = new Map<string, RAPIER.RigidBody>();
  vehicles.forEach((vehicle) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(vehicle.x, 0.72, vehicle.z)
        .setRotation({
          x: 0,
          y: Math.sin(vehicle.rotation / 2),
          z: 0,
          w: Math.cos(vehicle.rotation / 2),
        })
        .setLinearDamping(0.08)
        .setAngularDamping(1.8)
        .setCanSleep(false)
        .enabledRotations(false, true, false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.05, 0.36, 2.16)
        .setDensity(100)
        .setFriction(0.9)
        .setRestitution(0.02),
      body,
    );
    bodies.set(vehicle.id, body);
  });

  let accumulator = 0;
  let currentActiveVehicleId: string | null = null;

  const getTransform = (id: string): VehicleTransform | null => {
    const body = bodies.get(id);
    if (!body) return null;
    const position = body.translation();
    const rotation = body.rotation();
    const forwardX = 2 * (rotation.x * rotation.z + rotation.w * rotation.y);
    const forwardZ = 1 - 2 * (rotation.x * rotation.x + rotation.y * rotation.y);
    const velocity = body.linvel();
    return {
      x: position.x,
      z: position.z,
      y: position.y,
      rotation: Math.atan2(forwardX, forwardZ),
      speed: velocity.x * forwardX + velocity.z * forwardZ,
    };
  };

  return {
    step(delta, activeVehicleId, input) {
      const dt = Math.min(Math.max(delta, 0), 0.1);

      if (activeVehicleId !== currentActiveVehicleId) {
        if (currentActiveVehicleId) {
          const previousBody = bodies.get(currentActiveVehicleId);
          previousBody?.setLinvel({ x: 0, y: 0, z: 0 }, true);
          previousBody?.setAngvel({ x: 0, y: 0, z: 0 }, true);
          previousBody?.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        }
        if (activeVehicleId) {
          const nextBody = bodies.get(activeVehicleId);
          nextBody?.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
          nextBody?.wakeUp();
        }
        currentActiveVehicleId = activeVehicleId;
      }

      const activeBody = activeVehicleId ? bodies.get(activeVehicleId) : undefined;
      if (activeBody) {
        const rotation = activeBody.rotation();
        const forwardX = 2 * (rotation.x * rotation.z + rotation.w * rotation.y);
        const forwardZ = 1 - 2 * (rotation.x * rotation.x + rotation.y * rotation.y);
        const rightX = forwardZ;
        const rightZ = -forwardX;
        const velocity = activeBody.linvel();
        const forwardSpeed = velocity.x * forwardX + velocity.z * forwardZ;
        const lateralSpeed = velocity.x * rightX + velocity.z * rightZ;
        const throttle = THREE.MathUtils.clamp(input.throttle, -1, 1);
        const steering = THREE.MathUtils.clamp(input.steering, -1, 1);

        // Drive toward a speed target instead of relying on impulses alone.
        // This remains responsive on touch devices and at low frame rates.
        const maxForwardSpeed = 27.5;
        const maxReverseSpeed = 8;
        const targetSpeed = throttle >= 0
          ? throttle * maxForwardSpeed
          : throttle * maxReverseSpeed;
        const acceleration = throttle === 0 ? 5.5 : 12.5;
        const nextSpeed = THREE.MathUtils.damp(forwardSpeed, targetSpeed, acceleration, dt);

        // Steering is available at parking speed, then becomes calmer as speed rises.
        const speedRatio = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / maxForwardSpeed, 0, 1);
        const steeringRate = steering
          * THREE.MathUtils.lerp(1.65, 0.72, speedRatio)
          * Math.sign(forwardSpeed || 1);
        activeBody.setAngvel({ x: 0, y: steeringRate, z: 0 }, true);

        // Remove sideways drift progressively while preserving forward momentum.
        const lateralGrip = Math.min(1, THREE.MathUtils.lerp(9, 5.5, speedRatio) * dt);
        const correctedLateral = lateralSpeed * (1 - lateralGrip);
        activeBody.setLinvel({
          x: forwardX * nextSpeed + rightX * correctedLateral,
          y: velocity.y,
          z: forwardZ * nextSpeed + rightZ * correctedLateral,
        }, true);

        // Keep the chassis supported by the road using four independent wheel rays.
        const mounts = [
          [-0.82, -1.34], [0.82, -1.34],
          [-0.82, 1.34], [0.82, 1.34],
        ] as const;
        let support = 0;
        mounts.forEach(([localX, localZ]) => {
          const origin = {
            x: activeBody.translation().x + rightX * localX + forwardX * localZ,
            y: activeBody.translation().y - 0.12,
            z: activeBody.translation().z + rightZ * localX + forwardZ * localZ,
          };
          const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
          const hit = world.castRay(ray, 0.95, true, undefined, undefined, undefined, activeBody);
          if (hit && hit.toi > 0.39 && hit.toi < 0.95) support += 1;
        });
        if (support > 0 && velocity.y < 0) {
          activeBody.applyImpulse({ x: 0, y: Math.min(velocity.y * -activeBody.mass() * 0.18, activeBody.mass() * 0.12), z: 0 }, true);
        }
      }

      accumulator = Math.min(accumulator + dt, fixedStep * 5);
      let substeps = 0;
      while (accumulator >= fixedStep && substeps < 5) {
        world.timestep = fixedStep;
        world.step();
        accumulator -= fixedStep;
        substeps += 1;
      }
    },
    getTransform,
    dispose() {
      world.free();
      bodies.clear();
    },
  };
}
