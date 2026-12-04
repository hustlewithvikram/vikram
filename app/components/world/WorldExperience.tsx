"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type SectionId = "about" | "experience" | "projects" | "skills" | "contact";
type Section = { id: SectionId; label: string; place: string; z: number; eyebrow: string; title: string; description: string; details: string[]; links?: { label: string; href: string }[] };

const sections: Section[] = [
  { id: "about", label: "About", place: "HOME BASE", z: 0, eyebrow: "A LITTLE ABOUT ME", title: "Vikram Vishwakarma", description: "Developer, designer and product builder based in India. I enjoy turning thoughtful ideas into useful, polished experiences across web and mobile.", details: ["Computer Science graduate from Maharashtra", "Working in Quality Engineering & Assurance", "Interested in frontend engineering, Android and AI"] },
  { id: "experience", label: "Experience", place: "OFFICE DISTRICT", z: -34, eyebrow: "PROFESSIONAL JOURNEY", title: "Quality Engineering & Assurance", description: "Currently working at Cognizant, bringing a quality-first mindset to software delivery while continuing to build products outside work.", details: ["Cognizant — QEA", "Web and mobile development background", "Focused on reliable, maintainable user experiences"] },
  { id: "projects", label: "Projects", place: "THE WORKSHOP", z: -68, eyebrow: "SELECTED BUILDS", title: "Things I've built", description: "A selection of experiments and products shaped by curiosity, problem-solving and plenty of iteration.", details: ["Location Dots — location timeline for Android", "Expressive Island — Dynamic Island-inspired Android experience", "iCamera — adaptive Android camera experience", "Adaptive Icon Studio — browser-based icon workspace"], links: [{ label: "GitHub repositories", href: "https://github.com/hustlewithvikram?tab=repositories" }] },
  { id: "skills", label: "Skills", place: "TECH HUB", z: -102, eyebrow: "TOOLS OF THE TRADE", title: "My technology stack", description: "A practical mix of frontend, mobile, backend and development tooling.", details: ["React, Next.js, React Native, JavaScript, TypeScript", "Kotlin, Android, Jetpack Compose", "Python, Node.js, MongoDB, Firebase", "Git, Gradle, GitHub Actions, Tailwind CSS"] },
  { id: "contact", label: "Contact", place: "WATERFRONT", z: -136, eyebrow: "START A CONVERSATION", title: "Let's build something useful.", description: "Have an idea, opportunity or interesting problem? Get in touch.", details: ["Email: vs423502@gmail.com", "LinkedIn: hustlewithvikram", "GitHub: hustlewithvikram"], links: [{ label: "Email Vikram", href: "mailto:vs423502@gmail.com" }, { label: "LinkedIn", href: "https://www.linkedin.com/in/hustlewithvikram" }, { label: "Instagram", href: "https://instagram.com/hustlewithvikram" }] }
];

function makeBuilding(scene: THREE.Scene, x: number, z: number, width: number, height: number, depth: number, color: number, seed: number) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.08 }));
  body.position.set(x, height / 2, z);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);
  const floors = Math.max(2, Math.floor(height / 3.1));
  const cols = Math.max(2, Math.floor(width / 2.3));
  const windowMaterial = new THREE.MeshStandardMaterial({ color: 0xffd5a0, emissive: 0x8b4b24, emissiveIntensity: 0.28, roughness: 0.4 });
  for (let floor = 0; floor < floors; floor++) {
    for (let col = 0; col < cols; col++) {
      if ((floor * 7 + col * 3 + seed) % 5 === 0) continue;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.25, 0.08), windowMaterial);
      win.position.set(x - width / 2 + (col + 0.7) * width / (cols + 0.3), floor * (height / floors) + 1.5, z - depth / 2 - 0.05);
      scene.add(win);
    }
  }
}

