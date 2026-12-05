"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createRapierCharacterPhysics, type RapierCharacterPhysics } from "./physics/RapierCharacterPhysics";
import { createWorldAudio, type WorldAudio, type WorldMusicTrack } from "./WorldAudio";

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

function createFacadeTextures(seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) return {};
  let state = seed >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const base = 116 + Math.floor(random() * 90);
  ctx.fillStyle = `rgb(${base}, ${base}, ${base})`;
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) {
    const shade = random() > 0.5 ? 255 : 24;
    const alpha = 0.025 + random() * 0.075;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${alpha})`;
    const w = 1 + random() * 4;
    const h = 1 + random() * 5;
    ctx.fillRect(random() * 1024, random() * 256, w, h);
  }
  // Subtle vertical plaster/concrete variation, visible up close without looking noisy.
  for (let i = 0; i < 60; i++) {
    const x = random() * 256;
    const width = 1 + random() * 3;
    ctx.fillStyle = `rgba(20, 24, 28, ${0.018 + random() * 0.035})`;
    ctx.fillRect(x, 0, width, 256);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.8, 2.8);
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(canvas);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.copy(map.repeat);
  bump.anisotropy = 8;
  return { map, bumpMap: bump, bumpScale: 0.045 };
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
  windowFrameInstances: THREE.InstancedMesh,
  windowFrameIndex: { value: number },
  buildingColliders: THREE.Box3[],
  facadeInstances: THREE.InstancedMesh,
  facadeIndex: { value: number },
  balconyInstances: THREE.InstancedMesh,
  balconyIndex: { value: number },
  rooftopUnits: THREE.InstancedMesh,
  rooftopUnitIndex: { value: number },
  rooftopVents: THREE.InstancedMesh,
  rooftopVentIndex: { value: number },
  rooftopTanks: THREE.InstancedMesh,
  rooftopTankIndex: { value: number },
  solarPanels: THREE.InstancedMesh,
  solarPanelIndex: { value: number },
  storefrontGlass: THREE.InstancedMesh,
  storefrontGlassIndex: { value: number },
  storefrontSigns: THREE.InstancedMesh,
  storefrontSignIndex: { value: number },
  roofParapets: THREE.InstancedMesh,
  roofParapetIndex: { value: number },
) {
  const height = floors * 3.15;
  const wall = 0.62;
  const doorWidth = Math.min(2.2, width * 0.3);
  const doorHeight = 2.65;
  const wallMaterial = materials[seed % materials.length];
  const wallGeometries: THREE.BufferGeometry[] = [];
  const addWall = (px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
    const geometry = new THREE.BoxGeometry(sx, sy, sz);
    geometry.translate(px, py, pz);
    wallGeometries.push(geometry);
    buildingColliders.push(new THREE.Box3(
      new THREE.Vector3(px - sx / 2, py - sy / 2, pz - sz / 2),
      new THREE.Vector3(px + sx / 2, py + sy / 2, pz + sz / 2),
    ));
  };
  // Build a hollow shell with a real ground-floor entrance instead of a solid block.
  addWall(x - width / 2 + wall / 2, height / 2, z, wall, height, depth);
  addWall(x + width / 2 - wall / 2, height / 2, z, wall, height, depth);
  addWall(x, height / 2, z - depth / 2 + wall / 2, width, height, wall);
  const frontWidth = (width - doorWidth) / 2;
  addWall(x - doorWidth / 2 - frontWidth / 2, height / 2, z + depth / 2 - wall / 2, frontWidth, height, wall);
  addWall(x + doorWidth / 2 + frontWidth / 2, height / 2, z + depth / 2 - wall / 2, frontWidth, height, wall);
  if (height > doorHeight) addWall(x, doorHeight + (height - doorHeight) / 2, z + depth / 2 - wall / 2, doorWidth, height - doorHeight, wall);
  // The ground plane already provides the interior floor. Merge the shell and roof
  // into one static mesh per building to avoid thousands of individual draw calls.
  const roofGeometry = new THREE.BoxGeometry(width + 0.28, 0.24, depth + 0.28);
  roofGeometry.translate(x, height + 0.12, z);
  wallGeometries.push(roofGeometry);
  const mergedShell = mergeGeometries(wallGeometries, false);
  wallGeometries.forEach((geometry) => geometry.dispose());
  if (mergedShell) {
    mergedShell.computeBoundingSphere();
    const shell = new THREE.Mesh(mergedShell, wallMaterial);
    shell.castShadow = true;
    shell.receiveShadow = true;
    scene.add(shell);
  }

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
    addFacadeDetail(facadeInstances, facadeIndex, x, 2.55, frontFace + 0.12, width * 0.62, 0.48, 0.12);
    addFacadeDetail(balconyInstances, balconyIndex, x, 2.18, frontFace + 0.2, width * 0.68, 0.07, 0.18);
  }

  // Street-level glazing makes entrances read as doors rather than empty holes.
  if (storefrontGlassIndex.value < storefrontGlass.count) {
    const door = new THREE.Object3D();
    door.position.set(x, 1.18, z + depth / 2 + 0.055);
    door.scale.set(doorWidth * 0.88, 2.32, 1);
    door.updateMatrix();
    storefrontGlass.setMatrixAt(storefrontGlassIndex.value++, door.matrix);
  }
  // Selected ground floors become recognisable shops with a coloured sign fascia.
  if (seed % 4 === 0 && storefrontSignIndex.value < storefrontSigns.count) {
    const sign = new THREE.Object3D();
    sign.position.set(x, 2.78, z + depth / 2 + 0.16);
    sign.scale.set(width * 0.7, 0.42, 0.12);
    sign.updateMatrix();
    storefrontSigns.setMatrixAt(storefrontSignIndex.value, sign.matrix);
    const signColors = [0x315c61, 0x784b3c, 0x465a78, 0x80613c];
    storefrontSigns.setColorAt(storefrontSignIndex.value, new THREE.Color(signColors[seed % signColors.length]));
    storefrontSignIndex.value += 1;
  }

  const frontZ = z + depth / 2 + 0.035;
  const backZ = z - depth / 2 - 0.035;
  const columns = Math.max(2, Math.floor(width / 1.65));
  const rows = Math.max(2, floors - 1);
  const windowDummy = new THREE.Object3D();
  const addWindow = (wx: number, wy: number, wz: number, rotationY: number) => {
    const normalX = Math.sin(rotationY);
    const normalZ = Math.cos(rotationY);
    windowDummy.position.set(wx, wy, wz);
    windowDummy.rotation.set(0, rotationY, 0);
    windowDummy.scale.set(1, 1, 1);
    windowDummy.updateMatrix();
    if (windowFrameIndex.value < windowFrameInstances.count) {
      windowFrameInstances.setMatrixAt(windowFrameIndex.value, windowDummy.matrix);
      windowFrameIndex.value += 1;
    }
    windowDummy.position.set(wx + normalX * 0.065, wy, wz + normalZ * 0.065);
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
        if (!(row === 0 && Math.abs(wx - x) < doorWidth / 2 + 0.35)) addWindow(wx, wy, frontZ, 0);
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

  // Furnish a small, curated set of ground floors so entrances reveal usable spaces
  // without turning every building into hundreds of extra draw calls.
  if (seed % 17 === 0) {
    const interior = new THREE.Group();
    interior.position.set(x, 0, z);
    const floorMat = new THREE.MeshStandardMaterial({ color: seed % 34 === 0 ? 0x766b5a : 0x777d7b, roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ color: seed % 34 === 0 ? 0x765037 : 0x665344, roughness: 0.76 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x343b3d, roughness: 0.82 });
    const fabricMat = new THREE.MeshStandardMaterial({ color: seed % 34 === 0 ? 0x526e67 : 0x596579, roughness: 0.96 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe5b5, emissive: 0xffc978, emissiveIntensity: 1.1, roughness: 0.55 });
    const addProp = (geometry: THREE.BufferGeometry, material: THREE.Material, px: number, py: number, pz: number, sx = 1, sy = 1, sz = 1, collider = false) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(px, py, pz);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      interior.add(mesh);
      if (collider) {
        const bounds = new THREE.Box3().setFromObject(mesh);
        buildingColliders.push(bounds);
      }
      return mesh;
    };
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const roundedBox = new RoundedBoxGeometry(1, 1, 1, 3, 0.08);
    // A tiled/rugged floor zone and a warm ceiling fixture make the room legible from outside.
    addProp(unitBox, floorMat, 0, 0.025, -0.12, width - 1.35, 0.035, depth - 1.35);
    addProp(roundedBox, lampMat, 0, 2.82, -0.35, Math.min(2.2, width * 0.28), 0.07, 0.42);
    // Reception counter / shop desk sits at the rear, leaving a clear route from the doorway.
    addProp(roundedBox, woodMat, 0, 0.58, -depth * 0.27, Math.min(3.1, width * 0.48), 1.08, 0.62, true);
    addProp(unitBox, darkMat, 0, 1.14, -depth * 0.27, Math.min(3.25, width * 0.5), 0.08, 0.68);
    // Side shelving and storage.
    for (const side of [-1, 1]) {
      addProp(roundedBox, darkMat, side * (width * 0.34), 0.88, -depth * 0.12, 0.42, 1.72, Math.min(2.35, depth * 0.3), true);
      for (let shelf = 0; shelf < 3; shelf++) {
        addProp(unitBox, woodMat, side * (width * 0.34), 0.48 + shelf * 0.43, -depth * 0.12, 0.48, 0.055, Math.min(2.4, depth * 0.31));
      }
    }
    // A compact seating area, offset from the entrance so it does not obstruct access.
    addProp(roundedBox, woodMat, -width * 0.18, 0.48, depth * 0.12, 1.05, 0.12, 0.82);
    for (const side of [-1, 1]) {
      addProp(roundedBox, fabricMat, -width * 0.18 + side * 0.72, 0.42, depth * 0.12, 0.48, 0.12, 0.48);
      addProp(unitBox, darkMat, -width * 0.18 + side * 0.72, 0.2, depth * 0.12, 0.07, 0.4, 0.07);
    }
    scene.add(interior);
    // Reuse the primitive geometries across all props within this furnished interior.
  }

  // Rooftop equipment gives the skyline a lived-in silhouette. Shared instances
  // keep the extra detail inexpensive even across the full procedural city.
  const roofY = height + 0.27;
  const parapetY = height + 0.49;
  const parapetThickness = 0.2;
  const parapetHeight = 0.48;
  const setParapet = (px: number, pz: number, sx: number, sz: number) => {
    if (roofParapetIndex.value >= roofParapets.count) return;
    const parapet = new THREE.Object3D();
    parapet.position.set(px, parapetY, pz);
    parapet.scale.set(sx, parapetHeight, sz);
    parapet.updateMatrix();
    roofParapets.setMatrixAt(roofParapetIndex.value++, parapet.matrix);
  };
  setParapet(x, z - depth / 2, width + 0.12, parapetThickness);
  setParapet(x, z + depth / 2, width + 0.12, parapetThickness);
  setParapet(x - width / 2, z, parapetThickness, depth + 0.12);
  setParapet(x + width / 2, z, parapetThickness, depth + 0.12);
  const setRoofInstance = (mesh: THREE.InstancedMesh, counter: { value: number }, px: number, py: number, pz: number, sx = 1, sy = 1, sz = 1, tilt = 0) => {
    if (counter.value >= mesh.count) return;
    const roofDummy = new THREE.Object3D();
    roofDummy.position.set(px, py, pz);
    roofDummy.rotation.set(tilt, 0, 0);
    roofDummy.scale.set(sx, sy, sz);
    roofDummy.updateMatrix();
    mesh.setMatrixAt(counter.value++, roofDummy.matrix);
  };
  if (seed % 2 === 0) {
    const offsetX = width * 0.25;
    const offsetZ = depth * 0.22;
    for (const side of [-1, 1]) {
      setRoofInstance(rooftopUnits, rooftopUnitIndex, x + side * offsetX, roofY + 0.34, z - offsetZ, 1.15, 0.68, 0.88);
      setRoofInstance(rooftopVents, rooftopVentIndex, x + side * offsetX, roofY + 0.7, z - offsetZ, 0.34, 0.035, 0.34);
    }
  }
  if (seed % 7 === 0) {
    setRoofInstance(rooftopTanks, rooftopTankIndex, x + width * 0.24, roofY + 0.78, z + depth * 0.2, 0.72, 1.55, 0.72);
  }
  if (seed % 5 === 0) {
    const panelCount = seed % 10 === 0 ? 2 : 1;
    for (let panel = 0; panel < panelCount; panel++) {
      setRoofInstance(solarPanels, solarPanelIndex, x - width * 0.2 + panel * 1.55, roofY + 0.2, z + depth * 0.2, 1.28, 0.09, 1.05, -0.16);
    }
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
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.42, roughness: 0.24, clearcoat: 0.72, clearcoatRoughness: 0.2 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x20272c, metalness: 0.35, roughness: 0.42 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x263d4a, metalness: 0.08, roughness: 0.14, transmission: 0.04, transparent: true, opacity: 0.96, clearcoat: 1, clearcoatRoughness: 0.08 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111416, roughness: 0.94 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xaeb9bd, metalness: 0.82, roughness: 0.24 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(2.12, 0.58, 4.35, 4, 0.16), paint);
  body.position.y = 0.72; body.castShadow = true; body.receiveShadow = true; group.add(body);
  const lower = new THREE.Mesh(new RoundedBoxGeometry(2.08, 0.22, 4.18, 3, 0.08), trim);
  lower.position.y = 0.48; group.add(lower);
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.82, 2.28, 5, 0.18), glass);
  cabin.position.set(0, 1.34, -0.28); cabin.castShadow = true; group.add(cabin);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.12, 1.7, 4, 0.07), paint);
  roof.position.set(0, 1.79, -0.34); group.add(roof);
  const wheels: THREE.Group[] = [];
  const frontWheels: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const sill = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.16, 2.9, 2, 0.05));
    sill.material = trim; sill.position.set(side * 1.02, 0.55, -0.05); group.add(sill);
    for (const end of [-1, 1]) {
      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.24, 24), rubber);
      tire.rotation.z = Math.PI / 2; wheel.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.255, 20), alloy);
      rim.rotation.z = Math.PI / 2; wheel.add(rim);
      wheel.position.set(side * 1.06, 0.43, end * 1.34); group.add(wheel);
      wheels.push(wheel);
      if (end === 1) frontWheels.push(wheel);
    }
  }
  const headlight = new THREE.MeshStandardMaterial({ color: 0xfff1d4, emissive: 0xffd28a, emissiveIntensity: 2.2 });
  const tailLight = new THREE.MeshStandardMaterial({ color: 0x8f1f20, emissive: 0xff1717, emissiveIntensity: 1.1 });
  for (const side of [-1, 1]) {
    const front = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.16, 0.07, 3, 0.035), headlight);
    front.position.set(side * 0.68, 0.82, 2.17); group.add(front);
    const rear = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.16, 0.07, 3, 0.035), tailLight);
    rear.position.set(side * 0.68, 0.82, -2.17); rear.rotation.y = Math.PI; group.add(rear);
  }
  const bumper = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.18, 0.18, 3, 0.06), trim);
  bumper.position.set(0, 0.48, 2.18); group.add(bumper);
  // Small exterior details give each vehicle a more believable road-going silhouette.
  const grille = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.16, 0.035, 3, 0.025), alloy);
  grille.position.set(0, 0.66, 2.205); group.add(grille);
  const frontPlate = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.095, 0.025, 2, 0.012), new THREE.MeshStandardMaterial({ color: 0xd9dedb, roughness: 0.72 }));
  frontPlate.position.set(0, 0.48, 2.28); group.add(frontPlate);
  const rearPlate = frontPlate.clone(); rearPlate.position.set(0, 0.48, -2.205); rearPlate.rotation.y = Math.PI; group.add(rearPlate);
  for (const side of [-1, 1]) {
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.2), trim);
    mirrorStem.position.set(side * 0.91, 1.32, 0.58); group.add(mirrorStem);
    const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.13, 0.16, 3, 0.045), glass);
    mirror.position.set(side * 1.02, 1.38, 0.58); group.add(mirror);
    const handle = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.045, 0.035, 2, 0.012), alloy);
    handle.position.set(side * 1.075, 0.98, 0.22); group.add(handle);
    const indicator = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.055, 0.035, 2, 0.012), headlight);
    indicator.position.set(side * 0.94, 0.82, 2.13); group.add(indicator);
  }
  // Keep the render model separate from the transform used by the vehicle
  // controller. Position and yaw are applied only to this outer root, so every
  // body panel, light, wheel and trim piece follows the same vehicle transform.
  const vehicleRoot = new THREE.Group();
  vehicleRoot.name = "DriveableVehicleRoot";
  group.name = "VehicleVisualModel";
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  vehicleRoot.add(group);
  vehicleRoot.userData.wheels = wheels;
  vehicleRoot.userData.frontWheels = frontWheels;
  vehicleRoot.position.set(x, 0, z);
  vehicleRoot.rotation.y = rotation;
  scene.add(vehicleRoot);
  return vehicleRoot;
}
function createAvatar(scene: THREE.Scene) {
 const root=new THREE.Group(),skin=new THREE.MeshStandardMaterial({color:0xa96f52,roughness:.82}),skinLight=new THREE.MeshStandardMaterial({color:0xc58a6b,roughness:.8}),tee=new THREE.MeshStandardMaterial({color:0x477b83,roughness:.94}),teeDark=new THREE.MeshStandardMaterial({color:0x345f68,roughness:.94}),jeans=new THREE.MeshStandardMaterial({color:0x293e59,roughness:.96}),seam=new THREE.MeshStandardMaterial({color:0x52677d,roughness:.96}),shoes=new THREE.MeshStandardMaterial({color:0xe3dfd5,roughness:.92}),sole=new THREE.MeshStandardMaterial({color:0x34383a,roughness:.95}),hair=new THREE.MeshStandardMaterial({color:0x211a17,roughness:.96}),eyes=new THREE.MeshStandardMaterial({color:0x211713}),gear=new THREE.MeshStandardMaterial({color:0x252f36,roughness:.9}),gearTrim=new THREE.MeshStandardMaterial({color:0x68747a,roughness:.72,metalness:.18}),accent=new THREE.MeshStandardMaterial({color:0xc18a55,roughness:.68}),fabric=new THREE.MeshStandardMaterial({color:0x3d6870,roughness:.96});
 const add=(g:THREE.BufferGeometry,m:THREE.Material,p=root,at?:[number,number,number],sc?:[number,number,number])=>{const o=new THREE.Mesh(g,m);if(at)o.position.set(...at);if(sc)o.scale.set(...sc);o.castShadow=o.receiveShadow=true;p.add(o);return o;};
 const cap=(m:THREE.Material,r:number,l:number,at:[number,number,number],p=root)=>{const o=new THREE.Mesh(new THREE.CapsuleGeometry(r,l,5,12),m);o.position.set(...at);o.castShadow=o.receiveShadow=true;p.add(o);return o;};
 const torso=cap(tee,.34,.58,[0,1.28,0]);torso.scale.set(1.08,1,.78);add(new THREE.SphereGeometry(1,18,14),tee,root,[0,1.56,0],[.38,.22,.27]);add(new THREE.CylinderGeometry(.12,.13,.2,12),skin,root,[0,1.78,0]);add(new THREE.TorusGeometry(.145,.025,7,20),teeDark,root,[0,1.68,0]);
 // Field-ready outfit details: compact backpack, shoulder straps, chest pocket and utility belt.
 add(new RoundedBoxGeometry(.48,.62,.2,3,.07),gear,root,[0,1.36,-.255]);
 add(new RoundedBoxGeometry(.38,.16,.035,3,.035),gearTrim,root,[0,1.62,-.365]);
 add(new RoundedBoxGeometry(.24,.08,.035,3,.025),accent,root,[0,1.29,-.37]);
 for(const side of [-1,1]){add(new RoundedBoxGeometry(.075,.56,.07,3,.025),gear,root,[side*.265,1.34,-.105]);add(new RoundedBoxGeometry(.045,.38,.035,2,.015),gearTrim,root,[side*.235,1.34,.105]);}
 add(new RoundedBoxGeometry(.25,.24,.035,3,.025),fabric,root,[.17,1.43,.245]);
 add(new RoundedBoxGeometry(.08,.045,.025,2,.01),gearTrim,root,[.17,1.51,.267]);
 add(new THREE.CylinderGeometry(.36,.34,.075,16),gear,root,[0,.91,0]);
 add(new RoundedBoxGeometry(.16,.085,.035,2,.015),accent,root,[0,.91,.19]);
 // Padded shoulder harness and stitched utility details.
 for(const side of [-1,1]){const pouch=add(new RoundedBoxGeometry(.13,.19,.13,3,.025),gear,root,[side*.31,1.12,.12]);pouch.rotation.z=side*-.08;add(new RoundedBoxGeometry(.09,.025,.018,2,.008),accent,root,[side*.31,1.17,.195]);add(new THREE.TorusGeometry(.035,.009,5,12),gearTrim,root,[side*.31,1.04,.195]);}
 for(let stitch=0;stitch<4;stitch++)add(new THREE.BoxGeometry(.025,.012,.012),gearTrim,root,[-.105+stitch*.07,1.25,.285]);
 const head=new THREE.Group();head.position.set(0,2.02,.015);root.add(head);add(new THREE.SphereGeometry(1,24,20),skinLight,head,[0,0,0],[.235,.29,.205]);add(new THREE.SphereGeometry(1,18,14),skin,head,[0,-.11,.045],[.19,.15,.18]);
 for(const side of [-1,1]){add(new THREE.SphereGeometry(.062,16,12),skinLight,head,[side*.228,-.015,0],[.58,1,.7]);add(new THREE.SphereGeometry(.018,12,10),eyes,head,[side*.09,.035,.19],[1,1,.7]);const brow=add(new THREE.CapsuleGeometry(.014,.07,3,8),hair,head,[side*.09,.095,.18]);brow.rotation.z=side*-.1;add(new THREE.SphereGeometry(.018,10,8),hair,head,[side*.09,.035,.207],[1,.65,.45]);}
 // Facial profile, ears and subtle hairline detail.
 add(new THREE.SphereGeometry(.035,12,10),skinLight,head,[0,-.005,.218],[.72,.78,.9]);add(new THREE.CapsuleGeometry(.012,.045,3,8),skin,head,[0,-.115,.197]);add(new THREE.SphereGeometry(.012,8,6),hair,head,[0,-.205,.18],[1,.55,.45]);
 for(let lock=0;lock<5;lock++){const strand=add(new THREE.CapsuleGeometry(.018,.085,3,7),hair,head,[-.15+lock*.075,.19+Math.sin(lock*.8)*.025,.075]);strand.rotation.z=(lock-2)*-.12;}
 add(new THREE.SphereGeometry(.045,12,10),skin,head,[0,-.005,.205],[.8,1.2,.8]);add(new THREE.CapsuleGeometry(.01,.055,3,6),skin,head,[0,-.17,.17]);add(new THREE.SphereGeometry(1,22,14,0,Math.PI*2,0,Math.PI*.56),hair,head,[0,.11,-.005],[.247,.235,.222]);add(new THREE.SphereGeometry(1,16,12),hair,head,[0,.17,.095],[.2,.09,.14]);
 add(new THREE.SphereGeometry(.075,12,10),hair,head,[0,.245,-.005],[.72,.38,.9]);
 const armPivots:THREE.Group[]=[],forearmPivots:THREE.Group[]=[];
 for(const side of [-1,1]){const arm=new THREE.Group();arm.position.set(side*.39,1.53,0);root.add(arm);cap(tee,.135,.28,[0,-.17,0],arm);const elbow=new THREE.Group();elbow.position.y=-.39;arm.add(elbow);cap(skin,.105,.09,[0,0,0],elbow);cap(skin,.095,.3,[0,-.19,0],elbow);add(new THREE.SphereGeometry(.085,12,10),skinLight,elbow,[0,-.4,.025],[.9,.8,.9]);add(new THREE.TorusGeometry(.098,.018,6,14),gearTrim,elbow,[0,-.31,0]);add(new THREE.BoxGeometry(.12,.035,.12),accent,elbow,[0,-.39,.02]);const glove=add(new THREE.CapsuleGeometry(.085,.09,4,10),gear,elbow,[0,-.48,.035]);glove.scale.set(1,.8,.8);armPivots.push(arm);forearmPivots.push(elbow);}
 const legPivots:THREE.Group[]=[],kneePivots:THREE.Group[]=[];
 for(const side of [-1,1]){const leg=new THREE.Group();leg.position.set(side*.18,.84,0);root.add(leg);cap(jeans,.17,.34,[0,-.2,0],leg);add(new THREE.BoxGeometry(.018,.42,.025),seam,leg,[side*.105,-.2,.145]);const knee=new THREE.Group();knee.position.y=-.42;leg.add(knee);cap(jeans,.125,.32,[0,-.18,0],knee);add(new THREE.CylinderGeometry(.13,.14,.1,12),gear,leg,[0,-.37,0]);const shoe=add(new RoundedBoxGeometry(.25,.17,.39,3,.045),shoes,knee,[0,-.42,.075]);shoe.rotation.x=-.035;add(new RoundedBoxGeometry(.27,.055,.41,3,.025),sole,knee,[0,-.51,.075]);add(new THREE.BoxGeometry(.2,.025,.11),seam,knee,[0,-.36,.13]);add(new RoundedBoxGeometry(.22,.2,.055,3,.025),gear,leg,[side*.045,-.18,.145]);add(new RoundedBoxGeometry(.16,.035,.02,2,.01),gearTrim,leg,[side*.045,-.12,.178]);for(let lace=0;lace<3;lace++)add(new THREE.BoxGeometry(.13,.012,.012),gearTrim,knee,[0,-.385-lace*.027,.267]);legPivots.push(leg);kneePivots.push(knee);}
 root.traverse(o=>{if(o instanceof THREE.Mesh)o.castShadow=o.receiveShadow=true;});scene.add(root);return{root,torso,head,armPivots,forearmPivots,legPivots,kneePivots};
}

const CITY_MAP_BUILDINGS = (() => {
  const buildings: { x: number; z: number; width: number; depth: number; floors: number; seed: number }[] = [];
  let seed = 1;
  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -5; gz <= 5; gz++) {
      const cx = gx * 44;
      const cz = gz * 44;
      const isPark = (Math.abs(cx - 22) < 30 && Math.abs(cz + 22) < 30) || (Math.abs(cx + 88) < 30 && Math.abs(cz - 88) < 30);
      if (isPark) continue;
      for (const [x, z] of [[cx - 12, cz - 12], [cx + 12, cz - 12], [cx - 12, cz + 12], [cx + 12, cz + 12]]) {
        buildings.push({ x, z, width: 8 + (seed % 4) * 1.4, depth: 8 + ((seed * 3) % 4) * 1.2, floors: 3 + (seed % 8), seed });
        seed++;
      }
    }
  }
  return buildings;
})();
const CITY_MAP_ROADS = Array.from({ length: 13 }, (_, index) => (index - 6) * 44);
const cityMapX = (x: number) => 200 + x * (400 / 620);
const cityMapY = (z: number) => 200 + z * (400 / 620);
const cityCompass = (heading: number) => {
  const degrees = (180 - heading * 180 / Math.PI + 360) % 360;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(degrees / 45) % 8];
};


export default function WorldExperience() {


  const mountRef = useRef<HTMLDivElement>(null);
  const [stick, setStick] = useState<StickState>({ visible: false, x: 0, y: 0, dx: 0, dy: 0 });
  const [sprinting, setSprinting] = useState(false);
  const [driving, setDriving] = useState(false);
  const [cityLoading, setCityLoading] = useState(true);
  const [mapTelemetry, setMapTelemetry] = useState({ x: 0, y: 0, z: -220, heading: 0, driving: false });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"general" | "controls" | "graphics" | "world" | "map" | "character" | "audio">("general"); 
  const mapVisibleRef = useRef(false);
  useEffect(() => {
    mapVisibleRef.current = settingsOpen && settingsTab === "map";
  }, [settingsOpen, settingsTab]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [posture, setPosture] = useState<"stand" | "sit" | "crouch" | "prone">("stand");
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [musicTrack, setMusicTrack] = useState<WorldMusicTrack>("sunset-drive");
  const [musicVolume, setMusicVolume] = useState(0.8);
  const [engineVolume, setEngineVolume] = useState(0.75);
  const audioRef = useRef<WorldAudio | null>(null);
  const audioPrefsRef = useRef({ musicEnabled: false, musicTrack: "sunset-drive" as WorldMusicTrack });
  const savedPlayerPositionRef = useRef<{ x: number; z: number; heading: number } | null>(null);
  const [lookSensitivity, setLookSensitivity] = useState(1);
  const [characterSelection, setCharacterSelection] = useState<"male" | "robot">("male");
  const characterSelectionRef = useRef<"male" | "robot">("male");
  const characterModelRef = useRef<THREE.Object3D | null>(null);
  const maleCharacterPartsRef = useRef<THREE.Object3D[]>([]);
  const [graphicsQuality, setGraphicsQuality] = useState<"performance" | "balanced" | "high">("high");
  const [shadowsEnabled, setShadowsEnabled] = useState(true);
  const [walkSpeed,setWalkSpeed]=useState(7.2),[runSpeed,setRunSpeed]=useState(11.5),[cameraDistance,setCameraDistance]=useState(8.5),[cameraFov,setCameraFov]=useState(65),[invertLookY,setInvertLookY]=useState(false),[dayCycleMinutes,setDayCycleMinutes]=useState(15),[ambientEffects,setAmbientEffects]=useState(true);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  useEffect(() => { audioPrefsRef.current = { musicEnabled, musicTrack }; }, [musicEnabled, musicTrack]);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.setMusicVolume(musicVolume);
    audio.setEngineVolume(engineVolume);
    if (!musicEnabled) audio.stopMusic();
  }, [musicEnabled, musicTrack, musicVolume, engineVolume]);
  useEffect(() => { inputRef.current.posture = posture; }, [posture]);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const cameraRef=useRef<THREE.PerspectiveCamera|null>(null);
  const pixelRatioCapRef=useRef(1.1);
  const adaptivePixelRatioRef=useRef(1);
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
    vehicleAction: false,
    jumpRequested: false,
    posture: "stand" as "stand" | "sit" | "crouch" | "prone",
    lastForwardTap: 0,
    doubleTapSprint: false,
    lookSensitivity, walkSpeed, runSpeed, cameraDistance, cameraFov, invertLookY, dayCycleMinutes, ambientEffects,
    lastMouseX: 0,
    lastMouseY: 0,
  });

  // Restore preferences before creating the world so the first frame already
  // uses the player's last selected graphics, controls and character settings.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("vikram-world-settings-v1");
      if (raw) {
        const saved = JSON.parse(raw) as Record<string, unknown>;
        const savedPosition = saved.playerPosition as { x?: unknown; z?: unknown; heading?: unknown } | undefined;
        if (savedPosition && typeof savedPosition.x === "number" && Number.isFinite(savedPosition.x) && typeof savedPosition.z === "number" && Number.isFinite(savedPosition.z) && typeof savedPosition.heading === "number" && Number.isFinite(savedPosition.heading)) {
          savedPlayerPositionRef.current = { x: THREE.MathUtils.clamp(savedPosition.x, -130, 130), z: THREE.MathUtils.clamp(savedPosition.z, -130, 130), heading: savedPosition.heading };
        }
        const numberInRange = (key: string, min: number, max: number, fallback: number) => {
          const value = saved[key];
          return typeof value === "number" && Number.isFinite(value)
            ? Math.min(max, Math.max(min, value))
            : fallback;
        };
        if (saved.characterSelection === "male" || saved.characterSelection === "robot") {
          setCharacterSelection(saved.characterSelection);
        }
        if (saved.graphicsQuality === "performance" || saved.graphicsQuality === "balanced" || saved.graphicsQuality === "high") {
          setGraphicsQuality(saved.graphicsQuality);
        }
        setShadowsEnabled(typeof saved.shadowsEnabled === "boolean" ? saved.shadowsEnabled : true);
        setLookSensitivity(numberInRange("lookSensitivity", 0.4, 2, 1));
        setWalkSpeed(numberInRange("walkSpeed", 3, 12, 7.2));
        setRunSpeed(numberInRange("runSpeed", 6, 18, 11.5));
        setCameraDistance(numberInRange("cameraDistance", 5, 15, 8.5));
        setCameraFov(numberInRange("cameraFov", 50, 85, 65));
        setInvertLookY(typeof saved.invertLookY === "boolean" ? saved.invertLookY : false);
        setDayCycleMinutes(numberInRange("dayCycleMinutes", 2, 20, 15));
        setAmbientEffects(typeof saved.ambientEffects === "boolean" ? saved.ambientEffects : true);
        setMusicEnabled(typeof saved.musicEnabled === "boolean" ? saved.musicEnabled : false);
        if (saved.musicTrack === "sunset-drive" || saved.musicTrack === "neon-coast" || saved.musicTrack === "open-road") setMusicTrack(saved.musicTrack);
        setMusicVolume(numberInRange("musicVolume", 0, 1, 0.8));
        setEngineVolume(numberInRange("engineVolume", 0, 1, 0.75));
      }
    } catch (error) {
      console.warn("Could not restore saved world settings; using defaults.", error);
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  // Save every preference change. The versioned key allows future settings
  // migrations without breaking older browser storage.
  useEffect(() => {
    if (!settingsLoaded) return;
    try {
      window.localStorage.setItem("vikram-world-settings-v1", JSON.stringify({
        characterSelection,
        graphicsQuality,
        shadowsEnabled,
        lookSensitivity,
        walkSpeed,
        runSpeed,
        cameraDistance,
        cameraFov,
        invertLookY,
        dayCycleMinutes,
        ambientEffects,
        playerPosition: savedPlayerPositionRef.current,
        musicEnabled,
        musicTrack,
        musicVolume,
        engineVolume,
      }));
    } catch (error) {
      console.warn("Could not save world settings to local storage.", error);
    }
  }, [settingsLoaded, characterSelection, graphicsQuality, shadowsEnabled, lookSensitivity, walkSpeed, runSpeed, cameraDistance, cameraFov, invertLookY, dayCycleMinutes, ambientEffects, musicEnabled, musicTrack, musicVolume, engineVolume]);

  useEffect(() => {
    if (!settingsLoaded) return;
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    let worldAudio: WorldAudio | null = null;
    try {
      worldAudio = createWorldAudio();
      audioRef.current = worldAudio;
      worldAudio.setMusicVolume(musicVolume);
      worldAudio.setEngineVolume(engineVolume);
    } catch (error) {
      console.warn("World audio is unavailable in this browser.", error);
    }
    scene.background = new THREE.Color(0xd99a79);
    const fog = new THREE.Fog(0xd99a79, 90, 290);
    scene.fog = fog;
    const camera = new THREE.PerspectiveCamera(65, mount.clientWidth / Math.max(1, mount.clientHeight), 0.1, 500);
    cameraRef.current=camera;
    const isMobile = window.matchMedia("(max-width: 699px)").matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", depth: true, stencil: false });
    rendererRef.current = renderer;
    pixelRatioCapRef.current = isMobile ? 2.75 : 3.5;
    // Start at the best native resolution available; the adaptive controller only
    // lowers it when frame timing proves the device needs more headroom.
    adaptivePixelRatioRef.current = Math.min(window.devicePixelRatio || 1, pixelRatioCapRef.current);
    renderer.setPixelRatio(adaptivePixelRatioRef.current);
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "3D world. Use WASD or arrow keys to move and drive.");
    mount.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffe2c7, 0x48525b, 2.0);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffbd87, 3.4);
    sun.position.set(-75, 100, 55);
    sun.castShadow = true;
    sunLightRef.current = sun;
    sun.shadow.mapSize.set(isMobile ? 2048 : 3072, isMobile ? 2048 : 3072);
    // Update the moving sun's shadow map at a lower cadence than the main frame loop.
    sun.shadow.autoUpdate = false;
    sun.shadow.camera.left = -64;
    sun.shadow.camera.right = 64;
    sun.shadow.camera.top = 64;
    sun.shadow.camera.bottom = -64;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 260;
    sun.shadow.radius = 3;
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

    // The playable city is generated locally. No external city map or GLB is loaded.
    const cityGroundMeshes: THREE.Mesh[] = [];
    let lastValidCityGroundHeight: number | null = null;
    let cityAssetLoaded = false;
    let worldDisposed = false;
    let primaryDriveableCar: THREE.Group | null = null;
    const cityGroundRaycaster = new THREE.Raycaster();
    const cityGroundOrigin = new THREE.Vector3();
    const cityGroundDown = new THREE.Vector3(0, -1, 0);
    const getCityGroundHeight = (x: number, z: number) => {
      if (cityGroundMeshes.length === 0) return lastValidCityGroundHeight ?? -0.08;
      scene.updateMatrixWorld(true);
      cityGroundRaycaster.near = 0;
      cityGroundRaycaster.far = 1200;
      cityGroundOrigin.set(x, 600, z);
      cityGroundRaycaster.set(cityGroundOrigin, cityGroundDown);
      const hits = cityGroundRaycaster.intersectObjects(cityGroundMeshes, false);
      const hit = hits.find((entry) => Number.isFinite(entry.point.y) && entry.point.y > -20 && entry.point.y < 100);
      if (hit) {
        lastValidCityGroundHeight = hit.point.y;
        return hit.point.y;
      }
      return lastValidCityGroundHeight ?? -0.08;
    };
    let resolveCityAssetReady!: () => void;
    const cityAssetReady = new Promise<void>((resolve) => { resolveCityAssetReady = resolve; });

    const groundMat = new THREE.MeshStandardMaterial({ color: 0xaaa28f, roughness: 0.94, metalness: 0.015 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(620, 620), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    ground.receiveShadow = true;
    scene.add(ground);
    cityGroundMeshes.push(ground);

    // Build the street network from straight road segments and explicit junction
    // squares. No perpendicular road planes or sidewalk strips overlap each other.
    const asphalt = new THREE.MeshStandardMaterial({ color: 0x343a40, roughness: 0.82, metalness: 0.035 });
    const pavement = new THREE.MeshStandardMaterial({ color: 0xc2b49f, roughness: 0.9 });
    const lanePaint = new THREE.MeshStandardMaterial({ color: 0xe5d2a6, emissive: 0x392a16, emissiveIntensity: 0.12 });
    const roadGeometries: THREE.BufferGeometry[] = [];
    const pavementGeometries: THREE.BufferGeometry[] = [];
    const addGroundPatch = (target: THREE.BufferGeometry[], width: number, depth: number, x: number, z: number, y: number) => {
      const geometry = new THREE.PlaneGeometry(width, depth);
      geometry.rotateX(-Math.PI / 2);
      geometry.translate(x, y, z);
      target.push(geometry);
    };
    const roadWidth = 15;
    const sidewalkWidth = 2.8;
    const sidewalkOffset = roadWidth / 2 + sidewalkWidth / 2;
    const roadBounds = -310;
    const junctionHalf = roadWidth / 2;
    const sidewalkJunctionHalf = roadWidth / 2 + sidewalkWidth;
    const roadCenters = Array.from({ length: 13 }, (_, index) => (index - 6) * 44);
    const segmentRanges = (halfGap: number) => {
      const ranges: [number, number][] = [];
      let cursor = roadBounds;
      for (const center of roadCenters) {
        const start = center - halfGap;
        const finish = center + halfGap;
        if (start > cursor) ranges.push([cursor, start]);
        cursor = finish;
      }
      if (cursor < -roadBounds) ranges.push([cursor, -roadBounds]);
      return ranges;
    };
    const roadRanges = segmentRanges(junctionHalf);
    const sidewalkRanges = segmentRanges(sidewalkJunctionHalf);
    // Straight north/south and east/west road runs terminate exactly at junction edges.
    for (const center of roadCenters) {
      for (const [from, to] of roadRanges) {
        addGroundPatch(roadGeometries, roadWidth, to - from, center, (from + to) / 2, 0);
        addGroundPatch(roadGeometries, to - from, roadWidth, (from + to) / 2, center, 0);
      }
      // Each sidewalk run is split at every cross street instead of crossing over it.
      for (const side of [-1, 1]) {
        const offset = center + side * sidewalkOffset;
        for (const [from, to] of sidewalkRanges) {
          addGroundPatch(pavementGeometries, sidewalkWidth, to - from, offset, (from + to) / 2, 0.015);
          addGroundPatch(pavementGeometries, to - from, sidewalkWidth, (from + to) / 2, offset, 0.015);
        }
      }
    }
    // A single square per intersection joins the four road approaches cleanly.
    for (const x of roadCenters) {
      for (const z of roadCenters) {
        addGroundPatch(roadGeometries, roadWidth, roadWidth, x, z, 0);
        // Four distinct sidewalk corner pads meet at the exact outside corners.
        for (const sideX of [-1, 1]) {
          for (const sideZ of [-1, 1]) {
            addGroundPatch(pavementGeometries, sidewalkWidth, sidewalkWidth,
              x + sideX * sidewalkOffset, z + sideZ * sidewalkOffset, 0.015);
          }
        }
      }
    }
    const roadGeometry = mergeGeometries(roadGeometries, false);
    roadGeometries.forEach((geometry) => geometry.dispose());
    if (roadGeometry) {
      roadGeometry.computeBoundingSphere();
      const roadNetwork = new THREE.Mesh(roadGeometry, asphalt);
      roadNetwork.receiveShadow = true;
      scene.add(roadNetwork);
      cityGroundMeshes.push(roadNetwork);
    }
    const pavementGeometry = mergeGeometries(pavementGeometries, false);
    pavementGeometries.forEach((geometry) => geometry.dispose());
    if (pavementGeometry) {
      pavementGeometry.computeBoundingSphere();
      const pavementNetwork = new THREE.Mesh(pavementGeometry, pavement);
      pavementNetwork.receiveShadow = true;
      scene.add(pavementNetwork);
      cityGroundMeshes.push(pavementNetwork);
    }

    // Raised kerbs and restrained edge lines follow the exact same straight
    // road segments, leaving every junction mouth open for pedestrian crossings.
    const roadSegmentCount = roadCenters.length * roadRanges.length * 4;
    const curbMaterial = new THREE.MeshStandardMaterial({ color: 0x8e8b80, roughness: 0.92 });
    const edgeLineMaterial = new THREE.MeshStandardMaterial({ color: 0xc9c9bc, roughness: 0.82 });
    const curbInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), curbMaterial, roadSegmentCount);
    const edgeLineInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), edgeLineMaterial, roadSegmentCount);
    const roadDetailDummy = new THREE.Object3D();
    let roadDetailIndex = 0;
    for (const center of roadCenters) {
      for (const [from, to] of roadRanges) {
        const length = to - from;
        const middle = (from + to) / 2;
        for (const side of [-1, 1]) {
          roadDetailDummy.position.set(center + side * 7.52, 0.12, middle);
          roadDetailDummy.scale.set(0.2, 0.24, length);
          roadDetailDummy.rotation.set(0, 0, 0);
          roadDetailDummy.updateMatrix();
          curbInstances.setMatrixAt(roadDetailIndex, roadDetailDummy.matrix);
          roadDetailDummy.position.set(center + side * 6.72, 0.022, middle);
          roadDetailDummy.scale.set(0.09, 0.025, length);
          roadDetailDummy.updateMatrix();
          edgeLineInstances.setMatrixAt(roadDetailIndex, roadDetailDummy.matrix);

          roadDetailDummy.position.set(middle, 0.12, center + side * 7.52);
          roadDetailDummy.scale.set(length, 0.24, 0.2);
          roadDetailDummy.updateMatrix();
          curbInstances.setMatrixAt(roadDetailIndex + 1, roadDetailDummy.matrix);
          roadDetailDummy.position.set(middle, 0.022, center + side * 6.72);
          roadDetailDummy.scale.set(length, 0.025, 0.09);
          roadDetailDummy.updateMatrix();
          edgeLineInstances.setMatrixAt(roadDetailIndex + 1, roadDetailDummy.matrix);
          roadDetailIndex += 2;
        }
      }
    }
    curbInstances.count = roadDetailIndex;
    edgeLineInstances.count = roadDetailIndex;
    for (const mesh of [curbInstances, edgeLineInstances]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(curbInstances, edgeLineInstances);

    // Manhole covers and storm-water grates add small-scale street texture.
    // They are kept away from junction mouths and lane markings.
    const utilityMetal = new THREE.MeshStandardMaterial({ color: 0x596166, metalness: 0.78, roughness: 0.42 });
    const utilityDark = new THREE.MeshStandardMaterial({ color: 0x252c30, metalness: 0.5, roughness: 0.72 });
    const manholeRims = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.48, 0.48, 0.055, 16), utilityMetal, 64);
    const manholeCovers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 16), utilityDark, 64);
    const manholeSlots = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.018, 0.2), utilityMetal, 256);
    const drainFrames = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.045, 0.34), utilityMetal, 48);
    const drainSlots = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.025, 0.24), utilityDark, 240);
    const utilityDummy = new THREE.Object3D();
    let manholeCount = 0, manholeSlotCount = 0, drainCount = 0, drainSlotCount = 0;
    const setUtility = (mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, yaw = 0) => {
      utilityDummy.position.set(x, y, z);
      utilityDummy.rotation.set(0, yaw, 0);
      utilityDummy.scale.set(sx, sy, sz);
      utilityDummy.updateMatrix();
      mesh.setMatrixAt(index, utilityDummy.matrix);
    };
    for (let roadIndex = 0; roadIndex < roadCenters.length; roadIndex++) {
      const center = roadCenters[roadIndex];
      const utilityPositions = [-242, -154, -66, 66, 154, 242];
      for (let positionIndex = 0; positionIndex < utilityPositions.length; positionIndex++) {
        const distance = utilityPositions[positionIndex];
        if ((roadIndex + positionIndex) % 2 === 0) {
          const x = center + 4.65;
          const z = distance;
          const index = manholeCount++;
          setUtility(manholeRims, index, x, 0.035, z);
          setUtility(manholeCovers, index, x, 0.072, z);
          for (let slot = 0; slot < 4; slot++) {
            setUtility(manholeSlots, manholeSlotCount++, x, 0.108, z - 0.21 + slot * 0.14, 1, 1, 1);
          }
        } else if ((roadIndex + positionIndex) % 3 === 0) {
          const x = distance;
          const z = center - 4.65;
          const index = manholeCount++;
          setUtility(manholeRims, index, x, 0.035, z);
          setUtility(manholeCovers, index, x, 0.072, z);
          for (let slot = 0; slot < 4; slot++) {
            setUtility(manholeSlots, manholeSlotCount++, x - 0.21 + slot * 0.14, 0.108, z, 1, 1, 1, Math.PI / 2);
          }
        }
      }
      // Drain grates sit near the road edge at the midpoint of selected blocks.
      if (roadIndex % 2 === 0) {
        for (const side of [-1, 1]) {
          const x = center + side * 6.05;
          const z = roadIndex % 4 === 0 ? -110 : 110;
          setUtility(drainFrames, drainCount, x, 0.035, z);
          for (let slot = 0; slot < 5; slot++) {
            setUtility(drainSlots, drainSlotCount++, x - 0.43 + slot * 0.215, 0.065, z, 1, 1, 1, Math.PI / 2);
          }
          drainCount++;
        }
      }
    }
    manholeRims.count = manholeCount;
    manholeCovers.count = manholeCount;
    manholeSlots.count = manholeSlotCount;
    drainFrames.count = drainCount;
    drainSlots.count = drainSlotCount;
    for (const mesh of [manholeRims, manholeCovers, manholeSlots, drainFrames, drainSlots]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(manholeRims, manholeCovers, manholeSlots, drainFrames, drainSlots);

    // Broken centre markings stop before junctions so they never run through crossings.
    const dashCount = 13 * 45;
    const dashXInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.025, 4.2), lanePaint, dashCount);
    const dashZInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, 0.025, 0.12), lanePaint, dashCount);
    const dashDummy = new THREE.Object3D();
    let dashIndex = 0;
    for (const center of roadCenters) {
      for (let d = -290; d <= 290; d += 13) {
        const nearestJunction = Math.round(d / 44) * 44;
        if (Math.abs(d - nearestJunction) < 10.5) continue;
        dashDummy.position.set(center, 0.025, d);
        dashDummy.rotation.set(0, 0, 0);
        dashDummy.scale.set(1, 1, 1);
        dashDummy.updateMatrix();
        dashXInstances.setMatrixAt(dashIndex, dashDummy.matrix);
        dashDummy.position.set(d, 0.025, center);
        dashDummy.updateMatrix();
        dashZInstances.setMatrixAt(dashIndex, dashDummy.matrix);
        dashIndex++;
      }
    }
    dashXInstances.count = dashIndex;
    dashZInstances.count = dashIndex;
    dashXInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    dashZInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    dashXInstances.instanceMatrix.needsUpdate = true;
    dashZInstances.instanceMatrix.needsUpdate = true;
    scene.add(dashXInstances, dashZInstances);

    // Add dashed white lane separators inside each straight road run. Every
    // marking is generated from the same roadCenters/roadRanges as the asphalt,
    // so it stays parallel, centred and stops cleanly before every junction.
    const laneDashCapacity = roadCenters.length * 2 * 52;
    const laneDashMaterial = new THREE.MeshStandardMaterial({
      color: 0xe3e5df,
      roughness: 0.86,
      emissive: 0x252a28,
      emissiveIntensity: 0.045,
    });
    const laneDashAlongZ = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.13, 0.028, 2.65), laneDashMaterial, laneDashCapacity,
    );
    const laneDashAlongX = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.65, 0.028, 0.13), laneDashMaterial, laneDashCapacity,
    );
    const laneDashDummy = new THREE.Object3D();
    let laneDashCount = 0;
    for (const center of roadCenters) {
      for (const [from, to] of roadRanges) {
        for (let distance = from + 5.5; distance < to - 3.5; distance += 11.5) {
          for (const side of [-1, 1]) {
            laneDashDummy.position.set(center + side * 3.72, 0.038, distance + 1.325);
            laneDashDummy.rotation.set(0, 0, 0);
            laneDashDummy.scale.set(1, 1, 1);
            laneDashDummy.updateMatrix();
            laneDashAlongZ.setMatrixAt(laneDashCount, laneDashDummy.matrix);
            laneDashDummy.position.set(distance + 1.325, 0.038, center + side * 3.72);
            laneDashDummy.updateMatrix();
            laneDashAlongX.setMatrixAt(laneDashCount, laneDashDummy.matrix);
            laneDashCount++;
          }
        }
      }
    }
    laneDashAlongZ.count = laneDashCount;
    laneDashAlongX.count = laneDashCount;
    for (const mesh of [laneDashAlongZ, laneDashAlongX]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(laneDashAlongZ, laneDashAlongX);

    const buildingPalette = [
      { color: 0xc7b39a, roughness: 0.82, metalness: 0.025 },
      { color: 0x929da3, roughness: 0.7, metalness: 0.1 },
      { color: 0xe0c4a2, roughness: 0.86, metalness: 0.015 },
      { color: 0x777f86, roughness: 0.76, metalness: 0.065 },
      { color: 0xb58f7b, roughness: 0.84, metalness: 0.02 },
      { color: 0xd1d0c4, roughness: 0.8, metalness: 0.025 },
      { color: 0x71868a, roughness: 0.62, metalness: 0.16 },
    ];
    const buildingMaterials = buildingPalette.map((finish, index) => new THREE.MeshStandardMaterial({
      ...finish,
      ...createFacadeTextures(index * 7919 + 31),
    }));
    const windows = new THREE.MeshPhysicalMaterial({
      color: 0x9bb7c5,
      emissive: 0x6f492c,
      emissiveIntensity: 0.12,
      roughness: 0.16,
      metalness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    });
    const windowFrames = new THREE.MeshStandardMaterial({ color: 0x303b42, metalness: 0.72, roughness: 0.34 });
    const windowFrameInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1.22, 0.1), windowFrames, 70000);
    windowFrameInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const windowFrameIndex = { value: 0 };
    const windowInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 1.05, 0.07), windows, 70000);
    windowInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const windowIndex = { value: 0 };
    const facadeMaterial = new THREE.MeshStandardMaterial({ color: 0xd8c9b4, roughness: 0.68, metalness: 0.06 });
    const balconyMaterial = new THREE.MeshStandardMaterial({ color: 0x505a60, metalness: 0.68, roughness: 0.32 });
    const facadeInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facadeMaterial, 18000);
    const balconyInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), balconyMaterial, 9000);
    facadeInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    balconyInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const facadeIndex = { value: 0 };
    const balconyIndex = { value: 0 };
    const rooftopUnitMaterial = new THREE.MeshStandardMaterial({ color: 0x687176, metalness: 0.42, roughness: 0.68 });
    const rooftopVentMaterial = new THREE.MeshStandardMaterial({ color: 0x30383c, metalness: 0.55, roughness: 0.48 });
    const rooftopTankMaterial = new THREE.MeshStandardMaterial({ color: 0x9ba6a4, metalness: 0.32, roughness: 0.42 });
    const solarPanelMaterial = new THREE.MeshPhysicalMaterial({ color: 0x243d50, metalness: 0.62, roughness: 0.26, clearcoat: 0.8 });
    const rooftopUnits = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 3, 0.08), rooftopUnitMaterial, 600);
    const rooftopVents = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 10), rooftopVentMaterial, 600);
    const rooftopTanks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 12), rooftopTankMaterial, 120);
    const solarPanels = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.035), solarPanelMaterial, 240);
    const storefrontGlassMaterial = new THREE.MeshPhysicalMaterial({ color: 0x9bb8c2, metalness: 0.12, roughness: 0.12, transmission: 0.16, transparent: true, opacity: 0.68, clearcoat: 1, clearcoatRoughness: 0.06 });
    const storefrontSignMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.08 });
    const storefrontGlass = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.055), storefrontGlassMaterial, 520);
    const storefrontSigns = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 3, 0.07), storefrontSignMaterial, 140);
    const roofParapetMaterial = new THREE.MeshStandardMaterial({ color: 0x777d7b, roughness: 0.84, metalness: 0.035 });
    const roofParapets = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), roofParapetMaterial, 2200);
    const rooftopUnitIndex = { value: 0 };
    const rooftopVentIndex = { value: 0 };
    const rooftopTankIndex = { value: 0 };
    const solarPanelIndex = { value: 0 };
    const storefrontGlassIndex = { value: 0 };
    const storefrontSignIndex = { value: 0 };
    const roofParapetIndex = { value: 0 };
    const buildingColliders: THREE.Box3[] = [];
    let seed = 1;
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        const cx = gx * 44;
        const cz = gz * 44;
        // Leave a generous green square and a small plaza near the starting area.
        const isPark = (Math.abs(cx - 22) < 30 && Math.abs(cz + 22) < 30) || (Math.abs(cx + 88) < 30 && Math.abs(cz - 88) < 30);
        if (isPark) continue;
        const positions = [
          [cx - 12, cz - 12], [cx + 12, cz - 12],
          [cx - 12, cz + 12], [cx + 12, cz + 12],
        ];
        for (const [bx, bz] of positions) {
          const width = 8 + (seed % 4) * 1.4;
          const depth = 8 + ((seed * 3) % 4) * 1.2;
          const floors = 3 + (seed % 8);
          createBuilding(scene, bx, bz, width, depth, floors, seed, buildingMaterials, windowInstances, windowIndex, windowFrameInstances, windowFrameIndex, buildingColliders, facadeInstances, facadeIndex, balconyInstances, balconyIndex, rooftopUnits, rooftopUnitIndex, rooftopVents, rooftopVentIndex, rooftopTanks, rooftopTankIndex, solarPanels, solarPanelIndex, storefrontGlass, storefrontGlassIndex, storefrontSigns, storefrontSignIndex, roofParapets, roofParapetIndex);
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

    windowFrameInstances.count = windowFrameIndex.value;
    windowFrameInstances.instanceMatrix.needsUpdate = true;
    windowFrameInstances.computeBoundingSphere();
    windowInstances.count = windowIndex.value;
    windowInstances.instanceMatrix.needsUpdate = true;
    windowInstances.computeBoundingSphere();
    facadeInstances.count = facadeIndex.value;
    facadeInstances.instanceMatrix.needsUpdate = true;
    facadeInstances.computeBoundingSphere();
    balconyInstances.count = balconyIndex.value;
    balconyInstances.instanceMatrix.needsUpdate = true;
    balconyInstances.computeBoundingSphere();
    for (const [mesh, counter] of [
      [rooftopUnits, rooftopUnitIndex], [rooftopVents, rooftopVentIndex],
      [rooftopTanks, rooftopTankIndex], [solarPanels, solarPanelIndex],
      [storefrontGlass, storefrontGlassIndex], [storefrontSigns, storefrontSignIndex],
      [roofParapets, roofParapetIndex],
    ] as [THREE.InstancedMesh, { value: number } ][]) {
      mesh.count = counter.value;
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    facadeInstances.castShadow = true;
    facadeInstances.receiveShadow = true;
    balconyInstances.castShadow = true;
    balconyInstances.receiveShadow = true;
    scene.add(windowFrameInstances, windowInstances, facadeInstances, balconyInstances, rooftopUnits, rooftopVents, rooftopTanks, solarPanels, storefrontGlass, storefrontSigns, roofParapets);

    // Central park: grass, paths, trees, benches and a reflecting pond.
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x668d55, roughness: 0.98 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(22, 0.025, -22);
    scene.add(grass);
    cityGroundMeshes.push(grass);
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
    // A compact stone fountain gives the central park pond a recognisable landmark.
    const fountain = new THREE.Group();
    fountain.position.set(30, 0.07, -30);
    const fountainStone = new THREE.MeshStandardMaterial({ color: 0x9b9b8d, roughness: 0.74 });
    const fountainMetal = new THREE.MeshStandardMaterial({ color: 0x596b6c, metalness: 0.68, roughness: 0.26 });
    const fountainWater = new THREE.MeshPhysicalMaterial({ color: 0x8bc4d0, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.72, transmission: 0.18 });
    const fountainBase = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.42, 0.24, 32), fountainStone);
    fountainBase.position.y = 0.12;
    fountainBase.castShadow = true;
    fountain.add(fountainBase);
    const basin = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.13, 10, 36), fountainStone);
    basin.rotation.x = Math.PI / 2;
    basin.position.y = 0.56;
    basin.castShadow = true;
    fountain.add(basin);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.88, 16), fountainStone);
    pedestal.position.y = 0.68;
    pedestal.castShadow = true;
    fountain.add(pedestal);
    const upperBowl = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.12, 10, 32), fountainMetal);
    upperBowl.rotation.x = Math.PI / 2;
    upperBowl.position.y = 1.16;
    fountain.add(upperBowl);
    const waterJet = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.9, 10), fountainWater);
    waterJet.position.y = 1.62;
    fountain.add(waterJet);
    const waterCrown = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), fountainWater);
    waterCrown.position.y = 2.08;
    fountain.add(waterCrown);
    fountain.traverse((object) => {
      if (object instanceof THREE.Mesh) object.receiveShadow = true;
    });
    scene.add(fountain);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4534, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x47764a, roughness: 0.94 });
    const windTrees: THREE.Group[] = [];
    for (let i = 0; i < 30; i++) {
      const angle = (i / 30) * Math.PI * 2;
      const radius = 12 + (i % 3) * 2.3;
      windTrees.push(createTree(scene, 22 + Math.cos(angle) * radius, -22 + Math.sin(angle) * radius, 0.8 + (i % 4) * 0.12, trunkMat, leafMat));
    }
    // A second neighbourhood park with an irregular lake and a walking loop.
    const lakePark = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x59734f, roughness: 1 }));
    lakePark.rotation.x = -Math.PI / 2; lakePark.position.set(-88, 0.03, 88); scene.add(lakePark);
    cityGroundMeshes.push(lakePark);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(10.5, 48), new THREE.MeshPhysicalMaterial({ color: 0x477f91, roughness: 0.16, metalness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
    lake.scale.set(1.28, 0.82, 1); lake.rotation.x = -Math.PI / 2; lake.position.set(-91, 0.08, 86); scene.add(lake);
    const lakeRim = new THREE.Mesh(new THREE.TorusGeometry(12.2, 0.42, 8, 64), pathMat);
    lakeRim.rotation.x = -Math.PI / 2; lakeRim.position.set(-91, 0.09, 86); scene.add(lakeRim);
    for (let i = 0; i < 18; i++) {
      const angle = i / 18 * Math.PI * 2;
      const radius = 16 + (i % 3) * 1.4;
      windTrees.push(createTree(scene, -88 + Math.cos(angle) * radius, 88 + Math.sin(angle) * radius, 0.82 + (i % 3) * 0.12, trunkMat, leafMat));
    }

    // Layered planting makes the parks and waterfront feel less procedural and flat.
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x365d3c, roughness: 0.98 });
    const shrubLightMat = new THREE.MeshStandardMaterial({ color: 0x587b48, roughness: 0.98 });
    const flowerStemMat = new THREE.MeshStandardMaterial({ color: 0x456b3e, roughness: 1 });
    const flowerGoldMat = new THREE.MeshStandardMaterial({ color: 0xe1b45d, roughness: 0.8 });
    const flowerPinkMat = new THREE.MeshStandardMaterial({ color: 0xc97878, roughness: 0.84 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x77776e, roughness: 1 });
    const shrubInstances = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.62, 1), shrubMat, 96);
    const shrubAccentInstances = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.38, 1), shrubLightMat, 96);
    const flowerStemInstances = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.026, 0.42, 5), flowerStemMat, 120);
    const flowerGoldInstances = new THREE.InstancedMesh(new THREE.SphereGeometry(0.095, 7, 6), flowerGoldMat, 120);
    const flowerPinkInstances = new THREE.InstancedMesh(new THREE.SphereGeometry(0.095, 7, 6), flowerPinkMat, 120);
    const rockInstances = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.58, 0), stoneMat, 48);
    const plantDummy = new THREE.Object3D();
    let shrubCount = 0, flowerCount = 0, rockCount = 0;
    const plant = (mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => {
      plantDummy.position.set(x, y, z);
      plantDummy.rotation.set(0, yaw, 0);
      plantDummy.scale.set(sx, sy, sz);
      plantDummy.updateMatrix();
      mesh.setMatrixAt(index, plantDummy.matrix);
    };
    // Dense shrub clusters sit along park edges, away from paths and water.
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI * 2 / 24;
      const radius = 17.2 + (i % 4) * 0.55;
      const x = 22 + Math.cos(angle) * radius;
      const z = -22 + Math.sin(angle) * radius;
      const scale = 0.72 + (i % 5) * 0.11;
      plant(shrubInstances, shrubCount, x, 0.42 * scale, z, scale, scale, scale, angle);
      plant(shrubAccentInstances, shrubCount, x + Math.cos(angle) * 0.22, 0.72 * scale, z + Math.sin(angle) * 0.22, scale * 0.55, scale * 0.52, scale * 0.55, -angle);
      shrubCount++;
    }
    for (let i = 0; i < 20; i++) {
      const angle = i * Math.PI * 2 / 20;
      const radius = 18.1 + (i % 3) * 0.6;
      const x = -88 + Math.cos(angle) * radius;
      const z = 88 + Math.sin(angle) * radius;
      const scale = 0.7 + (i % 4) * 0.12;
      plant(shrubInstances, shrubCount, x, 0.42 * scale, z, scale, scale, scale, angle);
      plant(shrubAccentInstances, shrubCount, x - Math.cos(angle) * 0.18, 0.68 * scale, z - Math.sin(angle) * 0.18, scale * 0.5, scale * 0.48, scale * 0.5, angle);
      shrubCount++;
    }
    // Flower beds form small planted pockets beside paths rather than covering the lawns.
    const flowerBeds: [number, number, number][] = [
      [8, -22, 18], [36, -22, 18], [22, -7, 12], [22, -37, 12],
      [-103, 70, 16], [-73, 70, 16], [-103, 106, 16], [-73, 106, 16],
    ];
    for (const [cx, cz, count] of flowerBeds) {
      for (let i = 0; i < count; i++) {
        if (flowerCount >= 120) break;
        const angle = i * 2.399;
        const radius = 0.45 + (i % 4) * 0.22;
        const x = cx + Math.cos(angle) * radius;
        const z = cz + Math.sin(angle) * radius;
        plant(flowerStemInstances, flowerCount, x, 0.21, z, 1, 1, 1);
        plant(i % 3 === 0 ? flowerPinkInstances : flowerGoldInstances, flowerCount, x, 0.45, z, 1, 1, 1);
        flowerCount++;
      }
    }
    // Low stones and reeds soften the lake edge; keep the centre of the water clear.
    for (let i = 0; i < 18; i++) {
      const angle = i * Math.PI * 2 / 18;
      const radius = 12.9 + (i % 3) * 0.45;
      const scale = 0.55 + (i % 4) * 0.18;
      plant(rockInstances, rockCount++, -91 + Math.cos(angle) * radius, 0.28 * scale, 86 + Math.sin(angle) * radius, scale, scale * 0.55, scale * 0.72, angle);
    }
    shrubInstances.count = shrubCount;
    shrubAccentInstances.count = shrubCount;
    flowerStemInstances.count = flowerCount;
    flowerGoldInstances.count = flowerCount;
    flowerPinkInstances.count = flowerCount;
    rockInstances.count = rockCount;
    for (const mesh of [shrubInstances, shrubAccentInstances, flowerStemInstances, flowerGoldInstances, flowerPinkInstances, rockInstances]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(shrubInstances, shrubAccentInstances, flowerStemInstances, flowerGoldInstances, flowerPinkInstances, rockInstances);

    // Street furniture and warm pools of light.
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30363b, metalness: 0.7, roughness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffdba5, emissive: 0xffad5b, emissiveIntensity: 1.8 });
    // Street furniture repeats across the whole map; instance it instead of
    // submitting hundreds of separate pole, arm and lamp draw calls.
    const streetlightCount = 11 * 2 * 11;
    const poleInstances = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.11, 5.6, 8), poleMat, streetlightCount);
    const armInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.09, 0.09), poleMat, streetlightCount);
    const lampInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.16, 0.3), lampMat, streetlightCount);
    const streetlightDummy = new THREE.Object3D();
    let streetlightIndex = 0;
    for (let i = -5; i <= 5; i++) {
      for (const side of [-1, 1]) {
        const x = i * 44 + side * 11.2;
        for (let z = -220; z <= 220; z += 44) {
          streetlightDummy.position.set(x, 2.8, z);
          streetlightDummy.rotation.set(0, 0, 0);
          streetlightDummy.scale.set(1, 1, 1);
          streetlightDummy.updateMatrix();
          poleInstances.setMatrixAt(streetlightIndex, streetlightDummy.matrix);
          streetlightDummy.position.set(x + side * 0.55, 5.45, z);
          streetlightDummy.rotation.z = side * -0.06;
          streetlightDummy.updateMatrix();
          armInstances.setMatrixAt(streetlightIndex, streetlightDummy.matrix);
          streetlightDummy.position.set(x + side * 1.0, 5.35, z);
          streetlightDummy.rotation.set(0, 0, 0);
          streetlightDummy.updateMatrix();
          lampInstances.setMatrixAt(streetlightIndex, streetlightDummy.matrix);
          streetlightIndex++;
        }
      }
    }
    for (const instances of [poleInstances, armInstances, lampInstances]) {
      instances.count = streetlightIndex;
      instances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      instances.instanceMatrix.needsUpdate = true;
      instances.castShadow = false;
      instances.receiveShadow = true;
    }
    scene.add(poleInstances, armInstances, lampInstances);

    // Low-cost roadside assets: all repeated pieces are instanced to preserve frame rate.
    const streetMetal = new THREE.MeshStandardMaterial({ color: 0x343d40, metalness: 0.62, roughness: 0.48 });
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x806044, roughness: 0.82 });
    const binMat = new THREE.MeshStandardMaterial({ color: 0x526b68, metalness: 0.38, roughness: 0.72 });
    const shelterGlass = new THREE.MeshPhysicalMaterial({ color: 0x9bb8bd, roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.34, side: THREE.DoubleSide });
    const signalRed = new THREE.MeshStandardMaterial({ color: 0x641f20, emissive: 0xff2424, emissiveIntensity: 0.65 });
    const signalAmber = new THREE.MeshStandardMaterial({ color: 0x6b4b19, emissive: 0xffa51e, emissiveIntensity: 0.55 });
    const signalGreen = new THREE.MeshStandardMaterial({ color: 0x174d31, emissive: 0x25df75, emissiveIntensity: 0.65 });
    const benchLegs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.48, 0.09), streetMetal, 48);
    const benchSeats = new THREE.InstancedMesh(new THREE.BoxGeometry(1.65, 0.12, 0.48), benchWood, 24);
    const benchBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.65, 0.52, 0.1), benchWood, 24);
    const binBodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.29, 0.78, 10), binMat, 24);
    const binLids = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.27, 0.27, 0.08, 10), streetMetal, 24);
    const shelterPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 2.35, 0.1), streetMetal, 24);
    const shelterRoofs = new THREE.InstancedMesh(new THREE.BoxGeometry(3.5, 0.14, 1.55), streetMetal, 6);
    const shelterPanels = new THREE.InstancedMesh(new THREE.BoxGeometry(3.35, 1.8, 0.045), shelterGlass, 6);
    const shelterBenches = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 0.12, 0.48), benchWood, 6);
    const signalPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.095, 3.8, 8), streetMetal, 12);
    const signalBoxes = new THREE.InstancedMesh(new RoundedBoxGeometry(0.38, 0.95, 0.3, 3, 0.06), streetMetal, 12);
    const signalLenses = [
      new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), signalRed, 12),
      new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), signalAmber, 12),
      new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), signalGreen, 12),
    ];
    const propDummy = new THREE.Object3D();
    const place = (mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, yaw = 0) => {
      propDummy.position.set(x, y, z);
      propDummy.rotation.set(0, yaw, 0);
      propDummy.scale.set(sx, sy, sz);
      propDummy.updateMatrix();
      mesh.setMatrixAt(index, propDummy.matrix);
    };
    let benchCount = 0, binCount = 0, shelterCount = 0, signalCount = 0;
    const addBench = (x: number, z: number, yaw = 0) => {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const legOffsets: [number, number][] = [[-0.62, -0.12], [0.62, -0.12], [-0.62, 0.12], [0.62, 0.12]];
      legOffsets.forEach(([lx, lz], i) => place(benchLegs, benchCount * 4 + i, x + lx * c - lz * sn, 0.25, z + lx * sn + lz * c, 1, 1, 1, yaw));
      place(benchSeats, benchCount, x, 0.52, z, 1, 1, 1, yaw);
      place(benchBacks, benchCount, x - Math.sin(yaw) * 0.2, 0.86, z + Math.cos(yaw) * 0.2, 1, 1, 1, yaw);
      benchCount++;
    };
    const addBin = (x: number, z: number) => {
      place(binBodies, binCount, x, 0.42, z);
      place(binLids, binCount, x, 0.84, z);
      binCount++;
    };
    // Park seating and bins.
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      addBench(22 + Math.cos(angle) * 15, -22 + Math.sin(angle) * 15, -angle);
      if (i % 2 === 0) addBin(22 + Math.cos(angle) * 11, -22 + Math.sin(angle) * 11);
    }
    for (let i = 0; i < 4; i++) addBench(-88 + (i - 1.5) * 7, 111, Math.PI);
    // Six bus shelters on selected arterial sidewalks, with open street-facing sides.
    for (const [x, z, yaw] of [[-98, -204, 0], [98, -116, Math.PI], [-98, 16, 0], [98, 104, Math.PI], [-98, 192, 0], [98, 236, Math.PI]] as number[][]) {
      const c = shelterCount++;
      place(shelterPosts, c * 4, x - 1.65, 1.17, z - 0.7, 1, 1, 1, yaw);
      place(shelterPosts, c * 4 + 1, x + 1.65, 1.17, z - 0.7, 1, 1, 1, yaw);
      place(shelterPosts, c * 4 + 2, x - 1.65, 1.17, z + 0.7, 1, 1, 1, yaw);
      place(shelterPosts, c * 4 + 3, x + 1.65, 1.17, z + 0.7, 1, 1, 1, yaw);
      place(shelterRoofs, c, x, 2.38, z, 1, 1, 1, yaw);
      place(shelterPanels, c, x, 1.22, z - 0.68, 1, 1, 1, yaw);
      place(shelterBenches, c, x, 0.55, z + 0.05, 1, 1, 1, yaw);
      addBin(x + 2.25, z + 0.3);
    }
    // Traffic signals are placed at a handful of major junctions, not every crossing.
    for (const [x, z, yaw] of [[-11, -132, 0], [11, -44, Math.PI], [-11, 44, 0], [11, 132, Math.PI], [-55, 0, Math.PI / 2], [55, 88, -Math.PI / 2]] as number[][]) {
      const c = signalCount++;
      place(signalPoles, c, x, 1.9, z, 1, 1, 1);
      place(signalBoxes, c, x + Math.sin(yaw) * 0.22, 3.35, z + Math.cos(yaw) * 0.22, 1, 1, 1, yaw);
      for (let lens = 0; lens < 3; lens++) place(signalLenses[lens], c, x + Math.sin(yaw) * 0.42, 3.66 - lens * 0.3, z + Math.cos(yaw) * 0.42, 1, 1, 1, yaw);
    }
    for (const mesh of [benchLegs, benchSeats, benchBacks, binBodies, binLids, shelterPosts, shelterRoofs, shelterPanels, shelterBenches, signalPoles, signalBoxes, ...signalLenses]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    benchLegs.count = benchCount * 4;
    benchSeats.count = benchCount;
    benchBacks.count = benchCount;
    binBodies.count = binCount;
    binLids.count = binCount;
    shelterPosts.count = shelterCount * 4;
    shelterRoofs.count = shelterCount;
    shelterPanels.count = shelterCount;
    shelterBenches.count = shelterCount;
    signalPoles.count = signalCount;
    signalBoxes.count = signalCount;
    signalLenses.forEach((mesh) => { mesh.count = signalCount; });
    scene.add(benchLegs, benchSeats, benchBacks, binBodies, binLids, shelterPosts, shelterRoofs, shelterPanels, shelterBenches, signalPoles, signalBoxes, ...signalLenses);

    // Small utility and safety details make intersections and sidewalks read like lived-in streets.
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0x4b5558, metalness: 0.58, roughness: 0.48 });
    const bollardCapMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a5, roughness: 0.7 });
    const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xb34c37, metalness: 0.28, roughness: 0.62 });
    const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x62736d, metalness: 0.3, roughness: 0.72 });
    const roadSignMat = new THREE.MeshStandardMaterial({ color: 0x315b62, roughness: 0.82 });
    const bollardBodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.15, 0.82, 10), bollardMat, 72);
    const bollardCaps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.125, 0.125, 0.09, 10), bollardCapMat, 72);
    const hydrantBodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 0.72, 10), hydrantMat, 16);
    const hydrantCaps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 10, 8), hydrantMat, 16);
    const hydrantOutletGeometry = new THREE.CylinderGeometry(0.085, 0.085, 0.22, 8);
    hydrantOutletGeometry.rotateZ(Math.PI / 2);
    const hydrantOutlets = new THREE.InstancedMesh(hydrantOutletGeometry, bollardCapMat, 32);
    const cabinetBodies = new THREE.InstancedMesh(new RoundedBoxGeometry(0.78, 1.08, 0.62, 3, 0.07), cabinetMat, 18);
    const cabinetDoors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.82, 0.48), bollardMat, 18);
    const roadSignPosts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.055, 2.5, 7), streetMetal, 16);
    const roadSignBoards = new THREE.InstancedMesh(new RoundedBoxGeometry(1.15, 0.58, 0.08, 3, 0.06), roadSignMat, 16);
    const roadsideDummy = new THREE.Object3D();
    const setRoadside = (mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, yaw = 0) => {
      roadsideDummy.position.set(x, y, z);
      roadsideDummy.rotation.set(0, yaw, 0);
      roadsideDummy.scale.set(1, 1, 1);
      roadsideDummy.updateMatrix();
      mesh.setMatrixAt(index, roadsideDummy.matrix);
    };
    let bollardCount = 0, hydrantCount = 0, cabinetCount = 0, signCount = 0;
    // Bollard pairs protect pedestrian corners without forming continuous barriers.
    for (const [x, z] of [[-10, -46], [10, -46], [-10, 46], [10, 46], [-54, 2], [-54, -2], [54, 86], [54, 90], [-98, -42], [98, 42], [-142, 130], [142, -130]] as number[][]) {
      for (const offset of [-0.72, 0.72]) {
        const index = bollardCount++;
        setRoadside(bollardBodies, index, x + offset, 0.42, z);
        setRoadside(bollardCaps, index, x + offset, 0.86, z);
      }
    }
    // Fire hydrants and electrical cabinets are spaced along selected blocks.
    for (const [x, z] of [[-19, -86], [19, -174], [-63, 86], [63, 174], [-151, -42], [151, 42], [-239, 130], [239, -130]] as number[][]) {
      const i = hydrantCount++;
      setRoadside(hydrantBodies, i, x, 0.39, z);
      setRoadside(hydrantCaps, i, x, 0.78, z);
      for (const side of [-1, 1]) {
        const outlet = (hydrantCount - 1) * 2 + (side === 1 ? 1 : 0);
        setRoadside(hydrantOutlets, outlet, x + side * 0.2, 0.46, z, Math.PI / 2);
      }
    }
    for (const [x, z, yaw] of [[-19, -130, 0], [19, -42, Math.PI], [-63, 130, 0], [63, 218, Math.PI], [-195, 42, Math.PI / 2], [195, -42, -Math.PI / 2]] as number[][]) {
      const i = cabinetCount++;
      setRoadside(cabinetBodies, i, x, 0.54, z, yaw);
      setRoadside(cabinetDoors, i, x + Math.sin(yaw) * 0.32, 0.55, z + Math.cos(yaw) * 0.32, yaw);
    }
    // Neighbourhood direction boards at a few major junctions.
    for (const [x, z, yaw] of [[-10, -132, 0], [10, 44, Math.PI], [-98, 0, Math.PI / 2], [98, 88, -Math.PI / 2]] as number[][]) {
      const i = signCount++;
      setRoadside(roadSignPosts, i, x, 1.25, z, yaw);
      setRoadside(roadSignBoards, i, x, 2.45, z, yaw);
    }
    bollardBodies.count = bollardCount;
    bollardCaps.count = bollardCount;
    hydrantBodies.count = hydrantCount;
    hydrantCaps.count = hydrantCount;
    hydrantOutlets.count = 16;
    cabinetBodies.count = cabinetCount;
    cabinetDoors.count = cabinetCount;
    roadSignPosts.count = signCount;
    roadSignBoards.count = signCount;
    for (const mesh of [bollardBodies, bollardCaps, hydrantBodies, hydrantCaps, hydrantOutlets, cabinetBodies, cabinetDoors, roadSignPosts, roadSignBoards]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(bollardBodies, bollardCaps, hydrantBodies, hydrantCaps, hydrantOutlets, cabinetBodies, cabinetDoors, roadSignPosts, roadSignBoards);

    // A landscaped centre median breaks up the long avenue while leaving junctions open.
    const medianCurbMat = new THREE.MeshStandardMaterial({ color: 0x8a887c, roughness: 0.96 });
    const medianSoilMat = new THREE.MeshStandardMaterial({ color: 0x4e5b3e, roughness: 1 });
    const medianPlantMat = new THREE.MeshStandardMaterial({ color: 0x477044, roughness: 0.98 });
    const medianCurb = new THREE.InstancedMesh(new THREE.BoxGeometry(28, 0.22, 1.45), medianCurbMat, 12);
    const medianSoil = new THREE.InstancedMesh(new THREE.BoxGeometry(27.7, 0.08, 1.18), medianSoilMat, 12);
    const medianPlants = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 1), medianPlantMat, 96);
    let medianPlantCount = 0;
    const medianDummy = new THREE.Object3D();
    for (let segment = 0; segment < 12; segment++) {
      const x = -242 + segment * 44;
      medianDummy.position.set(x, 0.11, 0);
      medianDummy.rotation.set(0, 0, 0);
      medianDummy.scale.set(1, 1, 1);
      medianDummy.updateMatrix();
      medianCurb.setMatrixAt(segment, medianDummy.matrix);
      medianDummy.position.y = 0.24;
      medianDummy.scale.set(1, 1, 1);
      medianDummy.updateMatrix();
      medianSoil.setMatrixAt(segment, medianDummy.matrix);
      for (let plantIndex = 0; plantIndex < 8; plantIndex++) {
        const px = x - 11.5 + plantIndex * 3.25;
        const pz = plantIndex % 2 === 0 ? -0.18 : 0.18;
        const scale = 0.62 + (plantIndex % 3) * 0.12;
        medianDummy.position.set(px, 0.42 * scale, pz);
        medianDummy.scale.set(scale * 1.1, scale * 0.85, scale);
        medianDummy.rotation.set(0, plantIndex * 0.7, 0);
        medianDummy.updateMatrix();
        medianPlants.setMatrixAt(medianPlantCount++, medianDummy.matrix);
      }
    }
    medianCurb.count = 12;
    medianSoil.count = 12;
    medianPlants.count = medianPlantCount;
    for (const mesh of [medianCurb, medianSoil, medianPlants]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(medianCurb, medianSoil, medianPlants);

    // Zebra crossings and stop bars give major intersections readable pedestrian priority.
    const crosswalkMat = new THREE.MeshStandardMaterial({ color: 0xd8d8ce, roughness: 0.88 });
    const stopLineMat = new THREE.MeshStandardMaterial({ color: 0xc9c9bd, roughness: 0.9 });
    // Each zebra bar spans the full road width; the bars are spaced along
    // the crossing direction instead of overlapping lengthwise.
    const crosswalkAcrossX = new THREE.InstancedMesh(new THREE.BoxGeometry(14.2, 0.035, 0.42), crosswalkMat, 168);
    const crosswalkAcrossZ = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.035, 14.2), crosswalkMat, 168);
    const stopLinesAcrossX = new THREE.InstancedMesh(new THREE.BoxGeometry(14.2, 0.04, 0.2), stopLineMat, 12);
    const stopLinesAcrossZ = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.04, 14.2), stopLineMat, 12);
    const crossDummy = new THREE.Object3D();
    let crossXCount = 0, crossZCount = 0, stopXCount = 0, stopZCount = 0;
    const crossings: [number, number][] = [[-132, -44], [-44, 44], [44, 132], [132, -132], [-220, 0], [220, 88]];
    for (const [cx, cz] of crossings) {
      // Crossings on the north/south approaches of the vertical road.
      for (const approach of [-1, 1]) {
        const z = cz + approach * 5.1;
        for (let stripe = -3; stripe <= 3; stripe++) {
          crossDummy.position.set(cx + stripe * 0.82, 0.045, z);
          crossDummy.rotation.set(0, 0, 0);
          crossDummy.scale.set(1, 1, 1);
          crossDummy.updateMatrix();
          crosswalkAcrossX.setMatrixAt(crossZCount++, crossDummy.matrix);
        }
        crossDummy.position.set(cx, 0.047, cz + approach * 8.35);
        crossDummy.updateMatrix();
        stopLinesAcrossX.setMatrixAt(stopXCount++, crossDummy.matrix);
      }
      // Crossings on the east/west approaches of the horizontal road.
      for (const approach of [-1, 1]) {
        const x = cx + approach * 5.1;
        for (let stripe = -3; stripe <= 3; stripe++) {
          crossDummy.position.set(x, 0.045, cz + stripe * 0.82);
          crossDummy.rotation.set(0, 0, 0);
          crossDummy.scale.set(1, 1, 1);
          crossDummy.updateMatrix();
          crosswalkAcrossZ.setMatrixAt(crossXCount++, crossDummy.matrix);
        }
        crossDummy.position.set(cx + approach * 8.35, 0.047, cz);
        crossDummy.updateMatrix();
        stopLinesAcrossZ.setMatrixAt(stopZCount++, crossDummy.matrix);
      }
    }
    crosswalkAcrossX.count = crossXCount;
    crosswalkAcrossZ.count = crossZCount;
    stopLinesAcrossX.count = stopXCount;
    stopLinesAcrossZ.count = stopZCount;
    for (const mesh of [crosswalkAcrossX, crosswalkAcrossZ, stopLinesAcrossX, stopLinesAcrossZ]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(crosswalkAcrossX, crosswalkAcrossZ, stopLinesAcrossX, stopLinesAcrossZ);

    // Low-density ambient traffic follows the long east-west avenue.
    const parkedCars = [
      createCar(scene, -3.8, 13, 0x9d3f35, 0),
      createCar(scene, 4.0, -31, 0x425e70, Math.PI),
      createCar(scene, 49, 3.5, 0xc1b9a7, Math.PI / 2),
      createCar(scene, -47, -8, 0x343b45, -Math.PI / 2),
      createCar(scene, 92, 48, 0x8b6b45, 0),
    ];
    const traffic = [
      createCar(scene, -210, -4.1, 0x547b91, Math.PI / 2),
      createCar(scene, -80, 4.1, 0xb6a28b, -Math.PI / 2),
      createCar(scene, 65, -4.1, 0x9b5145, Math.PI / 2),
      createCar(scene, 205, 4.1, 0x626c62, -Math.PI / 2),
    ];
    primaryDriveableCar = parkedCars[0];
    const allCars = [...parkedCars, ...traffic];
    const vehicleState = new Map<THREE.Group, { speed: number }>();
    allCars.forEach((car) => vehicleState.set(car, { speed: 0 }));
    let activeVehicle: THREE.Group | null = null;
    const persistPlayerPosition = () => {
      try {
        const actor = activeVehicle ?? avatar.root;
        const current = JSON.parse(window.localStorage.getItem("vikram-world-settings-v1") || "{}") as Record<string, unknown>;
        const position = { x: THREE.MathUtils.clamp(actor.position.x, -130, 130), z: THREE.MathUtils.clamp(actor.position.z, -130, 130), heading: activeVehicle ? activeVehicle.rotation.y : inputRef.current.cameraYaw };
        savedPlayerPositionRef.current = position;
        window.localStorage.setItem("vikram-world-settings-v1", JSON.stringify({ ...current, playerPosition: position }));
      } catch (error) {
        console.warn("Could not save player position to local storage.", error);
      }
    };
    const carHalfWidth = 1.18, carHalfLength = 2.35;

    // A wide waterfront opens up the edge of the city.
    const water = new THREE.Mesh(new THREE.PlaneGeometry(760, 150), new THREE.MeshStandardMaterial({ color: 0x47798b, roughness: 0.24, metalness: 0.18 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.18, -325);
    scene.add(water);
    const promenade = new THREE.Mesh(new THREE.PlaneGeometry(620, 14), pavement);
    promenade.rotation.x = -Math.PI / 2;
    promenade.position.set(0, 0.025, -250);
    scene.add(promenade);
    cityGroundMeshes.push(promenade);

    // Finger piers follow the Embarcadero waterfront pattern and extend into the bay.
    const pierDeckMaterial = new THREE.MeshStandardMaterial({ color: 0x827b6e, roughness: 0.88 });
    const pierEdgeMaterial = new THREE.MeshStandardMaterial({ color: 0x4e5b60, metalness: 0.62, roughness: 0.42 });
    const pierWarehouseMaterial = new THREE.MeshStandardMaterial({ color: 0xb7a58d, roughness: 0.84 });
    const pierRoofMaterial = new THREE.MeshStandardMaterial({ color: 0x525b5e, metalness: 0.34, roughness: 0.68 });
    const pierCenters = [-252, -168, -84, 0, 84, 168, 252];
    pierCenters.forEach((x, index) => {
      const length = index % 3 === 0 ? 76 : 62;
      const pierDeck = addBox(scene, x, 0.18, -292, 17, 0.48, length, pierDeckMaterial, false);
      cityGroundMeshes.push(pierDeck);
      addBox(scene, x - 8.35, 0.35, -292, 0.28, 0.7, length, pierEdgeMaterial, false);
      addBox(scene, x + 8.35, 0.35, -292, 0.28, 0.7, length, pierEdgeMaterial, false);
      for (let post = 0; post < 8; post++) {
        const z = -264 - post * 8;
        addBox(scene, x - 8.55, 0.72, z, 0.42, 1.25, 0.42, pierEdgeMaterial, false);
        addBox(scene, x + 8.55, 0.72, z, 0.42, 1.25, 0.42, pierEdgeMaterial, false);
      }
      if (index % 2 === 0) {
        const warehouseWidth = 10.5;
        const warehouseDepth = 22 + (index % 3) * 4;
        addBox(scene, x, 2.2, -291, warehouseWidth, 4.0, warehouseDepth, pierWarehouseMaterial, true);
        addBox(scene, x, 4.28, -291, warehouseWidth + 0.6, 0.22, warehouseDepth + 0.6, pierRoofMaterial, false);
      }
      for (let lamp = 0; lamp < 4; lamp++) {
        const z = -270 - lamp * 15;
        addBox(scene, x - 6.5, 2.4, z, 0.16, 4.6, 0.16, pierEdgeMaterial, false);
        addBox(scene, x - 6.5, 4.72, z, 1.25, 0.12, 0.34, pierRoofMaterial, false);
      }
    });
    for (let x = -290; x <= 290; x += 9) {
      windTrees.push(createTree(scene, x, -242, 0.9, trunkMat, leafMat));
    }

    // Continuous waterfront safety railing separates the promenade from the shoreline.
    const railMat = new THREE.MeshStandardMaterial({ color: 0x4d5a5d, metalness: 0.72, roughness: 0.32 });
    const railPostMat = new THREE.MeshStandardMaterial({ color: 0x687477, metalness: 0.68, roughness: 0.38 });
    const railPosts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 1.18, 0.11), railPostMat, 156);
    const railTop = new THREE.InstancedMesh(new THREE.BoxGeometry(28.1, 0.1, 0.1), railMat, 22);
    const railMid = new THREE.InstancedMesh(new THREE.BoxGeometry(28.1, 0.075, 0.075), railMat, 22);
    const railDummy = new THREE.Object3D();
    let railPostCount = 0;
    for (let i = 0; i < 22; i++) {
      const startX = -294 + i * 28;
      railDummy.position.set(startX + 14, 1.15, -256);
      railDummy.rotation.set(0, 0, 0);
      railDummy.scale.set(1, 1, 1);
      railDummy.updateMatrix();
      railTop.setMatrixAt(i, railDummy.matrix);
      railDummy.position.y = 0.72;
      railDummy.updateMatrix();
      railMid.setMatrixAt(i, railDummy.matrix);
      for (let post = 0; post <= (i === 21 ? 7 : 6); post++) {
        const x = startX + post * 4;
        railDummy.position.set(x, 0.59, -256);
        railDummy.updateMatrix();
        railPosts.setMatrixAt(railPostCount++, railDummy.matrix);
      }
    }
    railPosts.count = railPostCount;
    railTop.count = 22;
    railMid.count = 22;
    for (const mesh of [railPosts, railTop, railMid]) {
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
    scene.add(railPosts, railTop, railMid);

    // This generated environment is the primary city, not a hidden fallback.
    cityAssetLoaded = true;
    scene.updateMatrixWorld(true);
    lastValidCityGroundHeight = getCityGroundHeight(0, -220);
    resolveCityAssetReady();
    setCityLoading(false);

    const avatar = createAvatar(scene);
    maleCharacterPartsRef.current = [...avatar.root.children];
    // Start on the waterfront side of the city, close to the port promenade.
    const savedPlayerPosition = savedPlayerPositionRef.current;
    avatar.root.position.set(savedPlayerPosition?.x ?? 0, 0, savedPlayerPosition?.z ?? -220);
    if (savedPlayerPosition) inputRef.current.cameraYaw = savedPlayerPosition.heading;
    let playerAnimationMixer: THREE.AnimationMixer | null = null;
    let playerIdleAction: THREE.AnimationAction | null = null;
    let playerWalkAction: THREE.AnimationAction | null = null;
    let playerRunAction: THREE.AnimationAction | null = null;
    let activePlayerAction: THREE.AnimationAction | null = null;
    const playerModelLoader = new GLTFLoader();
    playerModelLoader.load(
      "https://cdn.jsdelivr.net/gh/mrdoob/three.js@dev/examples/models/gltf/RobotExpressive/RobotExpressive.glb",
      (gltf) => {
        if (worldDisposed) return;
        const model = gltf.scene;
        model.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        const bounds = new THREE.Box3().setFromObject(model);
        const modelHeight = Math.max(0.001, bounds.getSize(new THREE.Vector3()).y);
        model.scale.setScalar(2.05 / modelHeight);
        model.updateMatrixWorld(true);
        const fittedBounds = new THREE.Box3().setFromObject(model);
        model.position.y -= fittedBounds.min.y;
        model.visible = characterSelectionRef.current === "robot";
        characterModelRef.current = model;
        avatar.root.add(model);
        playerAnimationMixer = new THREE.AnimationMixer(model);
        const findClip = (names: string[]) => gltf.animations.find((clip) =>
          names.some((name) => clip.name.toLowerCase() === name.toLowerCase()),
        );
        const idleClip = findClip(["Idle"]);
        const walkClip = findClip(["Walking", "Walk"]);
        const runClip = findClip(["Running", "Run"]);
        if (idleClip) playerIdleAction = playerAnimationMixer.clipAction(idleClip);
        if (walkClip) playerWalkAction = playerAnimationMixer.clipAction(walkClip);
        if (runClip) playerRunAction = playerAnimationMixer.clipAction(runClip);
        activePlayerAction = playerIdleAction ?? playerWalkAction ?? playerRunAction;
        activePlayerAction?.play();
      },
      undefined,
      (error) => console.warn("Animated player model failed to load; keeping the built-in character.", error),
    );
    // Keep the last confirmed on-foot position as a recovery point for vehicle exits.
    const lastOnFootPosition = avatar.root.position.clone();
    const staticObstacleBoxes: THREE.Box3[] = [];
    // Cars use rotated world-space bounds, refreshed every frame for moving traffic.
    const carBounds = new Map<THREE.Group, THREE.Box3>();
    [...parkedCars, ...traffic].forEach((car) => carBounds.set(car, new THREE.Box3()));
    windTrees.forEach((tree) => {
      const x = tree.position.x, z = tree.position.z;
      staticObstacleBoxes.push(new THREE.Box3(new THREE.Vector3(x - 0.72, 0, z - 0.72), new THREE.Vector3(x + 0.72, 3.5, z + 0.72)));
    });
    const addVehicleObstacle = (x: number, z: number, halfX: number, halfZ: number, height: number) => {
      staticObstacleBoxes.push(new THREE.Box3(
        new THREE.Vector3(x - halfX, 0, z - halfZ),
        new THREE.Vector3(x + halfX, height, z + halfZ),
      ));
    };
    // Street furniture and fixed roadside structures also block cars; without
    // these proxies vehicles could pass through lamps, shelters and signals.
    for (let row = -5; row <= 5; row++) {
      for (const side of [-1, 1]) {
        const x = row * 44 + side * 11.2;
        for (let z = -220; z <= 220; z += 44) addVehicleObstacle(x, z, 0.22, 0.22, 5.6);
      }
    }
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      addVehicleObstacle(22 + Math.cos(angle) * 15, -22 + Math.sin(angle) * 15, 1.0, 0.55, 1.05);
      if (i % 2 === 0) addVehicleObstacle(22 + Math.cos(angle) * 11, -22 + Math.sin(angle) * 11, 0.34, 0.34, 0.9);
    }
    for (let i = 0; i < 4; i++) addVehicleObstacle(-88 + (i - 1.5) * 7, 111, 1.0, 0.5, 1.0);
    for (const [x, z] of [[-98, -204], [98, -116], [-98, 16], [98, 104], [-98, 192], [98, 236]] as [number, number][]) {
      addVehicleObstacle(x, z, 2.0, 1.0, 2.6);
      addVehicleObstacle(x + 2.25, z + 0.3, 0.34, 0.34, 0.9);
    }
    for (const [x, z] of [[-11, -132], [11, -44], [-11, 44], [11, 132], [-55, 0], [55, 88]] as [number, number][]) addVehicleObstacle(x, z, 0.3, 0.3, 4.0);
    for (const [x, z] of [[-19, -86], [19, -174], [-63, 86], [63, 174], [-151, -42], [151, 42], [-239, 130], [239, -130]] as [number, number][]) addVehicleObstacle(x, z, 0.34, 0.34, 0.9);
    for (const [x, z] of [[-19, -130], [19, -42], [-63, 130], [63, 218], [-195, 42], [195, -42]] as [number, number][]) addVehicleObstacle(x, z, 0.48, 0.42, 1.15);
    for (const [x, z] of [[-10, -132], [10, 44], [-98, 0], [98, 88]] as [number, number][]) addVehicleObstacle(x, z, 0.7, 0.45, 2.8);
    for (const [x, z] of [[-10, -46], [10, -46], [-10, 46], [10, 46], [-54, 2], [-54, -2], [54, 86], [54, 90], [-98, -42], [98, 42], [-142, 130], [142, -130]] as [number, number][]) {
      addVehicleObstacle(x - 0.72, z, 0.16, 0.16, 0.9);
      addVehicleObstacle(x + 0.72, z, 0.16, 0.16, 0.9);
    }
    // Spatial buckets keep collision checks local instead of scanning every prop.
    // movement needs to scan every static obstacle in the entire city.
    const staticObstacleBuckets = new Map<string, THREE.Box3[]>();
    for (const collider of staticObstacleBoxes) {
      const center = collider.getCenter(new THREE.Vector3());
      const key = `${Math.round(center.x / 44)},${Math.round(center.z / 44)}`;
      const bucket = staticObstacleBuckets.get(key);
      if (bucket) bucket.push(collider);
      else staticObstacleBuckets.set(key, [collider]);
    }
    let rapierCharacterPhysics: RapierCharacterPhysics | null = null;
    let characterPhysicsDisposed = false;
    // Initialize after all static building and tree colliders have been generated.
    // Keep the existing resolver as a fallback if Rapier WASM initialization fails.
    void cityAssetReady
      .then(() => {
        const startGroundY = getCityGroundHeight(avatar.root.position.x, avatar.root.position.z);
        lastValidCityGroundHeight = startGroundY;
        characterGroundY = startGroundY;
        avatar.root.position.y = startGroundY;
        avatar.root.updateMatrixWorld(true);
        return createRapierCharacterPhysics(buildingColliders, staticObstacleBoxes, cityGroundMeshes, avatar.root.position.x, avatar.root.position.z, startGroundY);
      })
      .then((physics) => {
        if (!physics) return;
        if (characterPhysicsDisposed) physics.dispose();
        else rapierCharacterPhysics = physics;
      })
      .catch((error) => console.warn("Rapier character physics unavailable; using fallback collision.", error));

    const clock = new THREE.Clock();
    let characterGroundY = avatar.root.position.y;
    let jumpVelocity = 0;
    let jumpHeight = 0;
    let frame = 0;
    let walkPhase = 0;
    let mapTelemetryAccumulator = 0;
    let positionSaveAccumulator = 0;
    const desiredCamera = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const right = new THREE.Vector3();
    const move = new THREE.Vector3();
    const nextPosition = new THREE.Vector3();
    const playerBounds = new THREE.Box3();
    const characterVelocity = new THREE.Vector3();
    const desiredCharacterVelocity = new THREE.Vector3();

    const resize = () => {
      const width = mount.clientWidth;
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCapRef.current));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    // Use physical key codes as the primary mapping so desktop controls work
    // consistently across keyboard layouts and browsers.
    const getControlKey = (event: KeyboardEvent) => {
      const codeMap: Record<string, string> = {
        KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d",
        ArrowUp: "arrowup", ArrowDown: "arrowdown",
        ArrowLeft: "arrowleft", ArrowRight: "arrowright",
        ShiftLeft: "shift", ShiftRight: "shift", Space: " ",
        KeyE: "e", KeyC: "c", KeyZ: "z", KeyX: "x",
      };
      return codeMap[event.code] ?? event.key.toLowerCase();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      const key = getControlKey(event);
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " ", "shift"].includes(key)) {
        event.preventDefault();
        inputRef.current.keys[key] = true;
      }
      if (key === "w" && !event.repeat) {
        const now = performance.now();
        if (now - (inputRef.current.lastForwardTap ?? 0) < 320) {
          inputRef.current.keys.shift = true;
          inputRef.current.doubleTapSprint = true;
        }
        inputRef.current.lastForwardTap = now;
      }
      if (key === " " && !event.repeat) inputRef.current.jumpRequested = true;
      if (key === "c" && !event.repeat) setPosture((current) => current === "crouch" ? "stand" : "crouch");
      if (key === "z" && !event.repeat) setPosture((current) => current === "prone" ? "stand" : "prone");
      if (key === "x" && !event.repeat) setPosture((current) => current === "sit" ? "stand" : "sit");
      if (key === "e" && !event.repeat) {
        event.preventDefault();
        inputRef.current.vehicleAction = true;
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      const key = getControlKey(event);
      inputRef.current.keys[key] = false;
      if (key === "w" && inputRef.current.doubleTapSprint) {
        inputRef.current.keys.shift = false;
        inputRef.current.doubleTapSprint = false;
      }
    };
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
      void worldAudio?.resume().then(() => { if (audioPrefsRef.current.musicEnabled) worldAudio?.playTrack(audioPrefsRef.current.musicTrack); });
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
        input.cameraYaw -= dx * 0.007 * input.lookSensitivity;
        input.cameraPitch = THREE.MathUtils.clamp(input.cameraPitch + dy * 0.005 * input.lookSensitivity * (input.invertLookY ? -1 : 1), -0.18, 0.78);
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
        input.cameraYaw -= dx * 0.007 * input.lookSensitivity;
        input.cameraPitch = THREE.MathUtils.clamp(input.cameraPitch + dy * 0.005 * input.lookSensitivity * (input.invertLookY ? -1 : 1), -0.18, 0.78);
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
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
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
    let ambientAccumulator = 0;
    let shadowAccumulator = 0;
    let resolutionSampleTime = 0;
    let resolutionSampleFrames = 0;
    const animate = () => {
      if (!pageVisible) return;
      frame = requestAnimationFrame(animate);
      const rawDelta = clock.getDelta();
      const delta = Math.min(rawDelta, 0.04);
      const elapsed = clock.elapsedTime;
      // Dynamic resolution preserves smooth frame pacing on mobile and desktop.
      resolutionSampleTime += rawDelta;
      resolutionSampleFrames += 1;
      if (resolutionSampleTime >= 1.25) {
        const averageFrameTime = resolutionSampleTime / Math.max(1, resolutionSampleFrames);
        const devicePixelRatio = window.devicePixelRatio || 1;
        const maxRatio = Math.min(devicePixelRatio, pixelRatioCapRef.current);
        const minRatio = Math.min(maxRatio, 1.15);
        let nextRatio = adaptivePixelRatioRef.current;
        if (averageFrameTime > 0.019) nextRatio = Math.max(minRatio, nextRatio - 0.12);
        else if (averageFrameTime < 0.016) nextRatio = Math.min(maxRatio, nextRatio + 0.04);
        if (Math.abs(nextRatio - adaptivePixelRatioRef.current) >= 0.035) {
          adaptivePixelRatioRef.current = nextRatio;
          renderer.setPixelRatio(nextRatio);
        }
        resolutionSampleTime = 0;
        resolutionSampleFrames = 0;
      }
      ambientAccumulator += delta;
      shadowAccumulator += delta;
      clouds.forEach((cloud, index) => {
        cloud.position.x += delta * (0.7 + (index % 3) * 0.18);
        if (cloud.position.x > 330) cloud.position.x = -330;
      });
      // Particles and foliage are intentionally updated at 12 Hz; the camera and
      // player remain full-rate while avoiding needless per-frame CPU/GPU uploads.
      if (ambientAccumulator >= 1 / 12) {
        const ambientDelta = ambientAccumulator;
        ambientAccumulator = 0;
        const moteAttribute = moteGeometry.getAttribute("position") as THREE.BufferAttribute;
        const positions = moteAttribute.array as Float32Array;
        for (let i = 0; i < moteCount; i++) {
          const offset = i * 3;
          positions[offset + 1] += ambientDelta * moteDrift[i];
          positions[offset] += Math.sin(elapsed * 0.35 + i) * ambientDelta * 0.12;
          if (positions[offset + 1] > 13) {
            positions[offset] = (Math.random() - 0.5) * 34;
            positions[offset + 1] = 0.8;
            positions[offset + 2] = (Math.random() - 0.5) * 34;
          }
        }
        moteAttribute.needsUpdate = true;
        windTrees.forEach((tree, index) => {
          tree.rotation.z = Math.sin(elapsed * 0.72 + index * 0.61) * 0.018;
          tree.rotation.x = Math.cos(elapsed * 0.58 + index * 0.47) * 0.012;
        });
      }
      motes.position.set(avatar.root.position.x, 0, avatar.root.position.z);
      // Traffic loops through the avenue in opposite directions.
      traffic.forEach((car, index) => {
        const direction = index % 2 === 0 ? 1 : -1;
        const trafficSpeed = direction * (index % 2 === 0 ? 5.2 : 4.4);
        car.position.x += trafficSpeed * delta;
        vehicleState.get(car)!.speed = trafficSpeed;
        if (car.position.x > 315) car.position.x = -315;
        if (car.position.x < -315) car.position.x = 315;
      });
      water.position.y = -0.12 + Math.sin(elapsed * 0.7) * 0.025;
      waterMaterial.roughness = 0.25 + (Math.sin(elapsed * 0.45) + 1) * 0.035;
      const input = inputRef.current;
      motes.visible = input.ambientEffects;
      clouds.forEach((cloud) => { cloud.visible = input.ambientEffects; });
      // Refresh rotated car AABBs so both parked and moving vehicles block the player.
      carBounds.forEach((bounds, car) => {
        const yaw = car.rotation.y;
        const extentX = Math.abs(Math.cos(yaw)) * carHalfWidth + Math.abs(Math.sin(yaw)) * carHalfLength;
        const extentZ = Math.abs(Math.sin(yaw)) * carHalfWidth + Math.abs(Math.cos(yaw)) * carHalfLength;
        bounds.min.set(car.position.x - extentX, car.position.y + 0.05, car.position.z - extentZ);
        bounds.max.set(car.position.x + extentX, car.position.y + 1.9, car.position.z + extentZ);
      });
      const keys = input.keys;
      const keyForward = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
      const keySide = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
      const forwardInput = THREE.MathUtils.clamp(keyForward - input.joystickY, -1, 1);
      const sideInput = THREE.MathUtils.clamp(keySide + input.joystickX, -1, 1);
      const moving = Math.abs(forwardInput) > 0.04 || Math.abs(sideInput) > 0.04;
      const collidesWithVehicleAt = (x: number, z: number, ignoredVehicle: THREE.Group | null = null) => {
        const postureHeight = inputRef.current.posture === "prone" ? 0.82 : inputRef.current.posture === "sit" ? 1.05 : inputRef.current.posture === "crouch" ? 1.35 : 2.15;
        playerBounds.min.set(x - 0.42, avatar.root.position.y + 0.05, z - 0.42);
        playerBounds.max.set(x + 0.42, avatar.root.position.y + postureHeight, z + 0.42);
        let blocked = false;
        carBounds.forEach((bounds, car) => {
          if (car === ignoredVehicle || !bounds.intersectsBox(playerBounds)) return;
          const dx = x - car.position.x;
          const dz = z - car.position.z;
          const cosine = Math.cos(car.rotation.y);
          const sine = Math.sin(car.rotation.y);
          const localX = dx * cosine - dz * sine;
          const localZ = dx * sine + dz * cosine;
          if (Math.abs(localX) < carHalfWidth + 0.46 && Math.abs(localZ) < carHalfLength + 0.46) blocked = true;
        });
        return blocked;
      };
      const currentPlayerBounds = new THREE.Box3();
      const collidesAt = (x: number, z: number, ignoredVehicle: THREE.Group | null = null) => {
        const postureHeight = inputRef.current.posture === "prone" ? 0.82 : inputRef.current.posture === "sit" ? 1.05 : inputRef.current.posture === "crouch" ? 1.35 : 2.15;
        playerBounds.min.set(x - 0.42, avatar.root.position.y + 0.05, z - 0.42);
        playerBounds.max.set(x + 0.42, avatar.root.position.y + postureHeight, z + 0.42);
        currentPlayerBounds.min.set(
          avatar.root.position.x - 0.42,
          avatar.root.position.y + 0.05,
          avatar.root.position.z - 0.42,
        );
        currentPlayerBounds.max.set(
          avatar.root.position.x + 0.42,
          avatar.root.position.y + postureHeight,
          avatar.root.position.z + 0.42,
        );
        let blockedByVehicle = false;
        carBounds.forEach((bounds, car) => {
          if (car === ignoredVehicle || !bounds.intersectsBox(playerBounds)) return;
          // Use the car's local oriented rectangle after the broad-phase AABB test.
          // This avoids false collisions at the corners of rotated cars.
          const dx = x - car.position.x;
          const dz = z - car.position.z;
          const cosine = Math.cos(car.rotation.y);
          const sine = Math.sin(car.rotation.y);
          const localX = dx * cosine - dz * sine;
          const localZ = dx * sine + dz * cosine;
          if (Math.abs(localX) < carHalfWidth + 0.46 && Math.abs(localZ) < carHalfLength + 0.46) blockedByVehicle = true;
        });
        if (blockedByVehicle) return true;
        const blockX = Math.round(x / 44);
        const blockZ = Math.round(z / 44);
        for (let gx = blockX - 1; gx <= blockX + 1; gx++) {
          for (let gz = blockZ - 1; gz <= blockZ + 1; gz++) {
            const key = `${gx},${gz}`;
            const nearbyTrees = staticObstacleBuckets.get(key);
            // If the player starts slightly inside an imported proxy collider,
            // allow movement that is already escaping that overlap. Otherwise a
            // single bad spawn intersection can permanently lock all movement.
            if (nearbyTrees) {
              for (const collider of nearbyTrees) {
                if (collider.intersectsBox(playerBounds) && !collider.intersectsBox(currentPlayerBounds)) return true;
              }
            }
            const nearbyBuildings = colliderBuckets.get(key);
            if (nearbyBuildings) {
              for (const collider of nearbyBuildings) {
                if (collider.intersectsBox(playerBounds) && !collider.intersectsBox(currentPlayerBounds)) return true;
              }
            }
          }
        }
        return false;
      };
      const vehicleProbeBounds = new THREE.Box3();
      const vehicleCollidesAt = (x: number, z: number, yaw: number, ignoredVehicle: THREE.Group) => {
        const extentX = Math.abs(Math.cos(yaw)) * carHalfWidth + Math.abs(Math.sin(yaw)) * carHalfLength;
        const extentZ = Math.abs(Math.sin(yaw)) * carHalfWidth + Math.abs(Math.cos(yaw)) * carHalfLength;
        vehicleProbeBounds.min.set(x - extentX, ignoredVehicle.position.y + 0.05, z - extentZ);
        vehicleProbeBounds.max.set(x + extentX, ignoredVehicle.position.y + 1.95, z + extentZ);
        if (vehicleProbeBounds.min.x < -230 || vehicleProbeBounds.max.x > 230 || vehicleProbeBounds.min.z < -230 || vehicleProbeBounds.max.z > 230) return true;
        const blockX = Math.round(x / 44), blockZ = Math.round(z / 44);
        for (let gx = blockX - 2; gx <= blockX + 2; gx++) {
          for (let gz = blockZ - 2; gz <= blockZ + 2; gz++) {
            const key = `${gx},${gz}`;
            for (const collider of staticObstacleBuckets.get(key) ?? []) if (collider.intersectsBox(vehicleProbeBounds)) return true;
            for (const collider of colliderBuckets.get(key) ?? []) if (collider.intersectsBox(vehicleProbeBounds)) return true;
          }
        }
        let blockedByCar = false;
        carBounds.forEach((bounds, car) => { if (car !== ignoredVehicle && bounds.intersectsBox(vehicleProbeBounds)) blockedByCar = true; });
        return blockedByCar;
      };
      if (input.vehicleAction) {
        input.vehicleAction = false;
        if (activeVehicle) {
          const vehicle = activeVehicle;
          const yaw = vehicle.rotation.y;
          const cosine = Math.cos(yaw);
          const sine = Math.sin(yaw);
          const sideOffset = carHalfWidth + 0.9;
          const endOffset = carHalfLength + 0.9;
          const exitOffsets: [number, number][] = [
            [sideOffset, 0], [-sideOffset, 0], [0, endOffset], [0, -endOffset],
          ];
          // If the car is boxed in, search a wider ring around it rather than
          // leaving the player trapped in the vehicle with no way to recover.
          for (const radius of [3.5, 4.5, 5.8]) {
            for (let step = 0; step < 16; step++) {
              const angle = (step / 16) * Math.PI * 2;
              exitOffsets.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
            }
          }
          let exitPosition: THREE.Vector3 | null = null;
          for (const [localX, localZ] of exitOffsets) {
            const exitX = vehicle.position.x + localX * cosine + localZ * sine;
            const exitZ = vehicle.position.z - localX * sine + localZ * cosine;
            if (!collidesAt(exitX, exitZ, vehicle)) {
              exitPosition = new THREE.Vector3(exitX, 0, exitZ);
              break;
            }
          }
          // Last resort: always allow the player to leave a vehicle. Prefer the
          // last safe foot position; otherwise place them beside the vehicle.
          if (!exitPosition && !collidesAt(lastOnFootPosition.x, lastOnFootPosition.z, vehicle)) {
            exitPosition = lastOnFootPosition.clone();
          }
          if (!exitPosition) {
            const fallbackX = vehicle.position.x + Math.cos(yaw) * (carHalfWidth + 1.25);
            const fallbackZ = vehicle.position.z - Math.sin(yaw) * (carHalfWidth + 1.25);
            exitPosition = new THREE.Vector3(fallbackX, getCityGroundHeight(fallbackX, fallbackZ), fallbackZ);
          }
          if (exitPosition) {
            if (cityAssetLoaded) exitPosition.y = getCityGroundHeight(exitPosition.x, exitPosition.z);
            avatar.root.position.copy(exitPosition);
            characterGroundY = exitPosition.y;
            rapierCharacterPhysics?.setGroundHeight(characterGroundY);
            avatar.root.visible = true;
            activeVehicle = null;
            vehicleState.get(vehicle)!.speed = 0;
            input.joystickX = 0;
            input.joystickY = 0;
            setDriving(false);
          } else {
            vehicleState.get(vehicle)!.speed = 0;
          }
        } else {
          let nearest: THREE.Group | null = null, nearestDistance = 8.5;
          for (const car of parkedCars) {
            const distance = Math.hypot(car.position.x - avatar.root.position.x, car.position.z - avatar.root.position.z);
            if (distance < nearestDistance) { nearest = car; nearestDistance = distance; }
          }
          if (nearest) {
            activeVehicle = nearest;
            avatar.root.visible = false;
            input.cameraYaw = nearest.rotation.y;
            vehicleState.get(nearest)!.speed = 0;
            setDriving(true);
          }
        }
      }

      // Movement is relative to the camera's current heading, not the world's fixed axes.
      // cameraYaw is the actor's forward heading (the camera sits behind it).
      // W/up must therefore move along +Z at yaw 0, matching the character and car models.
      direction.set(Math.sin(input.cameraYaw), 0, Math.cos(input.cameraYaw));
      // In this third-person setup the camera is behind the actor, so screen-right
      // is the negative local-X side when facing +Z. Keep A/D aligned to the view.
      right.set(-Math.cos(input.cameraYaw), 0, Math.sin(input.cameraYaw));
      move.set(0, 0, 0)
        .addScaledVector(direction, forwardInput)
        .addScaledVector(right, sideInput);
      if (move.lengthSq() > 1) move.normalize();

      if (activeVehicle) {
        const state = vehicleState.get(activeVehicle)!;
        // The car model faces local +Z and the arcade controller advances along +Z at yaw 0.
        // Keep keyboard and joystick axes in their natural direction: up/W = forward, right/D = right.
        // Read the live controls directly while driving so throttle and steering
        // remain independent of the on-foot movement vector.
        const vehicleThrottle = THREE.MathUtils.clamp(
          (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - input.joystickY,
          -1, 1,
        );
        const vehicleSteering = -THREE.MathUtils.clamp(
          (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + input.joystickX,
          -1, 1,
        );
        // Sweep movement in short increments to prevent tunnelling through walls,
        // trees and parked cars. Resolve each axis independently for wall sliding.
        state.speed += vehicleThrottle * 34 * delta;
        state.speed *= Math.pow(vehicleThrottle === 0 ? 0.994 : 0.9998, delta * 60);
        state.speed = THREE.MathUtils.clamp(state.speed, -12, 34);
        const speedFactor = THREE.MathUtils.clamp(Math.abs(state.speed) / 5, 0.32, 1);
        const currentYaw = activeVehicle.rotation.y;
        const proposedYaw = currentYaw + vehicleSteering * speedFactor * Math.sign(state.speed || 1) * 1.9 * delta;
        // Do not rotate the vehicle's body into a wall or fixed prop while stationary.
        const yaw = vehicleCollidesAt(activeVehicle.position.x, activeVehicle.position.z, proposedYaw, activeVehicle)
          ? currentYaw
          : proposedYaw;
        const stepX = Math.sin(yaw) * state.speed * delta;
        const stepZ = Math.cos(yaw) * state.speed * delta;
        const substeps = Math.max(1, Math.ceil(Math.hypot(stepX, stepZ) / 0.42));
        const incrementX = stepX / substeps, incrementZ = stepZ / substeps;
        let collided = false;
        for (let step = 0; step < substeps; step++) {
          const nextX = activeVehicle.position.x + incrementX;
          if (!vehicleCollidesAt(nextX, activeVehicle.position.z, yaw, activeVehicle)) activeVehicle.position.x = nextX;
          else collided = true;
          const nextZ = activeVehicle.position.z + incrementZ;
          if (!vehicleCollidesAt(activeVehicle.position.x, nextZ, yaw, activeVehicle)) activeVehicle.position.z = nextZ;
          else collided = true;
        }
        if (!collided) activeVehicle.rotation.y = yaw;
        else state.speed *= 0.72;
        worldAudio?.setEngine(state.speed, vehicleThrottle, true);
        avatar.root.position.copy(activeVehicle.position);
      }
      if (!activeVehicle) {
        worldAudio?.setEngine(0, 0, false);
        const targetSpeed = (keys.shift || input.sprinting ? input.runSpeed : input.walkSpeed) * (input.posture === "crouch" ? 0.62 : input.posture === "sit" ? 0.42 : input.posture === "prone" ? 0.28 : 1);
        desiredCharacterVelocity.copy(move).multiplyScalar(moving ? targetSpeed : 0);
        // Smooth acceleration and braking make starts and stops feel less mechanical.
        const response = moving ? 13 : 19;
        characterVelocity.x = THREE.MathUtils.damp(characterVelocity.x, desiredCharacterVelocity.x, response, delta);
        characterVelocity.z = THREE.MathUtils.damp(characterVelocity.z, desiredCharacterVelocity.z, response, delta);
        const startX = avatar.root.position.x;
        const startZ = avatar.root.position.z;
        nextPosition.copy(avatar.root.position).addScaledVector(characterVelocity, delta);
        nextPosition.x = THREE.MathUtils.clamp(nextPosition.x, -130, 130);
        nextPosition.z = THREE.MathUtils.clamp(nextPosition.z, -130, 130);
        // Keep the existing broad-phase checks for cars and static props, then
        // let Rapier resolve the actual capsule-vs-terrain movement. The previous
        // implementation only raycast the visual terrain after moving freely;
        // it had no terrain collider, so the player could tunnel into hills.
        let allowedX = startX;
        let allowedZ = startZ;
        if (!collidesAt(nextPosition.x, startZ)) allowedX = nextPosition.x;
        if (!collidesAt(allowedX, nextPosition.z)) allowedZ = nextPosition.z;

        if (rapierCharacterPhysics) {
          const groundedPosition = rapierCharacterPhysics.move(
            startX,
            startZ,
            allowedX - startX,
            allowedZ - startZ,
            0.18,
          );
          avatar.root.position.copy(groundedPosition);
          characterGroundY = groundedPosition.y;
        } else {
          avatar.root.position.x = allowedX;
          avatar.root.position.z = allowedZ;
        }
        if (forwardInput > 0.04) {
          avatar.root.rotation.y = THREE.MathUtils.damp(avatar.root.rotation.y, input.cameraYaw, 14, delta);
        }
        const actualDelta = Math.max(delta, 0.0001);
        characterVelocity.set(
          (avatar.root.position.x - startX) / actualDelta,
          0,
          (avatar.root.position.z - startZ) / actualDelta,
        );
      } else {
        characterVelocity.set(0, 0, 0);
      }
      if (cityAssetLoaded) {
        if (activeVehicle) {
          activeVehicle.position.y = getCityGroundHeight(activeVehicle.position.x, activeVehicle.position.z);
          characterGroundY = activeVehicle.position.y;
          avatar.root.position.y = characterGroundY;
          // Keep the inactive player capsule aligned while the character is driving.
          rapierCharacterPhysics?.setGroundHeight(characterGroundY);
        } else {
          // Ground contact from the rendered terrain is the final authority for
          // the visible player's feet. Rapier resolves horizontal capsule motion;
          // this vertical correction prevents any missed/invalid trimesh contact
          // from letting the character sink below a hill or slope.
          const sampledGroundY = getCityGroundHeight(avatar.root.position.x, avatar.root.position.z);
          characterGroundY = sampledGroundY;
          avatar.root.position.y = sampledGroundY;
          // Re-sync the Rapier capsule after grounding so its next movement starts
          // from the corrected height instead of accumulating vertical drift.
          rapierCharacterPhysics?.setGroundHeight(sampledGroundY);
        }
      } else {
        characterGroundY = avatar.root.position.y;
      }
      // Animate wheel rotation from actual vehicle speed; front wheels also steer.
      allCars.forEach((car) => {
        const speed = vehicleState.get(car)?.speed ?? 0;
        const wheels = car.userData.wheels as THREE.Group[] | undefined;
        const frontWheels = car.userData.frontWheels as THREE.Group[] | undefined;
        wheels?.forEach((wheel) => { wheel.rotation.x -= (speed * delta) / 0.39; });
        const steeringAngle = car === activeVehicle ? -sideInput * 0.34 : 0;
        frontWheels?.forEach((wheel) => { wheel.rotation.y = steeringAngle; });
      });
      if (!activeVehicle) lastOnFootPosition.copy(avatar.root.position);

      const characterSpeed = Math.hypot(characterVelocity.x, characterVelocity.z);
      const sprintingNow = keys.shift || input.sprinting;
      const characterMoving = !activeVehicle && characterSpeed > 0.18;
      if (playerAnimationMixer && characterSelectionRef.current === "robot") {
        const desiredAction = characterMoving
          ? (sprintingNow ? playerRunAction ?? playerWalkAction : playerWalkAction ?? playerRunAction)
          : playerIdleAction ?? playerWalkAction ?? playerRunAction;
        if (desiredAction && desiredAction !== activePlayerAction) {
          desiredAction.reset().fadeIn(0.18).play();
          activePlayerAction?.fadeOut(0.18);
          activePlayerAction = desiredAction;
        }
        playerAnimationMixer.update(delta);
      }
      if (characterMoving) walkPhase += delta * characterSpeed * (sprintingNow ? 1.55 : 1.35);
      const stride = characterMoving ? Math.sin(walkPhase) : 0;
      const oppositeStride = characterMoving ? Math.sin(walkPhase + Math.PI) : 0;
      avatar.legPivots[0].rotation.x = characterMoving ? stride * 0.58 : THREE.MathUtils.damp(avatar.legPivots[0].rotation.x, 0, 8, delta);
      avatar.legPivots[1].rotation.x = characterMoving ? oppositeStride * 0.58 : THREE.MathUtils.damp(avatar.legPivots[1].rotation.x, 0, 8, delta);
      avatar.kneePivots[0].rotation.x = characterMoving ? Math.max(0, -stride) * (sprintingNow ? 0.82 : 0.5) : THREE.MathUtils.damp(avatar.kneePivots[0].rotation.x, 0, 8, delta);
      avatar.kneePivots[1].rotation.x = characterMoving ? Math.max(0, -oppositeStride) * (sprintingNow ? 0.82 : 0.5) : THREE.MathUtils.damp(avatar.kneePivots[1].rotation.x, 0, 8, delta);
      avatar.armPivots[0].rotation.x = characterMoving ? oppositeStride * (sprintingNow ? 0.52 : 0.38) : THREE.MathUtils.damp(avatar.armPivots[0].rotation.x, 0, 8, delta);
      avatar.armPivots[1].rotation.x = characterMoving ? stride * (sprintingNow ? 0.52 : 0.38) : THREE.MathUtils.damp(avatar.armPivots[1].rotation.x, 0, 8, delta);
      avatar.forearmPivots[0].rotation.x = characterMoving ? -0.18 - Math.max(0, stride) * 0.24 : THREE.MathUtils.damp(avatar.forearmPivots[0].rotation.x, 0, 8, delta);
      avatar.forearmPivots[1].rotation.x = characterMoving ? -0.18 - Math.max(0, oppositeStride) * 0.24 : THREE.MathUtils.damp(avatar.forearmPivots[1].rotation.x, 0, 8, delta);
      avatar.torso.rotation.x = characterMoving ? (sprintingNow ? -0.12 : -0.035) : THREE.MathUtils.damp(avatar.torso.rotation.x, 0, 5, delta);
      avatar.head.rotation.z = characterMoving ? Math.sin(walkPhase * 0.5) * 0.025 : THREE.MathUtils.damp(avatar.head.rotation.z, 0, 5, delta);
      // Keep the avatar and Rapier capsule grounded on imported terrain; apply
      // only a small additive step-bob instead of resetting the root to Y=0.
      if (input.jumpRequested) {
        input.jumpRequested = false;
        if (!activeVehicle && jumpHeight <= 0.001 && input.posture === "stand") jumpVelocity = 7.2;
      }
      if (jumpHeight > 0 || jumpVelocity > 0) {
        jumpHeight = Math.max(0, jumpHeight + jumpVelocity * delta);
        jumpVelocity -= 18 * delta;
        if (jumpHeight === 0) jumpVelocity = 0;
      }
      avatar.root.scale.y = input.posture === "crouch" ? 0.72 : input.posture === "sit" ? 0.82 : 1;
      avatar.root.rotation.x = input.posture === "prone" ? -Math.PI / 2 : 0;
      if (input.posture === "sit") {
        avatar.legPivots.forEach((pivot) => { pivot.rotation.x = -1.05; });
        avatar.kneePivots.forEach((pivot) => { pivot.rotation.x = 1.35; });
        avatar.torso.rotation.x = 0.12;
      } else if (input.posture === "crouch") {
        avatar.legPivots.forEach((pivot) => { pivot.rotation.x = -0.55; });
        avatar.kneePivots.forEach((pivot) => { pivot.rotation.x = 0.95; });
        avatar.torso.rotation.x = 0.08;
      }
      avatar.root.position.y = characterGroundY + jumpHeight + (characterMoving ? Math.abs(Math.sin(walkPhase * 2)) * (sprintingNow ? 0.055 : 0.035) : 0);

      positionSaveAccumulator += delta;
      if (positionSaveAccumulator >= 0.75) {
        positionSaveAccumulator = 0;
        persistPlayerPosition();
      }

      // Publish the live world-space player pose to the settings map at a modest
      // cadence; the marker follows the same actor transform used by the 3D scene.
      mapTelemetryAccumulator += delta;
      if (mapTelemetryAccumulator >= 0.18) {
        mapTelemetryAccumulator = 0;
        if (mapVisibleRef.current) {
          const mapActor = activeVehicle ?? avatar.root;
          setMapTelemetry({
            x: mapActor.position.x,
            y: mapActor.position.y,
            z: mapActor.position.z,
            heading: activeVehicle ? activeVehicle.rotation.y : input.cameraYaw,
            driving: Boolean(activeVehicle),
          });
        }
      }

      const followTarget = activeVehicle ?? avatar.root;
      // Keep the camera behind the direction of travel. Reverse driving places
      // it at the opposite end of the vehicle; turns are eased to avoid snapping.
      const followHeading = activeVehicle
        ? activeVehicle.rotation.y + (vehicleState.get(activeVehicle)!.speed < -0.65 ? Math.PI : 0)
        : input.cameraYaw;
      const yawDelta = Math.atan2(Math.sin(followHeading - input.cameraYaw), Math.cos(followHeading - input.cameraYaw));
      const userLooking = input.mouseLooking || Array.from(input.touches.values()).some((touch) => touch.role === "look");
      // On foot, cameraYaw is the control reference: do not feed character
      // strafing/turning back into it or A/D will rotate the movement axes.
      // Vehicles retain automatic heading-follow for a smooth driving camera.
      if (activeVehicle && !userLooking) {
        input.cameraYaw += yawDelta * (1 - Math.exp(-3.8 * delta));
      }
      const followDistance = THREE.MathUtils.clamp(input.cameraDistance + input.zoom - 8.5, 4, 18);
      const horizontal = Math.cos(input.cameraPitch) * followDistance;
      // cameraYaw represents the direction the character/vehicle is facing;
      // place the camera 180° behind that heading so the player is seen from the back.
      const cameraBehindYaw = input.cameraYaw + Math.PI;
      desiredCamera.set(
        followTarget.position.x + Math.sin(cameraBehindYaw) * horizontal,
        followTarget.position.y + 1.6 + Math.sin(input.cameraPitch) * followDistance + 1.2,
        followTarget.position.z + Math.cos(cameraBehindYaw) * horizontal,
      );
      camera.position.lerp(desiredCamera, 1 - Math.exp(-(activeVehicle ? 5.5 : 6.5) * delta));
      const lookHeight = activeVehicle ? 1.25 : input.posture === "prone" ? 0.65 : input.posture === "sit" ? 0.9 : input.posture === "crouch" ? 1.0 : 1.5;
      lookTarget.set(followTarget.position.x, followTarget.position.y + lookHeight, followTarget.position.z);
      camera.lookAt(lookTarget);

      // The configured cycle duration controls sunrise, daylight, sunset and night.
      const cycle = (clock.elapsedTime / (input.dayCycleMinutes * 60)) * Math.PI * 2 + 0.85;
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
      if (shadowAccumulator >= 0.2) {
        shadowAccumulator = 0;
        sun.shadow.needsUpdate = true;
      }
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
    window.addEventListener("pagehide", persistPlayerPosition);
    animate();

    return () => {
      persistPlayerPosition();
      window.removeEventListener("pagehide", persistPlayerPosition);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      worldDisposed = true;
      characterPhysicsDisposed = true;
      rapierCharacterPhysics?.dispose();
      rapierCharacterPhysics = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endPointer);
      canvas.removeEventListener("pointercancel", endPointer);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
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
      worldAudio?.dispose();
      if (audioRef.current === worldAudio) audioRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
      sunLightRef.current = null;cameraRef.current=null;
      if (mount.contains(canvas)) mount.removeChild(canvas);
    };
  }, [settingsLoaded]);

  useEffect(() => {
    characterSelectionRef.current = characterSelection;
    maleCharacterPartsRef.current.forEach((part) => { part.visible = characterSelection === "male"; });
    if (characterModelRef.current) characterModelRef.current.visible = characterSelection === "robot";
  }, [characterSelection]);

  useEffect(() => {
    Object.assign(inputRef.current,{lookSensitivity,walkSpeed,runSpeed,cameraDistance,cameraFov,invertLookY,dayCycleMinutes,ambientEffects});
    if(cameraRef.current){cameraRef.current.fov=cameraFov;cameraRef.current.updateProjectionMatrix();}
  },[lookSensitivity,walkSpeed,runSpeed,cameraDistance,cameraFov,invertLookY,dayCycleMinutes,ambientEffects]);

  useEffect(() => {
    if (!settingsLoaded) return;
    const renderer = rendererRef.current;
    const sun = sunLightRef.current;
    if (!renderer || !sun) return;
    const isMobile = window.matchMedia("(max-width: 699px)").matches;
    const ratio = graphicsQuality === "performance" ? (isMobile ? 1.0 : 1.2) : graphicsQuality === "high" ? (isMobile ? 2.5 : 3.0) : (isMobile ? 1.75 : 2.0);
    pixelRatioCapRef.current=ratio;
    adaptivePixelRatioRef.current=Math.min(window.devicePixelRatio || 1, ratio);
    renderer.setPixelRatio(adaptivePixelRatioRef.current);
    renderer.shadowMap.enabled = shadowsEnabled;
    sun.castShadow = shadowsEnabled;
    const shadowResolution = graphicsQuality === "high" ? (isMobile ? 2048 : 3072) : graphicsQuality === "performance" ? 1024 : (isMobile ? 1536 : 2048);
    sun.shadow.mapSize.set(shadowResolution, shadowResolution);
    sun.shadow.needsUpdate = true;
  }, [graphicsQuality, shadowsEnabled, settingsLoaded]);

  const settingsSections = [
    { id: "general" as const, label: "General", detail: "World preferences" },
    { id: "controls" as const, label: "Controls", detail: "Movement and camera" },
    { id: "graphics" as const, label: "Graphics", detail: "Visual quality" },
    { id: "world" as const, label: "World", detail: "Time and atmosphere" },
    { id: "character" as const, label: "Character", detail: "Choose your player model" },
    { id: "map" as const, label: "Map", detail: "World size and layout" },
    { id: "audio" as const, label: "Audio", detail: "Engine and soundtrack" },
  ];

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#171d25]">
      <div ref={mountRef} className="absolute inset-0 touch-none" aria-label="Free-roam 3D city" />
      {cityLoading && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center bg-[#111820]/55 backdrop-blur-[2px]" role="status" aria-live="polite">
          <div className="flex min-w-[190px] flex-col items-center gap-4 rounded-[28px] border border-white/15 bg-[#172029]/85 px-8 py-7 text-white shadow-[0_18px_70px_rgba(0,0,0,0.42)] backdrop-blur-2xl">
            <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-white/20 border-t-white" />
            <span className="text-sm font-semibold tracking-wide">Loading city</span>
            <span className="text-[11px] text-white/45">Preparing the world…</span>
          </div>
        </div>
      )}
      <div className="pointer-events-none fixed bottom-12 left-6 z-10 h-[128px] w-[128px] rounded-full border border-white/30 bg-black/20 shadow-[0_8px_32px_rgba(0,0,0,0.28)] backdrop-blur-md md:hidden">
        <div className="absolute inset-[13px] rounded-full border border-white/15" />
        <div className="absolute left-1/2 top-1/2 h-[54px] w-[54px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-white/60 shadow-lg"
          style={{ transform: "translate(calc(-50% + " + stick.dx + "px), calc(-50% + " + stick.dy + "px))" }}
        />
      </div>
      <button
        type="button"
        aria-label="Open settings"
        aria-expanded={settingsOpen}
        onClick={() => setSettingsOpen((open) => !open)}
        className="fixed right-5 top-5 z-30 flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white shadow-[0_8px_30px_rgba(0,0,0,0.24)] backdrop-blur-xl transition hover:bg-white/20 active:scale-95"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
          <path d="m19.4 13.5 1.1.9-1.1 1.9-1.4-.5a7.7 7.7 0 0 1-1.4.8l-.3 1.5h-2.2l-.4-1.4a7.7 7.7 0 0 1-1.6 0l-.8 1.2-1.9-1.1.5-1.4a7.7 7.7 0 0 1-.8-1.4l-1.5-.3v-2.2l1.4-.4a7.7 7.7 0 0 1 0-1.6l-1.2-.8 1.1-1.9 1.4.5a7.7 7.7 0 0 1 1.4-.8l.3-1.5h2.2l.4 1.4a7.7 7.7 0 0 1 1.6 0l.8-1.2 1.9 1.1-.5 1.4a7.7 7.7 0 0 1 .8 1.4l1.5.3v2.2l-1.4.4c.1.5.1 1 0 1.5Z" />
        </svg>
      </button>
      {settingsOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-label="World settings" className="flex max-h-[min(760px,92dvh)] w-full max-w-[860px] min-w-0 overflow-hidden rounded-[32px] border border-white/10 bg-[#172029]/88 text-white shadow-[0_24px_100px_rgba(0,0,0,0.5)] backdrop-blur-2xl">
            <aside className="flex w-[68px] shrink-0 flex-col overflow-y-auto border-r border-white/10 bg-white/[0.035] p-1.5 sm:w-[196px] sm:p-4">
              <div className="mb-5 hidden px-2 pt-2 sm:block">
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">World menu</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight">Settings</h2>
              </div>
              <nav className="flex flex-col gap-1" aria-label="Settings categories">
                {settingsSections.map((section) => (
                  <button key={section.id} type="button" onClick={() => setSettingsTab(section.id)}
                    aria-current={settingsTab === section.id ? "page" : undefined}
                    className={`flex min-h-[58px] min-w-0 items-center justify-center gap-2 rounded-[24px] px-1.5 text-left transition sm:justify-start sm:px-3 ${settingsTab === section.id ? "bg-white/15 text-white shadow-inner" : "text-white/55 hover:bg-white/[0.07] hover:text-white"}`}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[18px] bg-white/[0.08]">
                      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-none stroke-current" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {section.id === "general" && <><circle cx="12" cy="12" r="8.5" /><path d="M3.8 12h16.4M12 3.5c2.2 2.3 3.2 5.1 3.2 8.5s-1 6.2-3.2 8.5c-2.2-2.3-3.2-5.1-3.2-8.5s1-6.2 3.2-8.5Z" /></>}
                        {section.id === "controls" && <><path d="M7 8h10a4 4 0 0 1 3.8 5.2l-.7 2.2a2 2 0 0 1-3.2 1l-2-1.5h-1.8l-2 1.5a2 2 0 0 1-3.2-1l-.7-2.2A4 4 0 0 1 7 8Z" /><path d="M8 11v3m-1.5-1.5h3M16 11.5h.01M18 13.5h.01" /></>}
                        {section.id === "graphics" && <><rect x="3.5" y="4" width="17" height="13" rx="2" /><path d="M8 21h8m-4-4v4m-5-12h10m-10 3h6" /></>}
                        {section.id === "world" && <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v8.5l5.5 3.2" /></>}
                        {section.id === "map" && <><path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5-5.5 2.5z" /><path d="M9 4v13.5m6-11v13.5" /></>}
                        {section.id === "audio" && <><path d="M4 10v4m4-7v10m4-13v16m4-12v8m4-6v4" /></>}
                      </svg>
                    </span>
                    <span className="hidden min-w-0 sm:block">
                      <span className="block text-sm font-medium">{section.label}</span>
                      <span className="mt-0.5 block truncate text-[10px] text-white/40">{section.detail}</span>
                    </span>
                  </button>
                ))}
              </nav>
              <div className="mt-auto hidden px-2 pb-2 text-[10px] text-white/35 sm:block">CITY EXPERIENCE</div>
            </aside>
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-3 sm:p-7">
              <div className="mb-6 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Preferences</p>
                  <h3 className="mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">{settingsSections.find((section) => section.id === settingsTab)?.label}</h3>
                  <p className="mt-1 text-xs text-white/45">{settingsSections.find((section) => section.id === settingsTab)?.detail}</p>
                </div>
                <button type="button" aria-label="Close settings" onClick={() => setSettingsOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.07] text-white/70 hover:bg-white/15">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
              </div>
              {settingsTab === "general" && (
                <div className="space-y-3">
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <p className="text-sm font-medium">World experience</p>
                    <p className="mt-1 text-xs leading-relaxed text-white/45">Explore the city freely. The environment transitions automatically through sunrise, daylight, sunset and night.</p>
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <p className="text-sm font-medium">Movement</p>
                    <p className="mt-1 text-xs text-white/45">WASD or arrow keys on desktop. Use the left joystick on touch screens.</p>
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <p className="text-sm font-medium">Camera</p>
                    <p className="mt-1 text-xs text-white/45">Drag with the mouse or swipe the right side of the screen to look around.</p>
                  </div>
                </div>
              )}
              {settingsTab === "controls" && (
                <div className="space-y-4">
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div><p className="text-sm font-medium">Camera sensitivity</p><p className="mt-1 text-xs text-white/45">Adjust how quickly the camera rotates</p></div>
                      <span className="text-xs tabular-nums text-white/65">{lookSensitivity.toFixed(1)}×</span>
                    </div>
                    <input aria-label="Camera sensitivity" type="range" min="0.4" max="2" step="0.1" value={lookSensitivity} onChange={(event) => setLookSensitivity(Number(event.target.value))} className="mt-5 w-full accent-white" />
                    <div className="mt-1 flex justify-between text-[10px] text-white/35"><span>Slow</span><span>Fast</span></div>
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Walking speed</p><p className="mt-1 text-xs text-white/45">Normal movement pace</p></div><span className="text-xs tabular-nums text-white/65">{walkSpeed.toFixed(1)}</span></div><input aria-label="Walking speed" type="range" min="3" max="12" step=".5" value={walkSpeed} onChange={e=>setWalkSpeed(Number(e.target.value))} className="mt-4 w-full accent-white" />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Running speed</p><p className="mt-1 text-xs text-white/45">Hold Shift or sprint</p></div><span className="text-xs tabular-nums text-white/65">{runSpeed.toFixed(1)}</span></div><input aria-label="Running speed" type="range" min="6" max="18" step=".5" value={runSpeed} onChange={e=>setRunSpeed(Number(e.target.value))} className="mt-4 w-full accent-white" />
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Camera distance</p><p className="mt-1 text-xs text-white/45">Adjust follow-camera distance</p></div><span className="text-xs tabular-nums text-white/65">{cameraDistance.toFixed(1)}</span></div><input aria-label="Camera distance" type="range" min="5" max="15" step=".5" value={cameraDistance} onChange={e=>setCameraDistance(Number(e.target.value))} className="mt-4 w-full accent-white" />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Field of view</p><p className="mt-1 text-xs text-white/45">Wider view shows more of the city</p></div><span className="text-xs tabular-nums text-white/65">{cameraFov}°</span></div><input aria-label="Camera field of view" type="range" min="50" max="85" value={cameraFov} onChange={e=>setCameraFov(Number(e.target.value))} className="mt-4 w-full accent-white" />
                  </div>
                  <label className="flex min-w-0 items-center justify-between gap-4 rounded-[24px] border border-white/10 bg-white/[0.045] p-4"><span className="min-w-0"><span className="block text-sm font-medium">Invert vertical look</span><span className="mt-1 block text-xs text-white/45">Reverse vertical camera movement.</span></span><input type="checkbox" checked={invertLookY} onChange={e=>setInvertLookY(e.target.checked)} className="h-4 w-4 shrink-0 accent-white" /></label>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <p className="text-sm font-medium">Movement keys</p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-white/70">{["W","A","S","D","SHIFT"].map((key) => <kbd key={key} className="rounded-lg border border-white/15 bg-black/20 px-2.5 py-1.5">{key}</kbd>)}</div>
                    <p className="mt-3 text-xs text-white/40">Shift: sprint · Space: jump · C: crouch · X: sit · Z: prone. Touch controls are available on mobile.</p>
                  </div>
                </div>
              )}
              {settingsTab === "audio" && (
                <div className="space-y-4">
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-medium">Background soundtrack</p><p className="mt-1 text-xs text-white/45">Original instrumental loops generated in-game</p></div><button type="button" aria-pressed={musicEnabled} onClick={() => { const next = !musicEnabled; setMusicEnabled(next); if (next) void audioRef.current?.resume().then(() => audioRef.current?.playTrack(musicTrack)); else audioRef.current?.stopMusic(); }} className={`rounded-full border px-3 py-2 text-xs font-medium ${musicEnabled ? "border-emerald-200/30 bg-emerald-300/15 text-emerald-100" : "border-white/15 bg-white/[0.06] text-white/65"}`}>{musicEnabled ? "Music on" : "Music off"}</button></div>
                    <div className="mt-4 grid gap-2">
                      {([{ id: "sunset-drive", name: "Sunset Drive", style: "Warm chill electronic" }, { id: "neon-coast", name: "Neon Coast", style: "Upbeat synthwave" }, { id: "open-road", name: "Open Road", style: "Laid-back ambient" }] as const).map((track) => <button key={track.id} type="button" onClick={() => { setMusicTrack(track.id); if (musicEnabled) void audioRef.current?.resume().then(() => audioRef.current?.playTrack(track.id)); }} className={`flex items-center justify-between rounded-[18px] border p-3 text-left ${musicTrack === track.id ? "border-white/40 bg-white/12" : "border-white/10 bg-black/10"}`}><span><span className="block text-sm font-medium">{track.name}</span><span className="mt-1 block text-[10px] text-white/40">{track.style}</span></span><span className="text-xs text-white/55">{musicTrack === track.id ? "Selected" : "Play"}</span></button>)}
                    </div>
                    <div className="mt-5 flex items-center justify-between text-xs"><span>Music volume</span><span className="tabular-nums text-white/60">{Math.round(musicVolume * 100)}%</span></div><input aria-label="Music volume" type="range" min="0" max="1" step=".05" value={musicVolume} onChange={(event) => setMusicVolume(Number(event.target.value))} className="mt-2 w-full accent-white" />
                  </div>
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4"><div className="flex items-center justify-between text-sm"><span>Engine volume</span><span className="tabular-nums text-white/60">{Math.round(engineVolume * 100)}%</span></div><input aria-label="Engine volume" type="range" min="0" max="1" step=".05" value={engineVolume} onChange={(event) => setEngineVolume(Number(event.target.value))} className="mt-3 w-full accent-white" /></div>
                  <p className="px-1 text-[10px] leading-relaxed text-white/35">Sound starts after your first touch or click because browsers require a user gesture before audio playback.</p>
                </div>
              )}
              {settingsTab === "graphics" && (
                <div className="space-y-4">
                  <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <p className="text-sm font-medium">Rendering quality</p>
                    <p className="mt-1 text-xs text-white/45">Higher quality uses more GPU power and battery.</p>
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {(["performance","balanced","high"] as const).map((quality) => (
                        <button key={quality} type="button" onClick={() => setGraphicsQuality(quality)} className={`rounded-[18px] border px-2 py-2.5 text-xs capitalize transition ${graphicsQuality === quality ? "border-white/45 bg-white/15 text-white" : "border-white/10 bg-black/10 text-white/55 hover:bg-white/[0.08]"}`}>{quality}</button>
                      ))}
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                    <span><span className="block text-sm font-medium">Dynamic shadows</span><span className="mt-1 block text-xs text-white/45">Real-time sunlight and character shadows</span></span>
                    <input type="checkbox" checked={shadowsEnabled} onChange={(event) => setShadowsEnabled(event.target.checked)} className="h-4 w-4 accent-white" />
                  </label>
                </div>
              )}
              {settingsTab === "map" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Live city map</p>
                      <p className="mt-1 text-xs text-white/50">Same street, building, park and pier layout as the 3D world</p>
                    </div>
                    <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/20 bg-emerald-300/10 px-3 py-1.5 text-[10px] font-medium text-emerald-100">
                      <i className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,.8)]" />
                      LIVE POSITION
                    </span>
                  </div>
                  <div className="overflow-hidden rounded-[26px] border border-white/10 bg-[#18272c]">
                    <div className="relative mx-auto w-full max-w-[520px]">
                      <svg viewBox="0 0 400 400" className="block h-auto w-full" role="img" aria-label="Live top-down map of the generated waterfront city, showing the player position and facing direction">
                        <defs>
                          <pattern id="city-map-grass" width="16" height="16" patternUnits="userSpaceOnUse">
                            <rect width="16" height="16" fill="#a9a28e" />
                            <path d="M0 8h16M8 0v16" stroke="#b8b09c" strokeWidth=".35" opacity=".5" />
                          </pattern>
                          <pattern id="city-map-water" width="24" height="18" patternUnits="userSpaceOnUse">
                            <rect width="24" height="18" fill="#47798b" />
                            <path d="M2 5q5-2 10 0t10 0M-8 14q5-2 10 0t10 0t10 0" fill="none" stroke="#8ab0b7" strokeWidth=".8" opacity=".45" />
                          </pattern>
                          <pattern id="city-map-road" width="8" height="8" patternUnits="userSpaceOnUse">
                            <rect width="8" height="8" fill="#454c4d" />
                            <path d="M0 0h8" stroke="#505859" strokeWidth=".5" />
                          </pattern>
                          <filter id="city-player-glow" x="-200%" y="-200%" width="400%" height="400%">
                            <feGaussianBlur stdDeviation="3.2" result="blur" />
                            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                          </filter>
                        </defs>
                        <rect width="400" height="400" fill="url(#city-map-grass)" />
                        <rect x="0" y="0" width="400" height={cityMapY(-250)} fill="url(#city-map-water)" />
                        <path d={`M0 ${cityMapY(-250)} Q70 ${cityMapY(-247)} 140 ${cityMapY(-251)} T280 ${cityMapY(-249)} T400 ${cityMapY(-250)}`} fill="none" stroke="#d4c5a6" strokeWidth="2.8" />
                        <path d={`M0 ${cityMapY(-244)} H400`} stroke="#e0d2b8" strokeWidth="1" strokeDasharray="3 3" opacity=".75" />
                        <text x="12" y="14" fill="#e3f1ed" fontSize="7" fontWeight="700" letterSpacing="1.5">BAY / WATERFRONT</text>
                        <text x="388" y="14" textAnchor="end" fill="#e3f1ed" fontSize="6">N ↑</text>

                        {/* Continuous promenade and the exact seven pier footprints. */}
                        <rect x="0" y={cityMapY(-257)} width="400" height={14 * 400 / 620} fill="#c5b69c" />
                        {[-252, -168, -84, 0, 84, 168, 252].map((x, index) => {
                          const length = index % 3 === 0 ? 76 : 62;
                          const w = 17 * 400 / 620;
                          const h = length * 400 / 620;
                          const warehouseDepth = 22 + (index % 3) * 4;
                          const px = cityMapX(x) - w / 2;
                          const py = cityMapY(-292) - h / 2;
                          return <g key={`pier-${index}`}>
                            <rect x={px} y={py} width={w} height={h} rx="1.4" fill="#827b6e" stroke="#d0c3a9" strokeWidth=".8" />
                            <path d={`M${px + 1.4} ${py + 2}V${py + h - 2} M${px + w - 1.4} ${py + 2}V${py + h - 2}`} stroke="#4e5b60" strokeWidth="1.1" />
                            {Array.from({ length: 8 }, (_, post) => <circle key={`mooring-${post}`} cx={cityMapX(x + (post % 2 === 0 ? -8.55 : 8.55))} cy={cityMapY(-264 - post * 8)} r=".65" fill="#4e5b60" stroke="#c4b69d" strokeWidth=".25" />)}
                            {index % 2 === 0 && <g>
                              <rect x={cityMapX(x) - 5.25 * 400 / 620} y={cityMapY(-291) - warehouseDepth / 2 * 400 / 620} width={10.5 * 400 / 620} height={warehouseDepth * 400 / 620} fill="#b7a58d" stroke="#625f57" strokeWidth=".7" />
                              <path d={`M${cityMapX(x) - 5.2 * 400 / 620} ${cityMapY(-291) - 12 * 400 / 620}h${10.4 * 400 / 620}`} stroke="#525b5e" strokeWidth="1.1" />
                            </g>}
                            {Array.from({ length: 4 }, (_, lamp) => <circle key={lamp} cx={cityMapX(x - 6.5)} cy={cityMapY(-270 - lamp * 15)} r="1.1" fill="#f3d48d" />)}
                          </g>;
                        })}

                        {/* Sidewalks and road corridors use the same 44-unit grid and 15-unit road width as the 3D scene. */}
                        {CITY_MAP_ROADS.map((center) => <g key={`street-${center}`}>
                          {[-1, 1].map((side) => <g key={side}>
                            <rect x={cityMapX(center + side * 8.9) - 2.8 * 400 / 620 / 2} y="0" width={2.8 * 400 / 620} height="400" fill="#d1c4aa" />
                            <rect x="0" y={cityMapY(center + side * 8.9) - 2.8 * 400 / 620 / 2} width="400" height={2.8 * 400 / 620} fill="#d1c4aa" />
                          </g>)}
                          <rect x={cityMapX(center) - 7.5 * 400 / 620} y="0" width={15 * 400 / 620} height="400" fill="url(#city-map-road)" />
                          <rect x="0" y={cityMapY(center) - 7.5 * 400 / 620} width="400" height={15 * 400 / 620} fill="url(#city-map-road)" />
                          <path d={`M${cityMapX(center)} 0V400 M0 ${cityMapY(center)}H400`} stroke="#e5d6a7" strokeWidth=".65" strokeDasharray="4 5" opacity=".7" />
                        </g>)}

                        {/* Building footprints are generated from the exact deterministic block positions used by createBuilding(). */}
                        {CITY_MAP_BUILDINGS.map((building) => {
                          const x = cityMapX(building.x - building.width / 2);
                          const y = cityMapY(building.z - building.depth / 2);
                          const w = building.width * 400 / 620;
                          const h = building.depth * 400 / 620;
                          const palette = ["#c7b39a", "#929da3", "#e0c4a2", "#777f86", "#b58f7b", "#d1d0c4", "#71868a"];
                          const fill = palette[building.seed % palette.length];
                          return <g key={`building-${building.seed}`}>
                            <rect x={x + .45} y={y + .55} width={w} height={h} rx=".8" fill="#343c3e" opacity=".24" />
                            <rect x={x} y={y} width={w} height={h} rx=".8" fill={fill} stroke="#625e56" strokeWidth=".55" />
                            <rect x={x + .8} y={y + .8} width={Math.max(1,w - 1.6)} height={Math.max(1,h - 1.6)} fill="none" stroke="#f0e4cf" strokeWidth=".35" opacity=".7" />
                            {building.floors >= 7 && <rect x={x + w * .36} y={y + h * .34} width={w * .28} height={h * .28} fill="#606b6c" opacity=".75" />}
                          </g>;
                        })}

                        {/* The two generated public parks, their paths, ponds and tree canopies. */}
                        <g>
                          <rect x={cityMapX(2)} y={cityMapY(-42)} width={40 * 400 / 620} height={40 * 400 / 620} rx="2" fill="#668d55" stroke="#d3d8b6" strokeWidth="1" />
                          <path d={`M${cityMapX(22)} ${cityMapY(-42)}V${cityMapY(-2)} M${cityMapX(2)} ${cityMapY(-22)}H${cityMapX(42)}`} stroke="#c5b69d" strokeWidth="2" />
                          <circle cx={cityMapX(30)} cy={cityMapY(-30)} r={5.5 * 400 / 620} fill="#54808a" stroke="#d8e5df" strokeWidth=".8" />
                          {Array.from({ length: 30 }, (_, i) => {
                            const angle = i / 30 * Math.PI * 2;
                            const radius = 12 + (i % 3) * 2.3;
                            return <circle key={i} cx={cityMapX(22 + Math.cos(angle) * radius)} cy={cityMapY(-22 + Math.sin(angle) * radius)} r="1.6" fill="#365f40" stroke="#8ca675" strokeWidth=".35" />;
                          })}
                          <text x={cityMapX(22)} y={cityMapY(-45)} fill="#f1f0db" fontSize="4.8" textAnchor="middle" letterSpacing=".6">CENTRAL PARK</text>
                        </g>
                        <g>
                          <rect x={cityMapX(-108)} y={cityMapY(68)} width={40 * 400 / 620} height={40 * 400 / 620} rx="2" fill="#59734f" stroke="#d3d8b6" strokeWidth="1" />
                          <ellipse cx={cityMapX(-91)} cy={cityMapY(86)} rx={10.5 * 1.28 * 400 / 620} ry={10.5 * .82 * 400 / 620} fill="#477f91" stroke="#d8e5df" strokeWidth=".8" />
                          {Array.from({ length: 18 }, (_, i) => {
                            const angle = i / 18 * Math.PI * 2;
                            const radius = 16 + (i % 3) * 1.4;
                            return <circle key={i} cx={cityMapX(-88 + Math.cos(angle) * radius)} cy={cityMapY(88 + Math.sin(angle) * radius)} r="1.6" fill="#365f40" stroke="#8ca675" strokeWidth=".35" />;
                          })}
                          <text x={cityMapX(-88)} y={cityMapY(113)} fill="#f1f0db" fontSize="4.8" textAnchor="middle">LAKE PARK</text>
                        </g>

                        {/* Zebra crossings match the six signalised junctions in the 3D street scene. */}
                        {([[-132, -44], [-44, 44], [44, 132], [132, -132], [-220, 0], [220, 88]] as [number, number][]).map(([cx, cz], index) => <g key={`crossing-${index}`}>
                          {[-1, 1].map((approach) => <g key={approach}>
                            {Array.from({ length: 7 }, (_, stripe) => <rect key={stripe} x={cityMapX(cx + (stripe - 3) * .82) - .14} y={cityMapY(cz + approach * 5.1) - 4.58} width=".28" height="9.16" rx=".12" fill="#e5e2d5" opacity=".9" />)}
                            {Array.from({ length: 7 }, (_, stripe) => <rect key={stripe} x={cityMapX(cx + approach * 5.1) - 4.58} y={cityMapY(cz + (stripe - 3) * .82) - .14} width="9.16" height=".28" rx=".12" fill="#e5e2d5" opacity=".9" />)}
                          </g>)}
                        </g>)}

                        {/* Median planting and the roadside assets share the same world coordinates as the 3D scene. */}
                        {Array.from({ length: 12 }, (_, i) => {
                          const x = -242 + i * 44;
                          return <g key={`median-${i}`}>
                            <rect x={cityMapX(x - 14)} y={cityMapY(-.725)} width={28 * 400 / 620} height={1.45 * 400 / 620} rx=".5" fill="#4e5b3e" stroke="#8a887c" strokeWidth=".5" />
                            {Array.from({ length: 8 }, (_, plant) => <circle key={plant} cx={cityMapX(x - 11.5 + plant * 3.25)} cy={cityMapY(plant % 2 === 0 ? -.18 : .18)} r=".8" fill="#78a16b" />)}
                          </g>;
                        })}
                        {([[-98, -204], [98, -116], [-98, 16], [98, 104], [-98, 192], [98, 236]] as [number, number][]).map(([x, z], i) => <g key={`bus-stop-${i}`}>
                          <rect x={cityMapX(x) - 1.13} y={cityMapY(z) - .5} width={3.5 * 400 / 620} height={1.55 * 400 / 620} rx=".45" fill="#8eb6ba" stroke="#344e51" strokeWidth=".55" opacity=".95" />
                          <path d={`M${cityMapX(x) - .8} ${cityMapY(z) - .25}h1.6`} stroke="#e5eee6" strokeWidth=".4" />
                          <circle cx={cityMapX(x)} cy={cityMapY(z) + 1.6} r=".75" fill="#e2c78d" />
                        </g>)}
                        {([[-11, -132], [11, -44], [-11, 44], [11, 132], [-55, 0], [55, 88]] as [number, number][]).map(([x, z], i) => <g key={`traffic-light-${i}`}>
                          <rect x={cityMapX(x) - 1.15} y={cityMapY(z) - 1.15} width="2.3" height="2.3" rx=".55" fill="#202a2c" stroke="#e0d6bd" strokeWidth=".45" />
                          <circle cx={cityMapX(x)} cy={cityMapY(z)} r=".58" fill="#ed6a58" stroke="#71bd83" strokeWidth=".45" />
                        </g>)}
                        {([[-19, -86], [19, -174], [-63, 86], [63, 174], [-151, -42], [151, 42], [-239, 130], [239, -130]] as [number, number][]).map(([x, z], i) => <g key={`hydrant-${i}`}>
                          <circle cx={cityMapX(x)} cy={cityMapY(z)} r="1.05" fill="#c95742" stroke="#f0c5a7" strokeWidth=".35" />
                        </g>)}
                        {([[-10, -132], [10, 44], [-98, 0], [98, 88]] as [number, number][]).map(([x, z], i) => <g key={`direction-sign-${i}`}>
                          <rect x={cityMapX(x) - 1.8} y={cityMapY(z) - 1.1} width="3.6" height="2.2" rx=".45" fill="#315b62" stroke="#b7c6b7" strokeWidth=".4" />
                          <path d={`M${cityMapX(x) - .9} ${cityMapY(z)}h1.8m-0.6-.6.6.6-.6.6`} fill="none" stroke="#e5eee6" strokeWidth=".4" />
                        </g>)}
                        {Array.from({ length: 8 }, (_, i) => {
                          const angle = i * Math.PI / 4;
                          return <circle key={`park-bench-${i}`} cx={cityMapX(22 + Math.cos(angle) * 15)} cy={cityMapY(-22 + Math.sin(angle) * 15)} r=".85" fill="#d0b18a" stroke="#4b4940" strokeWidth=".35" />;
                        })}
                        {Array.from({ length: 4 }, (_, i) => <rect key={`lake-bench-${i}`} x={cityMapX(-88 + (i - 1.5) * 7) - .9} y={cityMapY(111) - .35} width="1.8" height=".7" rx=".25" fill="#d0b18a" stroke="#4b4940" strokeWidth=".3" />)}
                        {/* Streetlights are plotted at the same 11-by-11 positions as the 3D instanced lights. */}
                        {Array.from({ length: 11 }, (_, row) => Array.from({ length: 11 }, (_, column) =>
                          [-1, 1].map((side) => {
                            const x = (row - 5) * 44 + side * 11.2;
                            const z = -220 + column * 44;
                            return <circle key={`streetlight-${row}-${column}-${side}`} cx={cityMapX(x)} cy={cityMapY(z)} r=".65" fill="#f3d18a" stroke="#4e4840" strokeWidth=".25" />;
                          })
                        ))}
                        {Array.from({ length: 65 }, (_, i) => <g key={`trees-${i}`}>
                          <circle cx={cityMapX(-290 + i * 9)} cy={cityMapY(-242)} r="1.7" fill="#315c3b" stroke="#89a36e" strokeWidth=".35" />
                        </g>)}

                        {/* Live player marker: its position and rotation are read from the active character/car every 180 ms. */}
                        <g transform={`translate(${cityMapX(mapTelemetry.x)} ${cityMapY(mapTelemetry.z)})`}>
                          <circle r="7" fill="#56b4ed" opacity=".2" filter="url(#city-player-glow)" />
                          <circle r="4.1" fill="#f7fbff" stroke="#177dc2" strokeWidth="1.5" />
                          <path d="M0 -13 L-4.2 -3.2 L0 -5.2 L4.2 -3.2 Z" fill="#fff" stroke="#177dc2" strokeWidth=".8" transform={`rotate(${180 - mapTelemetry.heading * 180 / Math.PI})`} />
                          <circle r="1.1" fill="#177dc2" />
                        </g>
                        <rect x=".5" y=".5" width="399" height="399" fill="none" stroke="#e6dfca" strokeWidth="1" opacity=".75" />
                      </svg>
                      <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl border border-white/15 bg-[#172029]/85 px-2.5 py-1.5 text-[9px] text-white/75 backdrop-blur">
                        <span className="font-semibold text-white">YOU</span> · {mapTelemetry.driving ? "VEHICLE" : "ON FOOT"}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-white/10 px-3 py-3 text-[10px] text-white/65">
                      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-[#47798b]" />Bay</span>
                      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-[#454c4d]" />Roads</span>
                      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-[#c7b39a]" />Buildings</span>
                      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-[#668d55]" />Parks</span>
                      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-[#56b4ed]" />Your position</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="rounded-[18px] border border-white/[0.07] bg-white/[0.045] p-3">
                      <p className="text-[9px] uppercase tracking-[.13em] text-white/40">X</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums">{mapTelemetry.x.toFixed(1)}</p>
                    </div>
                    <div className="rounded-[18px] border border-white/[0.07] bg-white/[0.045] p-3">
                      <p className="text-[9px] uppercase tracking-[.13em] text-white/40">Y · Elev.</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums">{mapTelemetry.y.toFixed(1)}</p>
                    </div>
                    <div className="rounded-[18px] border border-white/[0.07] bg-white/[0.045] p-3">
                      <p className="text-[9px] uppercase tracking-[.13em] text-white/40">Z</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums">{mapTelemetry.z.toFixed(1)}</p>
                    </div>
                    <div className="rounded-[18px] border border-white/[0.07] bg-white/[0.045] p-3">
                      <p className="text-[9px] uppercase tracking-[.13em] text-white/40">Facing</p>
                      <p className="mt-1 text-sm font-semibold">{cityCompass(mapTelemetry.heading)} · {((180 - mapTelemetry.heading * 180 / Math.PI + 360) % 360).toFixed(0)}°</p>
                    </div>
                  </div>
                  <p className="text-[10px] leading-relaxed text-white/40">The blue marker shows the live player or vehicle position. Its arrow follows the on-foot view direction or the vehicle heading. X, Y and Z are exact simulation coordinates, not GPS coordinates.</p>
                </div>
              )}
              {settingsTab === "character" && <div className="space-y-4">
                <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4">
                  <p className="text-sm font-medium">Player character</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/45">Choose who explores the city. The male character is selected by default.</p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => setCharacterSelection("male")} aria-pressed={characterSelection === "male"} className={`rounded-[20px] border p-3 text-left transition ${characterSelection === "male" ? "border-white/45 bg-white/15" : "border-white/10 bg-black/10 hover:bg-white/[0.08]"}`}>
                      <span className="mb-3 flex h-20 items-center justify-center rounded-[14px] bg-[#293b45] text-3xl">👨</span>
                      <span className="block text-sm font-medium text-white">Male explorer</span>
                      <span className="mt-1 block text-[10px] text-white/45">Human character</span>
                    </button>
                    <button type="button" onClick={() => setCharacterSelection("robot")} aria-pressed={characterSelection === "robot"} className={`rounded-[20px] border p-3 text-left transition ${characterSelection === "robot" ? "border-white/45 bg-white/15" : "border-white/10 bg-black/10 hover:bg-white/[0.08]"}`}>
                      <span className="mb-3 flex h-20 items-center justify-center rounded-[14px] bg-[#293b45] text-3xl">🤖</span>
                      <span className="block text-sm font-medium text-white">Robot</span>
                      <span className="mt-1 block text-[10px] text-white/45">Animated robot</span>
                    </button>
                  </div>
                  <p className="mt-3 text-[10px] text-white/35">Character changes apply immediately.</p>
                </div>
              </div>}
              {settingsTab === "world" && <div className="space-y-4">
                <div className="rounded-[24px] border border-white/10 bg-white/[0.045] p-4"><div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Day and night cycle</p><p className="mt-1 text-xs text-white/45">Duration of one full sunrise-to-night cycle.</p></div><span className="text-xs tabular-nums text-white/70">{dayCycleMinutes} min</span></div><input aria-label="Day and night cycle duration" type="range" min="2" max="20" value={dayCycleMinutes} onChange={e=>setDayCycleMinutes(Number(e.target.value))} className="mt-5 w-full accent-white" /></div>
                <label className="flex min-w-0 items-center justify-between gap-4 rounded-[24px] border border-white/10 bg-white/[0.045] p-4"><span className="min-w-0"><span className="block text-sm font-medium">Ambient atmosphere</span><span className="mt-1 block text-xs text-white/45">Toggle drifting clouds and floating particles.</span></span><input type="checkbox" checked={ambientEffects} onChange={e=>setAmbientEffects(e.target.checked)} className="h-4 w-4 shrink-0 accent-white" /></label>
              </div>}
            </div>
          </section>
        </div>
      )}
      <div className="fixed bottom-[11.5rem] right-5 z-20 grid grid-cols-2 gap-2 md:hidden">
        <button type="button" aria-label="Jump" onPointerDown={(event) => { event.preventDefault(); void audioRef.current?.resume(); inputRef.current.jumpRequested = true; }} className="h-11 min-w-14 rounded-2xl border border-white/30 bg-black/40 px-3 text-[11px] font-semibold text-white shadow-lg backdrop-blur-xl active:scale-95">JUMP</button>
        <button type="button" aria-label="Toggle crouch" aria-pressed={posture === "crouch"} onClick={() => setPosture((value) => value === "crouch" ? "stand" : "crouch")} className={`h-11 min-w-14 rounded-2xl border px-3 text-[11px] font-semibold text-white shadow-lg backdrop-blur-xl active:scale-95 ${posture === "crouch" ? "border-sky-200/60 bg-sky-500/50" : "border-white/30 bg-black/40"}`}>CROUCH</button>
        <button type="button" aria-label="Toggle sit" aria-pressed={posture === "sit"} onClick={() => setPosture((value) => value === "sit" ? "stand" : "sit")} className={`h-11 min-w-14 rounded-2xl border px-3 text-[11px] font-semibold text-white shadow-lg backdrop-blur-xl active:scale-95 ${posture === "sit" ? "border-sky-200/60 bg-sky-500/50" : "border-white/30 bg-black/40"}`}>SIT</button>
        <button type="button" aria-label="Toggle prone" aria-pressed={posture === "prone"} onClick={() => setPosture((value) => value === "prone" ? "stand" : "prone")} className={`h-11 min-w-14 rounded-2xl border px-3 text-[11px] font-semibold text-white shadow-lg backdrop-blur-xl active:scale-95 ${posture === "prone" ? "border-sky-200/60 bg-sky-500/50" : "border-white/30 bg-black/40"}`}>PRONE</button>
      </div>
      <button type="button" aria-label={driving ? "Exit vehicle" : "Enter nearby vehicle"} onClick={() => { void audioRef.current?.resume(); inputRef.current.vehicleAction = true; }}
        className="fixed bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-full border border-white/25 bg-black/40 px-5 py-3 text-xs font-semibold tracking-wide text-white shadow-lg backdrop-blur-xl transition active:scale-95">
        {driving ? "EXIT VEHICLE · E" : "ENTER VEHICLE · E"}
      </button>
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
