"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type StickState = { visible: boolean; x: number; y: number; dx: number; dy: number };

function addBox(
  scene: THREE.Scene,
  x: number, y: number, z: number,
  width: number, height: number, depth: number,
  material: THREE.Material,
  castShadow = true,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function createBuilding(
  scene: THREE.Scene,
  x: number,
  z: number,
  width: number,
  depth: number,
  floors: number,
  seed: number,
  materials: THREE.MeshStandardMaterial[],
  windowInstances: THREE.InstancedMesh,
  windowIndex: { value: number },
  buildingColliders: THREE.Box3[],
  facadeInstances: THREE.InstancedMesh,
  facadeIndex: { value: number },
  balconyInstances: THREE.InstancedMesh,
  balconyIndex: { value: number },
) {
  const height = floors * 3.15;
  const body = addBox(scene, x, height / 2, z, width, height, depth, materials[seed % materials.length]);
  buildingColliders.push(new THREE.Box3().setFromObject(body));

  const roof = addBox(scene, x, height + 0.12, z, width + 0.28, 0.24, depth + 0.28,
    new THREE.MeshStandardMaterial({ color: 0x4a4b4d, roughness: 0.9 }));
  roof.castShadow = false;

  // Shared instanced facade details add architectural variety without thousands of draw calls.
  const dummy = new THREE.Object3D();
  const addFacadeDetail = (mesh: THREE.InstancedMesh, counter: { value: number }, px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
    if (counter.value >= mesh.count) return;
    dummy.position.set(px, py, pz);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(counter.value++, dummy.matrix);
  };
  const frontFace = z + depth / 2 + 0.09;
  // Vertical corner pilasters and floor-level horizontal bands.
  for (const side of [-1, 1]) {
    addFacadeDetail(facadeInstances, facadeIndex, x + side * (width / 2 - 0.16), height / 2, frontFace, 0.18, height, 0.12);
  }
  for (let floor = 1; floor < floors; floor += 2) {
    addFacadeDetail(facadeInstances, facadeIndex, x, floor * 3.15, frontFace, width, 0.1, 0.13);
  }
  // Some buildings get shallow balconies on alternating floors.
  if (seed % 3 === 0) {
    const balconyFloors = Math.min(3, Math.max(1, floors - 2));
    for (let floor = 1; floor <= balconyFloors; floor++) {
      const balconyY = floor * 3.15 + 0.35;
      addFacadeDetail(balconyInstances, balconyIndex, x, balconyY, frontFace + 0.22, width * 0.72, 0.08, 0.48);
      addFacadeDetail(balconyInstances, balconyIndex, x, balconyY + 0.48, frontFace + 0.42, width * 0.72, 0.08, 0.08);
    }
  }
  // A small commercial canopy gives street-level blocks a storefront silhouette.
  if (seed % 4 === 0) {
    addFacadeDetail(balconyInstances, balconyIndex, x, 3.05, frontFace + 0.3, width * 0.78, 0.16, 0.62);
  }

  const frontZ = z + depth / 2 + 0.035;
  const backZ = z - depth / 2 - 0.035;
  const columns = Math.max(2, Math.floor(width / 1.65));
  const rows = Math.max(2, floors - 1);
  const windowDummy = new THREE.Object3D();
  const addWindow = (wx: number, wy: number, wz: number, rotationY: number) => {
    windowDummy.position.set(wx, wy, wz);
    windowDummy.rotation.set(0, rotationY, 0);
    windowDummy.updateMatrix();
    if (windowIndex.value < windowInstances.count) {
      windowInstances.setMatrixAt(windowIndex.value, windowDummy.matrix);
      windowIndex.value += 1;
    }
  };
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const wx = x - width / 2 + (col + 0.5) * width / columns;
      const wy = 2.05 + row * 3.15;
      if ((seed + row * 3 + col * 5) % 7 !== 0) {
        addWindow(wx, wy, frontZ, 0);
        addWindow(wx, wy, backZ, Math.PI);
      }
    }
  }

  const sideColumns = Math.max(2, Math.floor(depth / 2));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < sideColumns; col++) {
      const wz = z - depth / 2 + (col + 0.5) * depth / sideColumns;
      const wy = 2.05 + row * 3.15;
      addWindow(x - width / 2 - 0.035, wy, wz, -Math.PI / 2);
      addWindow(x + width / 2 + 0.035, wy, wz, Math.PI / 2);
    }
  }

  // Rooftop equipment gives each block a distinct silhouette.
  const unitCount = 1 + (seed % 3);
  for (let i = 0; i < unitCount; i++) {
    const unit = addBox(scene,
      x + (i - (unitCount - 1) / 2) * 1.6,
      height + 0.85,
      z - depth * 0.12,
      1.05, 1.35, 1.1,
      new THREE.MeshStandardMaterial({ color: 0x777a7b, roughness: 0.8 }));
    unit.castShadow = false;
  }
}

