"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { animate, AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";
import {
  MdLanguage, MdCode, MdLayers, MdBolt, MdDashboard,
  MdPhoneAndroid, MdDevices, MdArrowOutward, MdClose,
} from "react-icons/md";

const timelineData = [
  { id: "01", date: "Jan 2021", title: "First Steps in Web", description: "Started with HTML, CSS, and JavaScript, learning the foundations of how the web works.", details: "The first milestone was understanding how websites are structured, styled and made interactive. Small experiments with HTML, CSS and JavaScript built the foundation for everything that followed.", icon: <MdLanguage />, tag: "The beginning", skills: ["HTML", "CSS", "JavaScript"] },
  { id: "02", date: "Jun 2021", title: "Enter React.js", description: "Built dynamic interfaces with reusable components, hooks, and props.", details: "React changed the way I approached interfaces. I started thinking in components, managing state, composing reusable UI and building experiences that respond to user input.", icon: <MdCode />, tag: "Frontend", skills: ["React", "JSX", "Hooks", "Component design"] },
  { id: "03", date: "Dec 2021", title: "Modern Frontend Tools", description: "Adopted Tailwind CSS and component-driven design to build cleaner interfaces faster.", details: "I began combining utility-first styling with reusable components and a more deliberate approach to spacing, typography, responsive layouts and visual consistency.", icon: <MdLayers />, tag: "Design systems", skills: ["Tailwind CSS", "Bootstrap", "Responsive UI"] },
  { id: "04", date: "Jul 2022", title: "Next.js Journey", description: "Explored server-side rendering, API routes, and performance-focused web development.", details: "Moving into Next.js introduced routing, rendering strategies, API integration and the importance of performance and discoverability in production web applications.", icon: <MdBolt />, tag: "Full stack", skills: ["Next.js", "React", "REST APIs"] },
  { id: "05", date: "Nov 2023", title: "Full-stack Projects", description: "Built authenticated dashboards and e-commerce experiences using modern web tools.", details: "I moved from isolated interfaces to complete product flows: connecting frontend screens to backend services, working with databases and handling real application state.", icon: <MdDashboard />, tag: "Building products", skills: ["Node.js", "Express", "MongoDB", "Authentication"] },
  { id: "06", date: "Apr 2024", title: "Exploring Mobile", description: "Expanded beyond the browser and began exploring mobile application development.", details: "Android development opened a new space for building experiences that interact closely with device capabilities, system UI and native platform patterns.", icon: <MdPhoneAndroid />, tag: "Mobile", skills: ["Kotlin", "Android", "Jetpack Compose"] },
  { id: "07", date: "Jul 2025", title: "Cross-platform Apps", description: "Moved into building polished mobile experiences and exploring cross-platform development.", details: "The focus shifted toward complete mobile products, thoughtful interaction design, platform integration, release workflows and maintaining apps beyond the first build.", icon: <MdDevices />, tag: "Next chapter", skills: ["React Native", "Jetpack Compose", "Gradle", "GitHub Actions"] },
];

function JourneyCard({ item, active, onOpen, onSelect, dragOpacity }) {
  return (
    <motion.button
      type="button"
      layoutId={active ? `journey-card-${item.id}` : undefined}
      onClick={active ? onOpen : onSelect}
      initial={false}
      animate={{ opacity: active ? 1 : 0.58 }}
      transition={{ type: "spring", stiffness: 210, damping: 26 }}
      whileHover={active ? { y: -2 } : undefined}
      whileTap={{ scale: 0.99 }}
      tabIndex={active ? 0 : -1}
      aria-hidden={!active}
      className={`group relative flex h-full min-h-0 w-full min-w-0 flex-col items-start overflow-hidden rounded-[1.6rem] border bg-white p-5 text-left transition-[border-color,box-shadow,background-color] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:bg-zinc-900 sm:p-7 ${active ? "border-orange-300/80 shadow-[0_22px_65px_-30px_rgba(234,88,12,0.28),0_12px_35px_rgba(15,23,42,0.08)] dark:border-orange-400/35" : "border-zinc-200/80 shadow-[0_8px_24px_rgba(15,23,42,0.06)] dark:border-zinc-800"}`}
    >
      <motion.div className="flex h-full w-full flex-col" style={{ opacity: dragOpacity }}>
      <div className="flex w-full items-start justify-between gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-orange-100 text-2xl text-orange-800 dark:bg-orange-400/10 dark:text-orange-300 sm:h-14 sm:w-14 sm:text-[1.7rem]">{item.icon}</span>
        <span className="rounded-full border border-zinc-200/80 bg-zinc-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">{item.date}</span>
      </div>
      <div className="mt-auto w-full pt-7">
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[10px] font-bold tracking-[0.18em] text-orange-700 dark:text-orange-400">{item.id}</span>
          <span className="h-1 w-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />
          <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">{item.tag}</span>
          <MdArrowOutward className="ml-auto text-lg text-zinc-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-orange-600 dark:text-zinc-500" />
        </div>
        <h3 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-2xl">{item.title}</h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 dark:text-zinc-400">{item.description}</p>
        <div className="mt-4 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-orange-700 dark:text-orange-400"><span className="h-px w-5 bg-orange-500/70" /> Explore milestone</div>
      </div>
      </motion.div>
    </motion.button>
  );
}