function createAvatar(scene: THREE.Scene) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xb87955, roughness: 0.85 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.9 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x263447, roughness: 0.95 });
  const shoes = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.9 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x211a18, roughness: 0.95 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.62, 4, 8), shirt);
  torso.position.y = 1.25;
  root.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), skin);
  head.position.y = 1.98;
  root.add(head);
  const hairstyle = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  hairstyle.position.y = 2.08;
  root.add(hairstyle);
  const armPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.39, 1.48, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.42, 3, 7), shirt);
    upper.position.y = -0.26;
    arm.add(upper);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), skin);
    hand.position.y = -0.58;
    arm.add(hand);
    root.add(arm);
    armPivots.push(arm);
  }
  const legPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.17, 0.83, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.48, 3, 8), pants);
    thigh.position.y = -0.27;
    leg.add(thigh);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.38), shoes);
    shoe.position.set(0, -0.61, -0.09);
    leg.add(shoe);
    root.add(leg);
    legPivots.push(leg);
  }
  root.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.castShadow = true; obj.receiveShadow = true; } });
  scene.add(root);
  return { root, armPivots, legPivots };
}

export default function WorldExperience() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const [nearbySection, setNearbySection] = useState<SectionId | null>(null);
  const [intro, setIntro] = useState(true);
  const keys = useRef<Record<string, boolean>>({});
  const mobileDirectionRef = useRef("");
  const manualRef = useRef(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe8a27d);
    scene.fog = new THREE.FogExp2(0xe8a27d, 0.008);
    const camera = new THREE.PerspectiveCamera(57, mount.clientWidth / mount.clientHeight, 0.1, 350);
    camera.position.set(0, 4.1, 8);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffe1c1, 0x46505e, 2.0));
    const sun = new THREE.DirectionalLight(0xffc08b, 3.1);
    sun.position.set(-28, 42, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -35; sun.shadow.camera.right = 35; sun.shadow.camera.top = 45; sun.shadow.camera.bottom = -45;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x9cb9dc, 0.65);
    fill.position.set(20, 12, -40);
    scene.add(fill);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 260), new THREE.MeshStandardMaterial({ color: 0xb69a82, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.08, -62); ground.receiveShadow = true; scene.add(ground);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(12, 240), new THREE.MeshStandardMaterial({ color: 0x34383d, roughness: 0.96 }));
    road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -62); road.receiveShadow = true; scene.add(road);
    for (const side of [-1, 1]) {
      const sidewalk = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 240), new THREE.MeshStandardMaterial({ color: 0xb8a99a, roughness: 1 }));
      sidewalk.rotation.x = -Math.PI / 2; sidewalk.position.set(side * 7.6, 0.015, -62); scene.add(sidewalk);
    }
    const lineMaterial = new THREE.MeshStandardMaterial({ color: 0xf2d8a7, emissive: 0x4b3520, emissiveIntensity: 0.2 });
    for (let z = 50; z > -180; z -= 9) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 3.5), lineMaterial);
      dash.position.set(0, 0.025, z); scene.add(dash);
    }
    const palette = [0x8c9298, 0xc4b8a8, 0x9b9b91, 0x6f7d85, 0xd0b39a, 0x8d827b];
    for (let i = 0; i < 16; i++) {
      const z = 36 - i * 12;
      makeBuilding(scene, -13 - (i % 3) * 1.8, z, 8 + (i % 2) * 3, 10 + (i % 5) * 3, 8, palette[i % palette.length], i);
      makeBuilding(scene, 13 + (i % 2) * 2, z - 5, 8 + (i % 3), 12 + ((i + 2) % 5) * 3, 9, palette[(i + 2) % palette.length], i + 5);
    }
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x465c43, roughness: 1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x594334, roughness: 1 });
    for (let i = 0; i < 18; i++) {
      const z = 30 - i * 10;
      for (const side of [-1, 1]) {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.5, 7), trunkMat);
        trunk.position.set(side * 9.8, 1.75, z); scene.add(trunk);
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.45, 9, 7), treeMat);
        crown.scale.set(1.2, 0.72, 1.2); crown.position.set(side * 9.8, 4.0, z); scene.add(crown);
      }
    }
    // Workshop landmark
    const garage = new THREE.Mesh(new THREE.BoxGeometry(11, 5, 8), new THREE.MeshStandardMaterial({ color: 0x5b626a, roughness: 0.8 }));
    garage.position.set(-13, 2.5, -68); scene.add(garage);
    const garageDoor = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x252b31, metalness: 0.35, roughness: 0.55 }));
    garageDoor.position.set(-13, 1.65, -63.9); scene.add(garageDoor);
    // Waterfront at the end of the boulevard
    const water = new THREE.Mesh(new THREE.PlaneGeometry(100, 35), new THREE.MeshStandardMaterial({ color: 0x547f8d, roughness: 0.35, metalness: 0.1 }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, -0.02, -166); scene.add(water);

    const avatar = createAvatar(scene);
    avatar.root.position.set(0, 0, 18);
    const clock = new THREE.Clock();
    let frame = 0;
    let introElapsed = 0;
    let lastNearby = "";
    let isManual = manualRef.current;
    let walkPhase = 0;
    const target = new THREE.Vector3();
    const cameraOffset = new THREE.Vector3(0, 4.0, 7.8);
    const resize = () => {
      const w = mount.clientWidth; const h = mount.clientHeight;
      camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 700 ? 1.1 : 1.5));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.04);
      const player = avatar.root;
      let moving = false;
      let forward = 0;
      let lateral = 0;
      if (manualRef.current) isManual = true;
      if (!isManual) {
        introElapsed += delta;
        if (introElapsed < 5.2) { forward = 1; moving = true; }
        else { isManual = true; manualRef.current = true; }
      } else {
        const state = keys.current;
        forward = (state.w || state.arrowup ? 1 : 0) - (state.s || state.arrowdown ? 1 : 0);
        lateral = (state.d || state.arrowright ? 1 : 0) - (state.a || state.arrowleft ? 1 : 0);
        if (mobileDirectionRef.current === "up") forward = 1;
        if (mobileDirectionRef.current === "down") forward = -1;
        if (mobileDirectionRef.current === "left") lateral = -1;
        if (mobileDirectionRef.current === "right") lateral = 1;
        moving = forward !== 0 || lateral !== 0;
      }
      if (moving) {
        const speed = isManual ? 8 : 3.5;
        player.position.z -= forward * speed * delta;
        player.position.x += lateral * speed * delta;
        player.position.x = THREE.MathUtils.clamp(player.position.x, -4.3, 4.3);
        player.position.z = THREE.MathUtils.clamp(player.position.z, -148, 20);
        if (lateral !== 0) player.rotation.y = THREE.MathUtils.damp(player.rotation.y, lateral * 0.28, 5, delta);
        else player.rotation.y = THREE.MathUtils.damp(player.rotation.y, 0, 4, delta);
        walkPhase += delta * (isManual ? 9 : 6);
      }
      avatar.legPivots[0].rotation.x = moving ? Math.sin(walkPhase) * 0.65 : THREE.MathUtils.damp(avatar.legPivots[0].rotation.x, 0, 8, delta);
      avatar.legPivots[1].rotation.x = moving ? Math.sin(walkPhase + Math.PI) * 0.65 : THREE.MathUtils.damp(avatar.legPivots[1].rotation.x, 0, 8, delta);
      avatar.armPivots[0].rotation.x = moving ? Math.sin(walkPhase + Math.PI) * 0.42 : 0;
      avatar.armPivots[1].rotation.x = moving ? Math.sin(walkPhase) * 0.42 : 0;
      avatar.root.position.y = moving ? Math.abs(Math.sin(walkPhase * 2)) * 0.035 : 0;
      target.set(player.position.x, 1.35, player.position.z);
      const desired = target.clone().add(cameraOffset);
      camera.position.lerp(desired, 1 - Math.exp(-5 * delta));
      camera.lookAt(target.x, target.y, target.z - 1.5);
      const closest = sections.reduce((best, section) => Math.abs(player.position.z - section.z) < Math.abs(player.position.z - best.z) ? section : best, sections[0]);
      const nextNearby = Math.abs(player.position.z - closest.z) < 8 ? closest.id : "";
      if (nextNearby !== lastNearby) { lastNearby = nextNearby; setNearbySection((nextNearby || null) as SectionId | null); }
      renderer.render(scene, camera);
    };
    animate();
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
      keys.current[key] = true;
      if (key === "e" && lastNearby) setActiveSection(lastNearby as SectionId);
      if (key === "escape") setActiveSection(null);
      if (key === "enter") { isManual = true; manualRef.current = true; setIntro(false); }
    };
    const onKeyUp = (event: KeyboardEvent) => { keys.current[event.key.toLowerCase()] = false; };
    const onWindowBlur = () => { keys.current = {}; mobileDirectionRef.current = ""; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      scene.traverse((obj) => { if (obj instanceof THREE.Mesh) { obj.geometry.dispose(); const materials = Array.isArray(obj.material) ? obj.material : [obj.material]; materials.forEach((material) => material.dispose()); } });
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []);

  const selected = sections.find((section) => section.id === activeSection);
  const openSection = (id: SectionId) => { setActiveSection(id); setIntro(false); };

  return (
    <main className="relative h-[100svh] min-h-[560px] w-full overflow-hidden bg-[#171d25] text-white">
      <div ref={mountRef} className="absolute inset-0" aria-label="Interactive 3D city portfolio" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/45" />
      <header className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-4 sm:p-7">
        <div className="pointer-events-auto">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-white/65">AN INTERACTIVE PORTFOLIO</p>
          <p className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">VIKRAM<span className="text-orange-300">.</span></p>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="hidden rounded-full border border-white/20 bg-black/25 px-3 py-2 text-[10px] font-semibold tracking-[0.15em] text-white/75 backdrop-blur-xl sm:inline-flex">SUNSET DISTRICT</span>
          <button onClick={() => setIntro(true)} className="rounded-full border border-white/25 bg-black/30 px-4 py-2.5 text-xs font-semibold backdrop-blur-xl transition hover:bg-white/15">How to play</button>
        </div>
      </header>
      <nav className="absolute left-1/2 top-[5.3rem] z-20 flex max-w-[94vw] -translate-x-1/2 gap-1 overflow-x-auto rounded-full border border-white/20 bg-black/30 p-1.5 shadow-xl backdrop-blur-xl sm:top-7 sm:left-auto sm:right-7 sm:translate-x-0">
        {sections.map((section) => <button key={section.id} onClick={() => openSection(section.id)} className={"whitespace-nowrap rounded-full px-3 py-2 text-[10px] font-semibold transition sm:px-3.5 " + (activeSection === section.id ? "bg-white text-zinc-950" : "text-white/80 hover:bg-white/15")}>{section.label}</button>)}
      </nav>
      {nearbySection && !activeSection && <div className="absolute bottom-28 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/25 bg-black/45 px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-xl sm:bottom-10"><span className="mr-2 text-orange-300">●</span>Press <b className="mx-1 text-white">E</b> to explore {sections.find((s) => s.id === nearbySection)?.label}</div>}
      <div className="absolute bottom-4 left-4 z-20 rounded-2xl border border-white/15 bg-black/30 px-3 py-2.5 text-[10px] leading-5 text-white/75 backdrop-blur-xl sm:bottom-7 sm:left-7">
        <p className="font-bold tracking-[0.16em] text-white/90">CONTROLS</p>
        <p>WASD / arrows · Move</p><p>E · Interact · ESC · Close</p>
      </div>
      <div className="absolute bottom-4 right-4 z-20 grid grid-cols-3 gap-1.5 sm:hidden">
        <span />
        {["up"].map((d) => <button key={d} aria-label="Move forward" onPointerDown={() => { mobileDirectionRef.current = d; }} onPointerUp={() => { mobileDirectionRef.current = ""; }} onPointerLeave={() => { mobileDirectionRef.current = ""; }} onPointerCancel={() => { mobileDirectionRef.current = ""; }} className="h-11 w-11 touch-none select-none rounded-xl border border-white/25 bg-black/35 text-lg backdrop-blur-xl">↑</button>)}
        <span />
        {["left", "down", "right"].map((d) => <button key={d} aria-label={d === "left" ? "Move left" : d === "down" ? "Move backward" : "Move right"} onPointerDown={() => { mobileDirectionRef.current = d; }} onPointerUp={() => { mobileDirectionRef.current = ""; }} onPointerLeave={() => { mobileDirectionRef.current = ""; }} onPointerCancel={() => { mobileDirectionRef.current = ""; }} className="h-11 w-11 touch-none select-none rounded-xl border border-white/25 bg-black/35 text-lg backdrop-blur-xl">{d === "left" ? "←" : d === "down" ? "↓" : "→"}</button>)}
      </div>
      {intro && <div className="absolute inset-0 z-30 grid place-items-center bg-[#111820]/55 p-5 backdrop-blur-[3px]">
        <div className="w-full max-w-lg rounded-[2rem] border border-white/20 bg-[#17212c]/90 p-6 shadow-2xl backdrop-blur-2xl sm:p-9">
          <p className="text-[10px] font-bold tracking-[0.25em] text-orange-300">WELCOME TO MY WORLD</p>
          <h1 className="mt-3 text-4xl font-semibold leading-[0.98] tracking-[-0.06em] sm:text-5xl">A portfolio you can <span className="text-orange-300">walk through.</span></h1>
          <p className="mt-4 text-sm leading-7 text-white/70">Explore my work through a small city built around the things I create. The camera follows close behind as the journey begins.</p>
          <div className="mt-6 grid grid-cols-2 gap-3 text-xs text-white/70"><div className="rounded-2xl bg-white/5 p-3"><b className="block text-white">W A S D</b>Move around</div><div className="rounded-2xl bg-white/5 p-3"><b className="block text-white">E</b>Explore a location</div></div>
          <button onClick={() => { setIntro(false); manualRef.current = true; }} className="mt-6 w-full rounded-full bg-orange-400 px-5 py-3.5 text-sm font-bold text-[#171d25] transition hover:bg-orange-300">Start exploring <span aria-hidden="true">→</span></button>
        </div>
      </div>}
      {selected && <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4 backdrop-blur-md sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveSection(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="world-panel-title" className="relative max-h-[min(82svh,760px)] w-full max-w-xl overflow-y-auto rounded-[1.8rem] border border-white/25 bg-[#f5f2ed] p-6 text-zinc-900 shadow-2xl sm:p-8">
          <button onClick={() => setActiveSection(null)} aria-label="Close section" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-zinc-200 text-lg hover:bg-zinc-300">×</button>
          <p className="text-[10px] font-bold tracking-[0.22em] text-orange-700">{selected.eyebrow}</p>
          <h2 id="world-panel-title" className="mt-3 pr-8 text-3xl font-semibold leading-tight tracking-[-0.05em] sm:text-4xl">{selected.title}</h2>
          <p className="mt-4 text-sm leading-7 text-zinc-600">{selected.description}</p>
          <ul className="mt-5 space-y-2">{selected.details.map((detail) => <li key={detail} className="flex gap-3 text-sm leading-6 text-zinc-700"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-600" />{detail}</li>)}</ul>
          {selected.links && <div className="mt-7 flex flex-wrap gap-2">{selected.links.map((link) => <a key={link.href} href={link.href} target={link.href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer" className="rounded-full bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-orange-700">{link.label} ↗</a>)}</div>}
          <div className="mt-8 border-t border-zinc-300 pt-4 text-[10px] font-semibold tracking-[0.15em] text-zinc-400">{selected.place} · VIKRAM&apos;S WORLD</div>
        </section>
      </div>}
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 text-[9px] font-semibold tracking-[0.22em] text-white/45 sm:block">A SMALL CITY. A LOT OF THINGS TO BUILD.</div>
    </main>
  );
}