function createTree(scene: THREE.Scene, x: number, z: number, scale: number, trunkMat: THREE.Material, leafMat: THREE.Material) {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.23 * scale, 2.6 * scale, 7), trunkMat);
  trunk.position.y = 1.3 * scale;
  trunk.castShadow = true;
  tree.add(trunk);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35 * scale, 1), leafMat);
  crown.position.y = 3.0 * scale;
  crown.scale.set(1, 1.15, 1);
  crown.castShadow = true;
  tree.add(crown);
  scene.add(tree);
  return tree;
}

function createCar(scene: THREE.Scene, x: number, z: number, color: number, rotation = 0) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.32 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x273b49, metalness: 0.35, roughness: 0.18 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.95 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.62, 4.1), paint);
  chassis.position.y = 0.7;
  chassis.castShadow = true;
  group.add(chassis);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.72, 2.05), glass);
  cabin.position.set(0, 1.32, -0.15);
  cabin.castShadow = true;
  group.add(cabin);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.2, 14), rubber);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(sx * 1.02, 0.43, sz * 1.28);
    group.add(wheel);
  }
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffe5b0, emissive: 0xffb45c, emissiveIntensity: 1.4 });
  for (const sx of [-0.68, 0.68]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.06), lightMat);
    lamp.position.set(sx, 0.83, 2.08);
    group.add(lamp);
  }
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  scene.add(group);
  return group;
}

