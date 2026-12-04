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
  rotation: number;
  speed: number;
};

export type RapierVehiclePhysics = {
  step: (delta: number, activeVehicleId: string | null, input: VehicleInput) => void;
  getTransform: (id: string) => VehicleTransform | null;
  dispose: () => void;
};

/**
 * A lightweight rigid-body vehicle layer. Static world geometry is shared by
 * all vehicle bodies; only the currently driven vehicle receives propulsion.
 */
export async function createRapierVehiclePhysics(
  buildingColliders: THREE.Box3[],
  treeColliders: THREE.Box3[],
  vehicles: VehicleSpawn[],
): Promise<RapierVehiclePhysics> {
  await RAPIER.init();

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;

  // A ground collider prevents the dynamic vehicles from falling through the
  // visual ground plane. Its top surface is aligned with y = 0.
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
  const colliders = new Map<string, RAPIER.Collider>();

  vehicles.forEach((vehicle) => {
    const halfHeight = 0.52;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(vehicle.x, halfHeight + 0.04, vehicle.z)
        .setRotation({
          x: 0,
          y: Math.sin(vehicle.rotation / 2),
          z: 0,
          w: Math.cos(vehicle.rotation / 2),
        })
        .setLinearDamping(0.18)
        .setAngularDamping(3.2)
        .setCanSleep(false)
        .enabledRotations(false, true, false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.05, halfHeight, 2.16)
        .setDensity(1.1)
        .setFriction(0.9)
        .setRestitution(0.02),
      body,
    );
    bodies.set(vehicle.id, body);
    colliders.set(vehicle.id, collider);
  });

  let accumulator = 0;
  const fixedStep = 1 / 60;
  const maxSubsteps = 4;
  let currentActiveVehicleId: string | null = null;

  const getTransform = (id: string): VehicleTransform | null => {
    const body = bodies.get(id);
    if (!body) return null;
    const position = body.translation();
    const rotation = body.rotation();
    const forwardX = 2 * (rotation.x * rotation.z + rotation.w * rotation.y);
    const forwardZ = 1 - 2 * (rotation.x * rotation.x + rotation.y * rotation.y);
    const velocity = body.linvel();
    const speed = velocity.x * forwardX + velocity.z * forwardZ;
    return {
      x: position.x,
      z: position.z,
      rotation: Math.atan2(forwardX, forwardZ),
      speed,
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
          bodies.get(activeVehicleId)?.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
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
        const mass = Math.max(1, activeBody.mass());
        const initialVelocity = activeBody.linvel();
        const initialForwardSpeed = initialVelocity.x * forwardX + initialVelocity.z * forwardZ;
        const braking = input.throttle !== 0 && Math.sign(input.throttle) !== Math.sign(initialForwardSpeed || input.throttle);
        const drag = braking
          ? Math.exp(-3.8 * dt)
          : input.throttle === 0
            ? Math.exp(-1.15 * dt)
            : Math.exp(-0.12 * dt);
        activeBody.setLinvel({
          x: initialVelocity.x * drag,
          y: initialVelocity.y,
          z: initialVelocity.z * drag,
        }, true);

        const velocity = activeBody.linvel();
        const forwardSpeed = velocity.x * forwardX + velocity.z * forwardZ;
        const lateralSpeed = velocity.x * rightX + velocity.z * rightZ;

        // Limit forward and reverse speed while retaining impulse-based
        // acceleration and momentum.
        const atForwardLimit = forwardSpeed >= 27.5 && input.throttle > 0;
        const atReverseLimit = forwardSpeed <= -8 && input.throttle < 0;
        if (!atForwardLimit && !atReverseLimit) {
          activeBody.applyImpulse({
            x: forwardX * input.throttle * 23 * mass * dt,
            y: 0,
            z: forwardZ * input.throttle * 23 * mass * dt,
          }, true);
        }

        // Tire grip removes sideways velocity without abruptly resetting the
        // complete velocity vector, giving the car a controllable arcade feel.
        // Strong grip at low speed keeps parking predictable; slightly less
        // grip at highway speed avoids an unnaturally locked lateral response.
        const speedRatio = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 27.5, 0, 1);
        const gripRate = THREE.MathUtils.lerp(8.5, 5.2, speedRatio);
        const grip = Math.min(1, gripRate * dt);
        activeBody.applyImpulse({
          x: -rightX * lateralSpeed * mass * grip,
          y: 0,
          z: -rightZ * lateralSpeed * mass * grip,
        }, true);

        // Quick steering at parking speeds, progressively calmer at speed.
        const speedFactor = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 2.2, 0, 1);
        const maxSteeringRate = THREE.MathUtils.lerp(1.55, 0.78, speedRatio);
        const steeringRate = input.steering * speedFactor * Math.sign(forwardSpeed || 1) * maxSteeringRate;
        activeBody.setAngvel({ x: 0, y: steeringRate, z: 0 }, true);
      }

      accumulator = Math.min(accumulator + dt, fixedStep * maxSubsteps);
      let substeps = 0;
      while (accumulator >= fixedStep && substeps < maxSubsteps) {
        world.timestep = fixedStep;
        world.step();
        accumulator -= fixedStep;
        substeps++;
      }
    },
    getTransform,
    dispose() {
      world.free();
      bodies.clear();
      colliders.clear();
    },
  };
}
