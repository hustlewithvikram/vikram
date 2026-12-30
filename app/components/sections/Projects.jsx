"use client";

import { useCallback, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import Image from "next/image";
import { ArrowLeft, ArrowRight, ArrowUpRight, Github } from "lucide-react";

const projects = [
  { number: "01", title: "Location Dots", category: "Android · Kotlin · Jetpack Compose", description: "A location timeline that turns everyday movement into a thoughtful visual history of places visited.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/location-dots" }] },
  { number: "02", title: "Expressive Island", category: "Android · Kotlin · System UI", description: "A flexible Dynamic Island-inspired Android experience with live activities, gestures and expressive interactions.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/expressive-island" }] },
  { number: "03", title: "NearShare", category: "Android · Kotlin · Connectivity", description: "A nearby sharing app focused on making local device-to-device transfers simple and approachable.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/nearshare" }] },
  { number: "04", title: "Shop Now", category: "Next.js · React · MongoDB", description: "An e-commerce experience focused on clear product discovery and a streamlined shopping flow.", image: "/images/projects/shopnowlogo.png", links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/shopnow" }] },
  { number: "05", title: "Advit Design Studio", category: "Next.js · React · Resend", description: "A studio portfolio website designed to present creative work through a clean, considered interface.", image: "/images/projects/advitdesignstudio.jpg", links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/advit" }] },
  { number: "06", title: "Deep Notes", category: "Android · Kotlin · Room · Jetpack Compose", description: "A note-taking app inspired by Google Keep, with local storage, dynamic color, swipe actions and content search.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/deepnotes" }] },
  { number: "07", title: "Task Management", category: "Angular · Express · Node.js", description: "A full-stack task management application with an Angular interface and an Express backend.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/task-management" }] },
  { number: "08", title: "iCamera", category: "Android · Kotlin · CameraX · Camera2", description: "An adaptive Android camera experience inspired by iPhone Camera, discovering each device’s real lens, resolution, frame-rate and capture capabilities.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/i-camera" }] },
  { number: "09", title: "Adaptive Icon Studio", category: "React · TypeScript · Vite · SVG · Canvas", description: "A browser-based Android icon workspace for importing drawable XML, previewing adaptive masks, adjusting layers and exporting launcher assets.", image: null, links: [{ label: "GitHub", href: "https://github.com/hustlewithvikram/aais" }] },
];

const coverStyles = [
  "from-sky-950 via-blue-900 to-cyan-700",
  "from-fuchsia-950 via-violet-900 to-indigo-700",
  "from-emerald-950 via-teal-900 to-cyan-800",
  "from-amber-950 via-orange-900 to-rose-800",
  "from-rose-950 via-pink-900 to-violet-800",
  "from-slate-950 via-slate-800 to-blue-900",
  "from-indigo-950 via-blue-900 to-slate-700",
  "from-neutral-950 via-zinc-800 to-stone-600",
  "from-orange-950 via-red-900 to-amber-700",
];

function getRelativePosition(index, activeIndex) {
  const midpoint = projects.length / 2;
  let distance = index - activeIndex;
  if (distance > midpoint) distance -= projects.length;
  if (distance < -midpoint) distance += projects.length;
  return distance;
}

function ProjectArtwork({ project, index }) {
  const initials = project.title.split(" ").map((word) => word[0]).join("").slice(0, 3);

  return (
    <div className={`relative h-full min-h-[220px] overflow-hidden bg-gradient-to-br ${coverStyles[index % coverStyles.length]}`}>
      {project.image ? (
        <Image
          src={project.image}
          alt={`${project.title} project preview`}
          fill
          sizes="(max-width: 768px) 82vw, 720px"
          className="object-cover"
          priority={index === 0}
        />
      ) : (
        <>
          <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/15" />
          <div className="absolute -right-1 -top-9 h-44 w-44 rounded-full border border-white/10" />
          <div className="absolute -bottom-28 -left-12 h-64 w-64 rounded-full bg-white/[0.07] blur-2xl" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(255,255,255,0.16),transparent_42%)]" />
          <span className="absolute left-7 top-1/2 -translate-y-1/2 text-[clamp(5rem,13vw,10rem)] font-extrabold leading-none tracking-[-0.12em] text-white/[0.88]">
            {initials}<span className="text-orange-300">.</span>
          </span>
          <span className="absolute bottom-6 right-7 text-[10px] font-semibold uppercase tracking-[0.24em] text-white/55">Concept · Build · Iterate</span>
        </>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/10" />
      <span className="absolute left-5 top-5 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 text-[10px] font-semibold tracking-[0.18em] text-white backdrop-blur-xl">
        PROJECT {project.number}
      </span>
    </div>
  );
}

