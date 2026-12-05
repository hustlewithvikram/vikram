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
  setTransform: (id: string, transform: VehicleTransform) => void;
  dispose: () => void;
};

const FIXED_STEP = 1 / 60;
const WHEEL_RADIUS = 0.39;
const SUSPENSION_REST = 0.52;
const SUSPENSION_TRAVEL = 0.3;
const SUSPENSION_STIFFNESS = 19_000;
const SUSPENSION_DAMPING = 2_600;
const MAX_FORWARD_SPEED = 27.5;
const MAX_REVERSE_SPEED = 8;

export async function createRapierVehiclePhysics(
  buildingColliders: THREE.Box3[],
  treeColliders: THREE.Box3[],
  vehicles: VehicleSpawn[],
): Promise<RapierVehiclePhysics> {
  await RAPIER.init();

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_STEP;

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
        .setFriction(0.9),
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
        .setLinearDamping(0.035)
        .setAngularDamping(0.45)
        .setCanSleep(false)
        .enabledRotations(false, true, false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.05, 0.36, 2.16)
        .setDensity(100)
        .setFriction(0.85)
        .setRestitution(0.015),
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
        const angular = activeBody.angvel();
        const position = activeBody.translation();
        const forwardSpeed = velocity.x * forwardX + velocity.z * forwardZ;
        const throttle = THREE.MathUtils.clamp(input.throttle, -1, 1);
        const steering = THREE.MathUtils.clamp(input.steering, -1, 1);
        const speedRatio = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / MAX_FORWARD_SPEED, 0, 1);
        const maxSteerAngle = THREE.MathUtils.lerp(0.53, 0.27, speedRatio);
        const steerAngle = steering * maxSteerAngle;
        const mass = activeBody.mass();
        const wheelMounts = [
          { x: -0.82, z: -1.34, front: false },
          { x: 0.82, z: -1.34, front: false },
          { x: -0.82, z: 1.34, front: true },
          { x: 0.82, z: 1.34, front: true },
        ];

        wheelMounts.forEach((wheel) => {
          const mountX = position.x + rightX * wheel.x + forwardX * wheel.z;
          const mountZ = position.z + rightZ * wheel.x + forwardZ * wheel.z;
          const rayOrigin = { x: mountX, y: position.y + 0.1, z: mountZ };
          const ray = new RAPIER.Ray(rayOrigin, { x: 0, y: -1, z: 0 });
          const hit = world.castRay(
            ray, WHEEL_RADIUS + SUSPENSION_REST + SUSPENSION_TRAVEL,
            true, undefined, undefined, undefined, activeBody,
          );
          if (!hit) return;

          const suspensionLength = THREE.MathUtils.clamp(hit.toi - WHEEL_RADIUS, 0, SUSPENSION_REST + SUSPENSION_TRAVEL);
          const compression = SUSPENSION_REST - suspensionLength;
          const contact = {
            x: rayOrigin.x,
            y: rayOrigin.y - hit.toi,
            z: rayOrigin.z,
          };
          const rx = contact.x - position.x;
          const ry = contact.y - position.y;
          const rz = contact.z - position.z;
          const pointVelocityX = velocity.x + angular.y * rz - angular.z * ry;
          const pointVelocityY = velocity.y + angular.z * rx - angular.x * rz;
          const pointVelocityZ = velocity.z + angular.x * ry - angular.y * rx;

          const springForce = THREE.MathUtils.clamp(
            compression * SUSPENSION_STIFFNESS - pointVelocityY * SUSPENSION_DAMPING,
            0,
            18_000,
          );
          const suspensionImpulse = springForce * dt;
          if (suspensionImpulse > 0) {
            activeBody.applyImpulseAtPoint(
              { x: 0, y: suspensionImpulse, z: 0 },
              contact,
              true,
            );
          }

          // Front wheels steer independently; rear wheels provide engine torque.
          const wheelForwardX = forwardX * Math.cos(steerAngle) + rightX * Math.sin(steerAngle) * (wheel.front ? 1 : 0);
          const wheelForwardZ = forwardZ * Math.cos(steerAngle) + rightZ * Math.sin(steerAngle) * (wheel.front ? 1 : 0);
          const wheelRightX = wheelForwardZ;
          const wheelRightZ = -wheelForwardX;
          const longitudinalSpeed = pointVelocityX * wheelForwardX + pointVelocityZ * wheelForwardZ;
          const lateralSpeed = pointVelocityX * wheelRightX + pointVelocityZ * wheelRightZ;
          const normalImpulse = Math.max(suspensionImpulse, mass * 9.81 * dt * 0.12);
          const lateralImpulse = THREE.MathUtils.clamp(
            -lateralSpeed * mass * 0.16,
            -normalImpulse * 1.15,
            normalImpulse * 1.15,
          );
          activeBody.applyImpulseAtPoint(
            { x: wheelRightX * lateralImpulse, y: 0, z: wheelRightZ * lateralImpulse },
            contact,
            true,
          );

          if (!wheel.front) {
            const speedLimit = throttle >= 0 ? MAX_FORWARD_SPEED : MAX_REVERSE_SPEED;
            const driveForce = Math.abs(forwardSpeed) < speedLimit || Math.sign(throttle) !== Math.sign(forwardSpeed)
              ? throttle * 7_600
              : 0;
            const brakingForce = Math.abs(throttle) < 0.025
              ? -Math.sign(longitudinalSpeed) * Math.min(Math.abs(longitudinalSpeed) * 1_900, 7_500)
              : 0;
            const driveImpulse = (driveForce + brakingForce) * dt;
            activeBody.applyImpulseAtPoint(
              { x: wheelForwardX * driveImpulse, y: 0, z: wheelForwardZ * driveImpulse },
              contact,
              true,
            );
          }
        });

        // Small aerodynamic drag prevents endless coasting without arcade speed snapping.
        const drag = Math.min(1, dt * (0.12 + speedRatio * 0.035));
        activeBody.setLinvel({
          x: velocity.x * (1 - drag),
          y: velocity.y,
          z: velocity.z * (1 - drag),
        }, true);
      }

      accumulator = Math.min(accumulator + dt, FIXED_STEP * 5);
      let substeps = 0;
      while (accumulator >= FIXED_STEP && substeps < 5) {
        world.timestep = FIXED_STEP;
        world.step();
        accumulator -= FIXED_STEP;
        substeps += 1;
      }
    },
    getTransform,
    setTransform(id, transform) {
      const body = bodies.get(id);
      if (!body) return;
      body.setTranslation({ x: transform.x, y: transform.y, z: transform.z }, true);
      body.setRotation({
        x: 0,
        y: Math.sin(transform.rotation / 2),
        z: 0,
        w: Math.cos(transform.rotation / 2),
      }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    },
    dispose() {
      world.free();
      bodies.clear();
    },
  };
}