function createAvatar(scene: THREE.Scene) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xb87955, roughness: 0.85 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.9 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x263447, roughness: 0.95 });
  const shoes = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.9 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x211a18, roughness: 0.95 });
  const accent = new THREE.MeshStandardMaterial({ color: 0x557b91, roughness: 0.8 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.62, 4, 10), shirt);
  torso.position.y = 1.25;
  root.add(torso);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 6, 16), accent);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.57, 0.015);
  root.add(collar);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.34), shoes);
  belt.position.y = 0.91;
  root.add(belt);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 14), skin);
  head.position.y = 1.98;
  root.add(head);
  const hairstyle = new THREE.Mesh(new THREE.SphereGeometry(0.255, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  hairstyle.position.y = 2.08;
  root.add(hairstyle);

  const armPivots: THREE.Group[] = [];
  const forearmPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.39, 1.48, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.34, 3, 8), shirt);
    upper.position.y = -0.22;
    arm.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.46;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.29, 3, 8), shirt);
    forearm.position.y = -0.19;
    elbow.add(forearm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), skin);
    hand.position.y = -0.42;
    elbow.add(hand);
    arm.add(elbow);
    root.add(arm);
    armPivots.push(arm);
    forearmPivots.push(elbow);
  }

  const legPivots: THREE.Group[] = [];
  const kneePivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.17, 0.83, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.37, 3, 8), pants);
    thigh.position.y = -0.21;
    leg.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.43;
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.34, 3, 8), pants);
    calf.position.y = -0.19;
    knee.add(calf);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.38), shoes);
    shoe.position.set(0, -0.42, -0.09);
    knee.add(shoe);
    leg.add(knee);
    root.add(leg);
    legPivots.push(leg);
    kneePivots.push(knee);
  }

  // A compact daypack gives the silhouette more depth from the follow camera.
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.58, 0.2), accent);
  pack.position.set(0, 1.34, -0.31);
  root.add(pack);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  scene.add(root);
  return { root, torso, head, armPivots, forearmPivots, legPivots, kneePivots };
}
export default function WorldExperience() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState<StickState>({ visible: false, x: 0, y: 0, dx: 0, dy: 0 });
  const [sprinting, setSprinting] = useState(false);
  const inputRef = useRef({
    keys: {} as Record<string, boolean>,
    joystickX: 0,
    joystickY: 0,
    cameraYaw: 0,
    cameraPitch: 0.22,
    zoom: 8.5,
    touches: new Map<number, { x: number; y: number; role: "move" | "look" }>(),
    mouseLooking: false,
    sprinting: false,
    lastMouseX: 0,
    lastMouseY: 0,
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd99a79);
    const fog = new THREE.Fog(0xd99a79, 90, 290);
    scene.fog = fog;
    const camera = new THREE.PerspectiveCamera(65, mount.clientWidth / Math.max(1, mount.clientHeight), 0.1, 500);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    const isMobile = window.matchMedia("(max-width: 699px)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.1 : 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffe2c7, 0x48525b, 2.0);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffbd87, 3.4);
    sun.position.set(-75, 100, 55);
    sun.castShadow = true;
    sun.shadow.mapSize.set(isMobile ? 768 : 1536, isMobile ? 768 : 1536);
    sun.shadow.camera.left = -78;
    sun.shadow.camera.right = 78;
    sun.shadow.camera.top = 78;
    sun.shadow.camera.bottom = -78;
    sun.shadow.bias = -0.00015;
    scene.add(sun);
    const coolFill = new THREE.DirectionalLight(0x9dbbd7, 0.8);
    coolFill.position.set(65, 25, -80);
    scene.add(coolFill);

    // A slow, continuous day/night cycle keeps the city feeling alive.
    const skyColor = new THREE.Color(0xd99a79);
    const nightColor = new THREE.Color(0x111b2b);
    const dayColor = new THREE.Color(0x8db9d1);
    const sunsetColor = new THREE.Color(0xd98b70);
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(8, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd39a, fog: false }),
    );
    const moonOrb = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0xdce7f5, fog: false }),
    );
    scene.add(sunOrb, moonOrb);

    const groundMat = new THREE.MeshStandardMaterial({ color: 0x9b998d, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(620, 620), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    ground.receiveShadow = true;
    scene.add(ground);

    // A connected street grid makes the city explorable in every direction.
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x34383d, roughness: 0.96 });
    const pavement = new THREE.MeshStandardMaterial({ color: 0xb8aa98, roughness: 1 });
    const lanePaint = new THREE.MeshStandardMaterial({ color: 0xe5d2a6, emissive: 0x392a16, emissiveIntensity: 0.12 });
    for (let i = -6; i <= 6; i++) {
      const offset = i * 44;
      const roadX = new THREE.Mesh(new THREE.PlaneGeometry(15, 620), asphalt);
      roadX.rotation.x = -Math.PI / 2;
      roadX.position.set(offset, 0, 0);
      roadX.receiveShadow = true;
      scene.add(roadX);
      const roadZ = new THREE.Mesh(new THREE.PlaneGeometry(620, 15), asphalt);
      roadZ.rotation.x = -Math.PI / 2;
      roadZ.position.set(0, 0, offset);
      roadZ.receiveShadow = true;
      scene.add(roadZ);
      for (const side of [-1, 1]) {
        const curbX = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 620), pavement);
        curbX.rotation.x = -Math.PI / 2;
        curbX.position.set(offset + side * 9.1, 0.015, 0);
        scene.add(curbX);
        const curbZ = new THREE.Mesh(new THREE.PlaneGeometry(620, 2.8), pavement);
        curbZ.rotation.x = -Math.PI / 2;
        curbZ.position.set(0, 0.015, offset + side * 9.1);
        scene.add(curbZ);
      }
      for (let d = -290; d <= 290; d += 13) {
        const dashX = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 4.2), lanePaint);
        dashX.position.set(offset, 0.025, d);
        scene.add(dashX);
        const dashZ = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.025, 0.12), lanePaint);
        dashZ.position.set(d, 0.025, offset);
        scene.add(dashZ);
      }
    }

    const buildingMaterials = [
      new THREE.MeshStandardMaterial({ color: 0xb9aa98, roughness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: 0x858c91, roughness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: 0xd1b99f, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x777c7e, roughness: 0.84 }),
      new THREE.MeshStandardMaterial({ color: 0xa58e7e, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0xc2c0b5, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0x6e7c80, roughness: 0.78, metalness: 0.12 }),
    ];
    const windows = new THREE.MeshStandardMaterial({
      color: 0xffd8a4,
      emissive: 0xb56d36,
      emissiveIntensity: 0.22,
      roughness: 0.3,
      metalness: 0.12,
    });
    const windowInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 1.05, 0.07), windows, 70000);
    windowInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const windowIndex = { value: 0 };
    const facadeMaterial = new THREE.MeshStandardMaterial({ color: 0xd0c4b2, roughness: 0.82 });
    const balconyMaterial = new THREE.MeshStandardMaterial({ color: 0x454b50, metalness: 0.55, roughness: 0.48 });
    const facadeInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facadeMaterial, 18000);
    const balconyInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), balconyMaterial, 9000);
    facadeInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    balconyInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const facadeIndex = { value: 0 };
    const balconyIndex = { value: 0 };
    const buildingColliders: THREE.Box3[] = [];
    let seed = 1;
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        const cx = gx * 44;
        const cz = gz * 44;
        // Leave a generous green square and a small plaza near the starting area.
        const isPark = Math.abs(cx - 22) < 30 && Math.abs(cz + 22) < 30;
        if (isPark) continue;
        const positions = [
          [cx - 12, cz - 12], [cx + 12, cz - 12],
          [cx - 12, cz + 12], [cx + 12, cz + 12],
        ];
        for (const [bx, bz] of positions) {
          const width = 8 + (seed % 4) * 1.4;
          const depth = 8 + ((seed * 3) % 4) * 1.2;
          const floors = 3 + (seed % 8);
          createBuilding(scene, bx, bz, width, depth, floors, seed, buildingMaterials, windowInstances, windowIndex, buildingColliders, facadeInstances, facadeIndex, balconyInstances, balconyIndex);
          seed++;
        }
      }
    }

    // Bucket building colliders by city block so movement only tests nearby buildings.
    const colliderBuckets = new Map<string, THREE.Box3[]>();
    for (const collider of buildingColliders) {
      const center = collider.getCenter(new THREE.Vector3());
      const key = `${Math.round(center.x / 44)},${Math.round(center.z / 44)}`;
      const bucket = colliderBuckets.get(key);
      if (bucket) bucket.push(collider);
      else colliderBuckets.set(key, [collider]);
    }

    windowInstances.count = windowIndex.value;
    windowInstances.instanceMatrix.needsUpdate = true;
    windowInstances.computeBoundingSphere();
    facadeInstances.count = facadeIndex.value;
    facadeInstances.instanceMatrix.needsUpdate = true;
    facadeInstances.computeBoundingSphere();
    balconyInstances.count = balconyIndex.value;
    balconyInstances.instanceMatrix.needsUpdate = true;
    balconyInstances.computeBoundingSphere();
    scene.add(windowInstances, facadeInstances, balconyInstances);

    // Central park: grass, paths, trees, benches and a reflecting pond.
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x627b55, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(22, 0.025, -22);
    scene.add(grass);
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xc5b69d, roughness: 1 });
    for (const [x, z, w, d] of [[22, -22, 3, 40], [22, -22, 40, 3], [12, -12, 1.8, 1.8], [32, -32, 1.8, 1.8]] as number[][]) {
      const path = new THREE.Mesh(new THREE.PlaneGeometry(w, d), pathMat);
      path.rotation.x = -Math.PI / 2;
      path.position.set(x, 0.045, z);
      scene.add(path);
    }
    const pond = new THREE.Mesh(new THREE.CircleGeometry(5.5, 40), new THREE.MeshStandardMaterial({ color: 0x54808a, metalness: 0.25, roughness: 0.2 }));
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(30, 0.07, -30);
    scene.add(pond);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4534, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x405d43, roughness: 1 });
    const windTrees: THREE.Group[] = [];
    for (let i = 0; i < 30; i++) {
      const angle = (i / 30) * Math.PI * 2;
      const radius = 12 + (i % 3) * 2.3;
      windTrees.push(createTree(scene, 22 + Math.cos(angle) * radius, -22 + Math.sin(angle) * radius, 0.8 + (i % 4) * 0.12, trunkMat, leafMat));
    }

    // Street furniture and warm pools of light.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30363b, metalness: 0.7, roughness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffdba5, emissive: 0xffad5b, emissiveIntensity: 1.8 });
    for (let i = -5; i <= 5; i++) {
      for (const side of [-1, 1]) {
        const x = i * 44 + side * 11.2;
        for (let z = -220; z <= 220; z += 44) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 5.6, 8), poleMat);
          pole.position.set(x, 2.8, z);
          pole.castShadow = true;
          scene.add(pole);
          const arm = addBox(scene, x + side * 0.55, 5.45, z, 1.1, 0.09, 0.09, poleMat, false);
          arm.rotation.z = side * -0.06;
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.3), lampMat);
          lamp.position.set(x + side * 1.0, 5.35, z);
          scene.add(lamp);
        }
      }
    }

    // A few parked cars give the streets scale and life.
    createCar(scene, -3.8, 13, 0x9d3f35, 0);
    createCar(scene, 4.0, -31, 0x425e70, Math.PI);
    createCar(scene, 49, 3.5, 0xc1b9a7, Math.PI / 2);
    createCar(scene, -47, -8, 0x343b45, -Math.PI / 2);
    createCar(scene, 92, 48, 0x8b6b45, 0);

    // Low-density ambient traffic follows the long east-west avenue.
    const traffic = [
      createCar(scene, -210, -4.1, 0x547b91, Math.PI / 2),
      createCar(scene, -80, 4.1, 0xb6a28b, -Math.PI / 2),
      createCar(scene, 65, -4.1, 0x9b5145, Math.PI / 2),
      createCar(scene, 205, 4.1, 0x626c62, -Math.PI / 2),
    ];

    // A wide waterfront opens up the edge of the city.
    const water = new THREE.Mesh(new THREE.PlaneGeometry(620, 85), new THREE.MeshStandardMaterial({ color: 0x547f8d, roughness: 0.28, metalness: 0.15 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.12, -300);
    scene.add(water);
    const promenade = new THREE.Mesh(new THREE.PlaneGeometry(620, 12), pavement);
    promenade.rotation.x = -Math.PI / 2;
    promenade.position.set(0, 0.02, -250);
    scene.add(promenade);
    for (let x = -290; x <= 290; x += 9) {
      windTrees.push(createTree(scene, x, -242, 0.9, trunkMat, leafMat));
    }

    const avatar = createAvatar(scene);
    avatar.root.position.set(0, 0, 8);
    const clock = new THREE.Clock();
    let frame = 0;
    let walkPhase = 0;
    const desiredCamera = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const right = new THREE.Vector3();
    const move = new THREE.Vector3();
    const nextPosition = new THREE.Vector3();
    const playerBounds = new THREE.Box3();

    const resize = () => {
      const width = mount.clientWidth;
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 700 ? 1.1 : 1.5));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
      inputRef.current.keys[key] = true;
    };
    const onKeyUp = (event: KeyboardEvent) => { inputRef.current.keys[event.key.toLowerCase()] = false; };
    const onBlur = () => {
      inputRef.current.keys = {};
      inputRef.current.joystickX = 0;
      inputRef.current.joystickY = 0;
      inputRef.current.touches.clear();
      inputRef.current.mouseLooking = false;
      inputRef.current.sprinting = false;
      setSprinting(false);
      setStick((s) => ({ ...s, visible: false }));
    };

    const onPointerDown = (event: PointerEvent) => {
      const input = inputRef.current;
      if (event.pointerType === "mouse") {
        if (event.button !== 0) return;
        input.mouseLooking = true;
        input.lastMouseX = event.clientX;
        input.lastMouseY = event.clientY;
        renderer.domElement.setPointerCapture(event.pointerId);
        return;
      }
      event.preventDefault();
      const bounds = renderer.domElement.getBoundingClientRect();
      const isMovementSide = event.clientX < bounds.left + bounds.width * 0.5;
      const hasMovePointer = Array.from(input.touches.values()).some((touch) => touch.role === "move");
      if (isMovementSide && !hasMovePointer) {
        // PUBG/BGMI layout: movement stick is anchored at the lower-left.
        const stickCenterX = bounds.left + 88;
        const stickCenterY = bounds.bottom - 112;
        input.touches.set(event.pointerId, { x: stickCenterX, y: stickCenterY, role: "move" });
        input.joystickX = 0;
        input.joystickY = 0;
        setStick({ visible: true, x: stickCenterX, y: stickCenterY, dx: 0, dy: 0 });
      } else {
        // The right half is a dedicated look zone and works with one finger.
        input.touches.set(event.pointerId, { x: event.clientX, y: event.clientY, role: "look" });
      }
      renderer.domElement.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent) => {
      const input = inputRef.current;
      if (event.pointerType === "mouse" && input.mouseLooking) {
        const dx = event.clientX - input.lastMouseX;
        const dy = event.clientY - input.lastMouseY;
        input.lastMouseX = event.clientX;
        input.lastMouseY = event.clientY;
        input.cameraYaw -= dx * 0.007;
        input.cameraPitch = THREE.MathUtils.clamp(input.cameraPitch + dy * 0.005, -0.18, 0.78);
        return;
      }
      const touch = input.touches.get(event.pointerId);
      if (!touch) return;
      event.preventDefault();
      if (touch.role === "move") {
        const dx = event.clientX - touch.x;
        const dy = event.clientY - touch.y;
        const radius = 52;
        const length = Math.hypot(dx, dy);
        const scale = length > radius ? radius / length : 1;
        const clampedX = dx * scale;
        const clampedY = dy * scale;
        input.joystickX = clampedX / radius;
        input.joystickY = clampedY / radius;
        setStick((s) => ({ ...s, dx: clampedX, dy: clampedY }));
      } else {
        const dx = event.clientX - touch.x;
        const dy = event.clientY - touch.y;
        input.cameraYaw -= dx * 0.007;
        input.cameraPitch = THREE.MathUtils.clamp(input.cameraPitch + dy * 0.005, -0.18, 0.78);
        input.touches.set(event.pointerId, { ...touch, x: event.clientX, y: event.clientY });
      }
    };

    const endPointer = (event: PointerEvent) => {
      const input = inputRef.current;
      if (event.pointerType === "mouse") {
        input.mouseLooking = false;
        return;
      }
      const touch = input.touches.get(event.pointerId);
      if (touch?.role === "move") {
        input.joystickX = 0;
        input.joystickY = 0;
        setStick((s) => ({ ...s, visible: false, dx: 0, dy: 0 }));
      }
      input.touches.delete(event.pointerId);
    };

    const onWheel = (event: WheelEvent) => {
      inputRef.current.zoom = THREE.MathUtils.clamp(inputRef.current.zoom + event.deltaY * 0.008, 5.5, 15);
    };

    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
    canvas.addEventListener("pointermove", onPointerMove, { passive: false });
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
    canvas.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    const waterMaterial = water.material as THREE.MeshStandardMaterial;
    const cloudHighlight = new THREE.Color(0xffffff);

    // Distant soft cloud clusters add depth without casting expensive shadows.
    const cloudGeometry = new THREE.SphereGeometry(1, 8, 6);
    const cloudMaterial = new THREE.MeshStandardMaterial({
      color: 0xf0d9c8, roughness: 1, transparent: true, opacity: 0.34,
      depthWrite: false,
    });
    const clouds: THREE.Group[] = [];
    for (let i = 0; i < 12; i++) {
      const cloud = new THREE.Group();
      const width = 7 + (i % 4) * 2.5;
      for (let part = 0; part < 4; part++) {
        const puff = new THREE.Mesh(cloudGeometry, cloudMaterial);
        puff.position.set((part - 1.5) * width * 0.34, Math.sin(part * 2.1 + i) * 1.1, Math.cos(part * 1.7) * 2);
        puff.scale.set(width * (0.34 + (part % 2) * 0.12), 1.6 + (part % 3) * 0.45, 2.8);
        cloud.add(puff);
      }
      cloud.position.set(-260 + (i * 97) % 520, 48 + (i % 3) * 9, -230 + (i * 61) % 460);
      scene.add(cloud);
      clouds.push(cloud);
    }

    // A small cloud of ambient motes follows the player; positions are recycled in-place.
    const moteCount = 220;
    const motePositions = new Float32Array(moteCount * 3);
    const moteDrift = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 34;
      motePositions[i * 3 + 1] = Math.random() * 12 + 1;
      motePositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
      moteDrift[i] = 0.25 + Math.random() * 0.55;
    }
    const moteGeometry = new THREE.BufferGeometry();
    moteGeometry.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    const moteMaterial = new THREE.PointsMaterial({
      color: 0xffd8ad, size: 0.12, transparent: true, opacity: 0.28,
      depthWrite: false, sizeAttenuation: true,
    });
    const motes = new THREE.Points(moteGeometry, moteMaterial);
    motes.frustumCulled = false;
    scene.add(motes);
    let pageVisible = !document.hidden;
    const animate = () => {
      if (!pageVisible) return;
      frame = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.04);
      const elapsed = clock.elapsedTime;
      clouds.forEach((cloud, index) => {
        cloud.position.x += delta * (0.7 + (index % 3) * 0.18);
        if (cloud.position.x > 330) cloud.position.x = -330;
      });
      const moteAttribute = moteGeometry.getAttribute("position") as THREE.BufferAttribute;
      const positions = moteAttribute.array as Float32Array;
      for (let i = 0; i < moteCount; i++) {
        const offset = i * 3;
        positions[offset + 1] += delta * moteDrift[i];
        positions[offset] += Math.sin(elapsed * 0.35 + i) * delta * 0.12;
        if (positions[offset + 1] > 13) {
          positions[offset] = (Math.random() - 0.5) * 34;
          positions[offset + 1] = 0.8;
          positions[offset + 2] = (Math.random() - 0.5) * 34;
        }
      }
      moteAttribute.needsUpdate = true;
      motes.position.set(avatar.root.position.x, 0, avatar.root.position.z);
      // Gentle wind keeps foliage alive without adding extra lights or draw calls.
      windTrees.forEach((tree, index) => {
        tree.rotation.z = Math.sin(elapsed * 0.72 + index * 0.61) * 0.018;
        tree.rotation.x = Math.cos(elapsed * 0.58 + index * 0.47) * 0.012;
      });
      // Traffic loops through the avenue in opposite directions.
      traffic.forEach((car, index) => {
        const direction = index % 2 === 0 ? 1 : -1;
        car.position.x += direction * delta * (index % 2 === 0 ? 5.2 : 4.4);
        if (car.position.x > 315) car.position.x = -315;
        if (car.position.x < -315) car.position.x = 315;
      });
      water.position.y = -0.12 + Math.sin(elapsed * 0.7) * 0.025;
      waterMaterial.roughness = 0.25 + (Math.sin(elapsed * 0.45) + 1) * 0.035;
      const input = inputRef.current;
      const keys = input.keys;
      const keyForward = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
      const keySide = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      const forwardInput = THREE.MathUtils.clamp(keyForward - input.joystickY, -1, 1);
      const sideInput = THREE.MathUtils.clamp(keySide + input.joystickX, -1, 1);
      const moving = Math.abs(forwardInput) > 0.04 || Math.abs(sideInput) > 0.04;

      // Movement is relative to the camera's current heading, not the world's fixed axes.
      direction.set(-Math.sin(input.cameraYaw), 0, -Math.cos(input.cameraYaw));
      right.set(Math.cos(input.cameraYaw), 0, -Math.sin(input.cameraYaw));
      move.set(0, 0, 0)
        .addScaledVector(direction, forwardInput)
        .addScaledVector(right, sideInput);
      if (move.lengthSq() > 1) move.normalize();

      if (moving) {
        const speed = keys.shift || input.sprinting ? 11.5 : 7.2;
        nextPosition.copy(avatar.root.position).addScaledVector(move, speed * delta);
        nextPosition.x = THREE.MathUtils.clamp(nextPosition.x, -285, 285);
        nextPosition.z = THREE.MathUtils.clamp(nextPosition.z, -280, 285);
        const collidesAt = (x: number, z: number) => {
          playerBounds.min.set(x - 0.42, 0.05, z - 0.42);
          playerBounds.max.set(x + 0.42, 2.15, z + 0.42);
          const blockX = Math.round(x / 44);
          const blockZ = Math.round(z / 44);
          for (let gx = blockX - 1; gx <= blockX + 1; gx++) {
            for (let gz = blockZ - 1; gz <= blockZ + 1; gz++) {
              const nearby = colliderBuckets.get(`${gx},${gz}`);
              if (!nearby) continue;
              for (const collider of nearby) {
                if (collider.intersectsBox(playerBounds)) return true;
              }
            }
          }
          return false;
        };
        // Resolve each axis independently so the player can slide along walls.
        if (!collidesAt(nextPosition.x, avatar.root.position.z)) avatar.root.position.x = nextPosition.x;
        if (!collidesAt(avatar.root.position.x, nextPosition.z)) avatar.root.position.z = nextPosition.z;
        const facing = Math.atan2(-move.x, -move.z);
        avatar.root.rotation.y = THREE.MathUtils.damp(avatar.root.rotation.y, facing, 12, delta);
        walkPhase += delta * (keys.shift || input.sprinting ? 15 : 10);
      }

      const stride = moving ? Math.sin(walkPhase) : 0;
      const oppositeStride = moving ? Math.sin(walkPhase + Math.PI) : 0;
      avatar.legPivots[0].rotation.x = moving ? stride * 0.58 : THREE.MathUtils.damp(avatar.legPivots[0].rotation.x, 0, 8, delta);
      avatar.legPivots[1].rotation.x = moving ? oppositeStride * 0.58 : THREE.MathUtils.damp(avatar.legPivots[1].rotation.x, 0, 8, delta);
      avatar.kneePivots[0].rotation.x = moving ? Math.max(0, -stride) * (input.sprinting ? 0.82 : 0.5) : THREE.MathUtils.damp(avatar.kneePivots[0].rotation.x, 0, 8, delta);
      avatar.kneePivots[1].rotation.x = moving ? Math.max(0, -oppositeStride) * (input.sprinting ? 0.82 : 0.5) : THREE.MathUtils.damp(avatar.kneePivots[1].rotation.x, 0, 8, delta);
      avatar.armPivots[0].rotation.x = moving ? oppositeStride * (input.sprinting ? 0.52 : 0.38) : THREE.MathUtils.damp(avatar.armPivots[0].rotation.x, 0, 8, delta);
      avatar.armPivots[1].rotation.x = moving ? stride * (input.sprinting ? 0.52 : 0.38) : THREE.MathUtils.damp(avatar.armPivots[1].rotation.x, 0, 8, delta);
      avatar.forearmPivots[0].rotation.x = moving ? -0.18 - Math.max(0, stride) * 0.24 : THREE.MathUtils.damp(avatar.forearmPivots[0].rotation.x, 0, 8, delta);
      avatar.forearmPivots[1].rotation.x = moving ? -0.18 - Math.max(0, oppositeStride) * 0.24 : THREE.MathUtils.damp(avatar.forearmPivots[1].rotation.x, 0, 8, delta);
      avatar.torso.rotation.x = moving ? (input.sprinting ? -0.12 : -0.035) : THREE.MathUtils.damp(avatar.torso.rotation.x, 0, 5, delta);
      avatar.head.rotation.z = moving ? Math.sin(walkPhase * 0.5) * 0.025 : THREE.MathUtils.damp(avatar.head.rotation.z, 0, 5, delta);
      avatar.root.position.y = moving ? Math.abs(Math.sin(walkPhase * 2)) * (input.sprinting ? 0.055 : 0.035) : 0;

      const horizontal = Math.cos(input.cameraPitch) * input.zoom;
      desiredCamera.set(
        avatar.root.position.x + Math.sin(input.cameraYaw) * horizontal,
        avatar.root.position.y + 1.6 + Math.sin(input.cameraPitch) * input.zoom + 1.2,
        avatar.root.position.z + Math.cos(input.cameraYaw) * horizontal,
      );
      camera.position.lerp(desiredCamera, 1 - Math.exp(-7 * delta));
      lookTarget.set(avatar.root.position.x, avatar.root.position.y + 1.5, avatar.root.position.z);
      camera.lookAt(lookTarget);

      // One complete cycle takes four minutes: warm sunrise, daylight, sunset and night.
      const cycle = (clock.elapsedTime / 240) * Math.PI * 2 + 0.85;
      const sunHeight = Math.sin(cycle);
      const daylight = THREE.MathUtils.clamp((sunHeight + 0.12) / 0.72, 0.035, 1);
      const sunsetBlend = 1 - THREE.MathUtils.clamp(Math.abs(sunHeight - 0.06) / 0.34, 0, 1);
      skyColor.copy(nightColor).lerp(dayColor, daylight).lerp(sunsetColor, sunsetBlend * 0.58);
      scene.background = skyColor;
      fog.color.copy(skyColor);
      fog.near = 65 + daylight * 25;
      fog.far = 205 + daylight * 85;
      sun.position.set(Math.cos(cycle) * 145, sunHeight * 125 + 8, 55);
      sun.intensity = 0.18 + daylight * 3.25;
      sun.color.setRGB(
        THREE.MathUtils.lerp(0.58, 1, daylight),
        THREE.MathUtils.lerp(0.68, 0.78, daylight),
        THREE.MathUtils.lerp(0.9, 0.62, daylight),
      );
      hemi.intensity = 0.32 + daylight * 1.72;
      cloudMaterial.color.copy(skyColor).lerp(cloudHighlight, 0.35);
      cloudMaterial.opacity = 0.12 + daylight * 0.25;
      moteMaterial.opacity = 0.12 + daylight * 0.22;
      moteMaterial.color.setHex(daylight > 0.35 ? 0xffd8ad : 0xa8c8ed);
      coolFill.intensity = 0.22 + (1 - daylight) * 0.7;
      windows.emissiveIntensity = 0.18 + (1 - daylight) * 1.55;
      lampMat.emissiveIntensity = 0.25 + (1 - daylight) * 2.6;
      sunOrb.position.set(Math.cos(cycle) * 230, sunHeight * 175 + 22, -115);
      sunOrb.visible = sunHeight > -0.08;
      moonOrb.position.set(-Math.cos(cycle) * 220, -sunHeight * 165 + 22, -120);
      moonOrb.visible = sunHeight < 0.08;
      renderer.render(scene, camera);
    };
    const onVisibilityChange = () => {
      pageVisible = !document.hidden;
      if (!pageVisible) {
        cancelAnimationFrame(frame);
      } else {
        // Reset the frame delta after a background pause to avoid a movement jump.
        clock.getDelta();
        frame = requestAnimationFrame(animate);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    animate();

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endPointer);
      canvas.removeEventListener("pointercancel", endPointer);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      const disposedGeometries = new Set<THREE.BufferGeometry>();
      const disposedMaterials = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (!disposedGeometries.has(obj.geometry)) {
            disposedGeometries.add(obj.geometry);
            obj.geometry.dispose();
          }
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
          materials.forEach((material) => {
            if (!disposedMaterials.has(material)) {
              disposedMaterials.add(material);
              material.dispose();
            }
          });
        }
      });
      renderer.dispose();
      if (mount.contains(canvas)) mount.removeChild(canvas);
    };
  }, []);

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#171d25]">
      <div ref={mountRef} className="absolute inset-0 touch-none" aria-label="Free-roam 3D city" />
      <div className="pointer-events-none fixed bottom-12 left-6 z-10 h-[128px] w-[128px] rounded-full border border-white/30 bg-black/20 shadow-[0_8px_32px_rgba(0,0,0,0.28)] backdrop-blur-md md:hidden">
        <div className="absolute inset-[13px] rounded-full border border-white/15" />
        <div className="absolute left-1/2 top-1/2 h-[54px] w-[54px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-white/60 shadow-lg"
          style={{ transform: "translate(calc(-50% + " + stick.dx + "px), calc(-50% + " + stick.dy + "px))" }}
        />
      </div>
      <button
        type="button"
        aria-label="Hold to sprint"
        className="fixed bottom-[4.5rem] right-8 z-20 flex h-[68px] w-[68px] touch-none items-center justify-center rounded-full border border-white/40 bg-black/35 text-white shadow-[0_8px_28px_rgba(0,0,0,0.3)] backdrop-blur-md transition-transform active:scale-95 md:hidden"
        style={{ backgroundColor: sprinting ? "rgba(255,190,120,0.72)" : "rgba(0,0,0,0.35)" }}
        onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); inputRef.current.sprinting = true; setSprinting(true); }}
        onPointerUp={() => { inputRef.current.sprinting = false; setSprinting(false); }}
        onPointerCancel={() => { inputRef.current.sprinting = false; setSprinting(false); }}
      >
        <svg viewBox="0 0 24 24" className="h-8 w-8 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 2 4.5 13h6l-.5 9L19.5 10h-6z" />
        </svg>
      </button>
    </main>
  );
}