export default function Projects() {
  const [activeIndex, setActiveIndex] = useState(0);
  const pointerStart = useRef(null);
  const suppressClick = useRef(false);
  const dragX = useMotionValue(0);
  const dragOpacity = useTransform(dragX, [-190, 0, 190], [0.22, 1, 0.22]);
  const [swipePower, setSwipePower] = useState(0);
  const prefersReducedMotion = useReducedMotion();

  const goTo = useCallback((index) => {
    setActiveIndex((index + projects.length) % projects.length);
  }, []);

  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const goPrevious = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);

  const handlePointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest("a, button")) return;
    pointerStart.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, pointerId: event.pointerId };
    suppressClick.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event) => {
    const start = pointerStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) * 1.12 && Math.abs(dy) > 10) return;
    const limit = event.currentTarget.clientWidth * 0.42;
    dragX.set(Math.max(-limit, Math.min(limit, dx)));
  };

  const finishPointer = (event, cancelled = false) => {
    const start = pointerStart.current;
    if (!start || (!cancelled && start.pointerId !== event.pointerId)) return;
    const deltaX = cancelled ? 0 : event.clientX - start.x;
    const deltaY = cancelled ? 0 : event.clientY - start.y;
    const distance = Math.abs(deltaX);
    const elapsed = Math.max(1, event.timeStamp - start.time);
    const velocity = distance / elapsed;
    const width = event.currentTarget.clientWidth || 1;
    const threshold = Math.min(82, Math.max(34, width * 0.075));
    const horizontal = distance > Math.abs(deltaY) * 1.12;
    const shouldSwipe = !cancelled && horizontal && (distance >= threshold || (distance >= 17 && velocity >= 0.46));
    pointerStart.current = null;
    if (shouldSwipe) {
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 420);
      setSwipePower(velocity);
      window.setTimeout(() => setSwipePower(0), 520);
      if (deltaX < 0) goNext();
      else goPrevious();
    }
    animate(dragX, 0, prefersReducedMotion
      ? { duration: 0.01 }
      : { type: "spring", stiffness: 330 + Math.min(velocity, 1.8) * 115, damping: 30, mass: 0.62 });
  };

  const handlePointerUp = (event) => finishPointer(event);
  const handlePointerCancel = (event) => finishPointer(event, true);

  return (
    <section id="projects" className="section-space overflow-hidden">
      <div className="section-container">
        <div className="mb-8 flex flex-col justify-between gap-5 sm:mb-10 lg:flex-row lg:items-end">
          <div>
            <p className="eyebrow"><span className="eyebrow-dot" /> Selected work</p>
            <h2 className="section-heading mt-5">Things I’ve <span className="accent-text">built.</span></h2>
          </div>
          <div className="flex items-end justify-between gap-4 lg:max-w-sm">
            <p className="text-sm leading-7 text-zinc-600 dark:text-zinc-400">A collection of real projects, experiments and products — made through curiosity, problem-solving and plenty of iteration.</p>
            <a href="https://github.com/hustlewithvikram?tab=repositories" target="_blank" rel="noreferrer" className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800 dark:text-orange-400 sm:inline-flex">All repositories <ArrowUpRight size={14} /></a>
          </div>
        </div>

        <div
          className="relative mx-auto h-[510px] w-full max-w-[1180px] touch-pan-y cursor-grab select-none active:cursor-grabbing sm:h-[570px] lg:h-[600px]"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerCancel}
          style={{ perspective: "1600px", perspectiveOrigin: "50% 44%" }}
          role="region"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              goNext();
            }
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              goPrevious();
            }
          }}
          aria-roledescription="carousel"
          aria-label="Selected projects"
        >
          <div className="absolute inset-x-0 top-0 h-[82%] rounded-[2.5rem] bg-gradient-to-b from-zinc-100/80 via-zinc-50/30 to-transparent dark:from-zinc-900/70 dark:via-zinc-950/20" />
          <motion.div className="absolute inset-0" style={{ x: dragX }}>
          {projects.map((project, index) => {
            const distance = getRelativePosition(index, activeIndex);
            const isActive = distance === 0;
            const depth = Math.abs(distance);
            const x = distance * 57;
            const scale = isActive ? 1 : depth === 1 ? 0.78 : depth === 2 ? 0.61 : 0.48;
            const opacity = isActive ? 1 : depth === 1 ? 0.82 : depth === 2 ? 0.48 : 0.18;

            return (
              <motion.article
                key={project.number}
                initial={false}
                animate={{
                  x: `${x}%`,
                  scale,
                  rotateY: distance * -31,
                  z: isActive ? 100 : depth === 1 ? -90 : depth === 2 ? -230 : -360,
                  opacity,
                }}
                transition={prefersReducedMotion ? { duration: 0.01 } : { type: "spring", stiffness: 190 + Math.min(swipePower, 1.8) * 105, damping: 25, mass: 0.7 }}
                onClick={() => { if (!isActive && !suppressClick.current) goTo(index); }}
                style={{
                  marginLeft: "max(-36%, -310px)",
                  transformStyle: "preserve-3d",
                  zIndex: 10 - Math.abs(distance),
                  pointerEvents: isActive || depth <= 1 ? "auto" : "none",
                }}
                className={`absolute left-1/2 top-2 h-[440px] w-[72%] max-w-[720px] overflow-hidden rounded-[1.8rem] border bg-white shadow-[0_24px_70px_-28px_rgba(0,0,0,0.35)] dark:bg-zinc-900 sm:top-3 sm:h-[490px] sm:rounded-[2.2rem] ${isActive ? "border-zinc-300/90 dark:border-zinc-600/80" : "border-zinc-200/70 dark:border-zinc-700/60"} `}
                aria-label={`${project.title}, ${isActive ? "current project" : "select project"}`}
                aria-hidden={!isActive}
              >
                <div className="h-[48%] overflow-hidden sm:h-[52%]">
                  <ProjectArtwork project={project} index={index} />
                </div>
                <motion.div className="flex h-[52%] flex-col px-5 pb-5 pt-4 sm:h-[48%] sm:px-8 sm:pb-7 sm:pt-5" style={{ opacity: dragOpacity }}>
                  <p className="text-[9px] font-bold uppercase leading-5 tracking-[0.16em] text-orange-700 dark:text-orange-400 sm:text-[10px]">{project.category}</p>
                  <h3 className="mt-1 text-[clamp(1.35rem,3vw,2rem)] font-semibold leading-tight tracking-[-0.045em] text-zinc-950 dark:text-white">{project.title}</h3>
                  <p className="mt-2 line-clamp-3 max-w-2xl text-xs leading-5 text-zinc-600 dark:text-zinc-400 sm:text-sm sm:leading-6">{project.description}</p>
                  <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                    <span className="text-[10px] font-semibold tabular-nums tracking-[0.18em] text-zinc-400 dark:text-zinc-500">{project.number} <span className="mx-1 text-zinc-300 dark:text-zinc-700">/</span> {String(projects.length).padStart(2, "0")}</span>
                    <div className="flex flex-wrap gap-2">
                      {project.links.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          target="_blank"
                          rel="noreferrer"
                          tabIndex={isActive ? 0 : -1}
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex min-h-9 items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-800 transition hover:border-orange-400 hover:bg-orange-50 hover:text-orange-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-orange-400 dark:hover:bg-orange-950/40 dark:hover:text-orange-300"
                        >
                          <Github size={13} /> {link.label} <ArrowUpRight size={13} />
                        </a>
                      ))}
                    </div>
                  </div>
                </motion.div>
              </motion.article>
            );
          })}
          </motion.div>
        </div>

        <div className="relative z-20 mx-auto mt-1 flex max-w-[720px] flex-col items-center gap-4 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">{String(activeIndex + 1).padStart(2, "0")} <span className="text-zinc-300 dark:text-zinc-700">/</span> {String(projects.length).padStart(2, "0")}</span>
            <div className="flex items-center gap-1.5" aria-label="Choose a project">
              {projects.map((project, index) => (
                <button
                  key={project.number}
                  type="button"
                  onClick={() => goTo(index)}
                  aria-label={`Show ${project.title}`}
                  aria-current={activeIndex === index ? "true" : undefined}
                  className={`h-1.5 rounded-full transition-all duration-300 ${activeIndex === index ? "w-7 bg-orange-600 dark:bg-orange-400" : "w-1.5 bg-zinc-300 hover:bg-zinc-500 dark:bg-zinc-700 dark:hover:bg-zinc-500"}`}
                />
              ))}
            </div>
            <span className="hidden text-xs text-zinc-500 dark:text-zinc-400 sm:inline">Swipe or use arrows to explore</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={goPrevious} aria-label="Previous project" className="grid h-11 w-11 place-items-center rounded-full border border-zinc-200 bg-white/80 text-zinc-700 shadow-sm backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-orange-400 hover:text-orange-700 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-200 dark:hover:text-orange-300">
              <ArrowLeft size={17} />
            </button>
            <button type="button" onClick={goNext} aria-label="Next project" className="grid h-11 w-11 place-items-center rounded-full border border-zinc-200 bg-white/80 text-zinc-700 shadow-sm backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-orange-400 hover:text-orange-700 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-200 dark:hover:text-orange-300">
              <ArrowRight size={17} />
            </button>
            <a href="https://github.com/hustlewithvikram?tab=repositories" target="_blank" rel="noreferrer" className="ml-1 inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-400">
              All projects <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