export default function Timeline() {
  const prefersReducedMotion = useReducedMotion();
  const [selected, setSelected] = useState(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const pointerStart = useRef(null);
  const suppressClick = useRef(false);
  const dragX = useMotionValue(0);
  const dragOpacity = useTransform(dragX, [-180, 0, 180], [0.28, 1, 0.28]);
  const [swipePower, setSwipePower] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const goTo = useCallback((index) => setActiveIndex((index + timelineData.length) % timelineData.length), []);
  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const goPrevious = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);
  const handlePointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest("a")) return;
    pointerStart.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, id: event.pointerId };
    suppressClick.current = false;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event) => {
    const start = pointerStart.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) > Math.abs(dx) * 1.15 && Math.abs(dy) > 10) return;
    const limit = event.currentTarget.clientWidth * 0.42;
    dragX.set(Math.max(-limit, Math.min(limit, dx)));
  };

  const finishPointer = (event, cancelled = false) => {
    const start = pointerStart.current;
    if (!start || (!cancelled && start.id !== event.pointerId)) return;
    const dx = cancelled ? 0 : event.clientX - start.x;
    const dy = cancelled ? 0 : event.clientY - start.y;
    const elapsed = Math.max(1, event.timeStamp - start.time);
    const distance = Math.abs(dx);
    const velocity = distance / elapsed;
    const width = event.currentTarget.clientWidth || 1;
    const threshold = Math.min(76, Math.max(32, width * 0.075));
    const horizontal = distance > Math.abs(dy) * 1.12;
    const shouldSwipe = !cancelled && horizontal && (distance >= threshold || (distance >= 16 && velocity >= 0.46));
    pointerStart.current = null;
    setIsDragging(false);
    if (shouldSwipe) {
      const direction = dx < 0 ? 1 : -1;
      const steps = distance > width * 0.42 && velocity > 0.85 ? 2 : 1;
      setSwipePower(velocity);
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 420);
      goTo(activeIndex + direction * steps);
      window.setTimeout(() => setSwipePower(0), 520);
    }
    animate(dragX, 0, prefersReducedMotion
      ? { duration: 0.01 }
      : { type: "spring", stiffness: 320 + Math.min(velocity, 1.6) * 110, damping: 30, mass: 0.62 });
  };

  const handlePointerUp = (event) => finishPointer(event);
  const handlePointerCancel = (event) => finishPointer(event, true);

  useEffect(() => {
    if (!selected) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => { if (event.key === "Escape") setSelected(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selected]);

  return (
    <LayoutGroup id="journey-milestones">
    <section id="journey" aria-labelledby="journey-heading" className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
      <div className="mb-7 flex flex-col gap-4 sm:mb-9 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="eyebrow"><span className="eyebrow-dot" /> The path so far</p>
          <h2 id="journey-heading" className="section-heading mt-4">My Journey<span className="accent-text">.</span></h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-zinc-600 dark:text-zinc-400 sm:text-base sm:leading-7">From first lines of HTML to shipping web and mobile products — each chapter added a new tool, perspective, and reason to keep building.</p>
        </div>
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 sm:pb-1"><span className="font-semibold text-zinc-900 dark:text-white">2021</span> — Started <span className="mx-2 text-zinc-300 dark:text-zinc-700">·</span> <span className="font-semibold text-zinc-900 dark:text-white">07</span> — Milestones <span className="mx-2 text-zinc-300 dark:text-zinc-700">·</span> Swipe to move · Tap for details</p>
      </div>

      <div
        className={`relative mx-auto h-[350px] w-full max-w-[1050px] touch-pan-y select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"} sm:h-[380px]`}
        role="region"
        aria-roledescription="carousel"
        aria-label="Journey milestones"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") { event.preventDefault(); goNext(); }
          if (event.key === "ArrowLeft") { event.preventDefault(); goPrevious(); }
        }}
      >
        <motion.div className="absolute inset-0" style={{ x: dragX }}>
        {timelineData.map((item, index) => {
          let distance = index - activeIndex;
          const midpoint = timelineData.length / 2;
          if (distance > midpoint) distance -= timelineData.length;
          if (distance < -midpoint) distance += timelineData.length;
          if (Math.abs(distance) > 1) return null;
          const active = distance === 0;
          return (
            <motion.div
              key={item.id}
              initial={false}
              animate={{ x: `${distance * 91}%`, opacity: active ? 1 : 0.52, scale: active ? 1 : 0.985 }}
              transition={prefersReducedMotion ? { duration: 0.01 } : { type: "spring", stiffness: 230 + Math.min(swipePower, 1.6) * 95, damping: 27, mass: 0.72 }}
              style={{ marginLeft: "max(-43%, -450px)", zIndex: active ? 3 : 1, pointerEvents: "auto" }}
              className="absolute left-1/2 top-2 h-[305px] w-[86%] max-w-[900px] sm:h-[330px] sm:w-[82%]"
            >
              <JourneyCard
                item={item}
                active={active}
                onSelect={() => goTo(index)}
                onOpen={() => { if (suppressClick.current) return; setSelected(item); }}
                dragOpacity={dragOpacity}
              />
            </motion.div>
          );
        })}
        </motion.div>
      </div>

      <div className="mx-auto mt-4 flex max-w-[900px] flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">{String(activeIndex + 1).padStart(2, "0")} <span className="text-zinc-300 dark:text-zinc-700">/</span> {String(timelineData.length).padStart(2, "0")}</span>
          <div className="flex items-center gap-1.5" aria-label="Choose a milestone">
            {timelineData.map((item, index) => (
              <button key={item.id} type="button" onClick={() => goTo(index)} aria-label={`Show ${item.title}`} aria-current={activeIndex === index ? "true" : undefined} className={`h-1.5 rounded-full transition-all duration-300 ${activeIndex === index ? "w-7 bg-orange-600 dark:bg-orange-400" : "w-1.5 bg-zinc-300 hover:bg-zinc-500 dark:bg-zinc-700"}`} />
            ))}
          </div>
          <span className="hidden text-xs text-zinc-500 dark:text-zinc-400 sm:inline">{isDragging ? "Release to navigate" : "Swipe or use arrows to explore"}</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={goPrevious} aria-label="Previous milestone" className="grid h-11 w-11 place-items-center rounded-full border border-zinc-200 bg-white/80 text-zinc-700 shadow-sm backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:border-orange-400 hover:text-orange-700 active:scale-95 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-200"><ArrowLeft size={17} /></button>
          <button type="button" onClick={goNext} aria-label="Next milestone" className="grid h-10 w-10 place-items-center rounded-full border border-zinc-200 bg-white/80 text-zinc-700 shadow-sm backdrop-blur-xl transition hover:border-orange-400 hover:text-orange-700 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-200"><ArrowRight size={17} /></button>
        </div>
      </div>

      <AnimatePresence>
        {selected && (
          <motion.div
            className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-zinc-950/40 p-4 backdrop-blur-xl sm:p-6"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}
            role="presentation"
          >
            <motion.div
              layoutId={`journey-card-${selected.id}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="journey-dialog-title"
              className="relative m-auto w-full max-w-xl overflow-hidden rounded-[2rem] border border-white/70 bg-white p-6 shadow-[0_30px_100px_rgba(0,0,0,0.28)] dark:border-zinc-700 dark:bg-zinc-900 sm:p-8"
              transition={{ layout: { type: "spring", stiffness: 280, damping: 30 }, opacity: { duration: 0.2 } }}
            >
              <button type="button" onClick={() => setSelected(null)} aria-label="Close details" className="absolute right-5 top-5 grid h-10 w-10 place-items-center rounded-full bg-zinc-100 text-zinc-700 transition hover:bg-orange-100 hover:text-orange-800 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-orange-400/15 dark:hover:text-orange-300"><MdClose size={20} /></button>
              <div className="flex items-center gap-4 pr-12">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-orange-100 text-3xl text-orange-800 dark:bg-orange-400/10 dark:text-orange-300">{selected.icon}</span>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-700 dark:text-orange-400">{selected.date} · {selected.tag}</p>
                  <h3 id="journey-dialog-title" className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">{selected.title}</h3>
                </div>
              </div>
              <p className="mt-7 text-sm leading-7 text-zinc-600 dark:text-zinc-300 sm:text-base">{selected.details}</p>
              <div className="mt-7">
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">What I explored</p>
                <div className="flex flex-wrap gap-2">{selected.skills.map((skill) => <span key={skill} className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">{skill}</span>)}</div>
              </div>
              <div className="mt-8 flex items-center justify-between border-t border-zinc-200 pt-5 dark:border-zinc-800">
                <span className="text-xs font-semibold tracking-[0.15em] text-zinc-400">MILESTONE {selected.id} / 07</span>
                <button type="button" onClick={() => setSelected(null)} className="rounded-full bg-orange-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-orange-700">Done</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
    </LayoutGroup>
  );
}
