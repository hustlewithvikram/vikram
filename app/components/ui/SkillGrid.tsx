"use client";

import { useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { Braces, Database, Smartphone, Wrench, ArrowUpRight, X } from "lucide-react";

const groups = [
  { icon: Braces, title: "Frontend", detail: "Interfaces & experiences", tone: "orange", skills: [["React", 90], ["Next.js", 82], ["React Native", 88], ["JavaScript", 88], ["TypeScript", 78], ["Tailwind CSS", 90]] },
  { icon: Database, title: "Backend", detail: "Services & persistence", tone: "blue", skills: [["Node.js", 72], ["Python", 70], ["Express", 72], ["MongoDB", 68], ["REST APIs", 82], ["Firebase", 65]] },
  { icon: Smartphone, title: "Mobile", detail: "Native & cross-platform", tone: "violet", skills: [["Kotlin", 72], ["Jetpack Compose", 76], ["Android", 82], ["Gradle", 70], ["Room", 65], ["ADB", 72]] },
  { icon: Wrench, title: "Tools & workflow", detail: "Build, ship & iterate", tone: "green", skills: [["Git", 85], ["GitHub", 90], ["Linux", 72], ["Figma", 78], ["Postman", 75], ["VS Code", 92]] },
];

const tones: Record<string, string> = {
  orange: "bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-300",
  blue: "bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300",
  violet: "bg-violet-100 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300",
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
};

type SkillGroup = (typeof groups)[number];

export default function SkillGrid() {
  const [selected, setSelected] = useState<SkillGroup | null>(null);
  return (
    <LayoutGroup id="toolkit-cards">
      <section id="skills" aria-labelledby="skills-heading" className="relative overflow-hidden border-y border-zinc-200/80 bg-zinc-50/80 px-4 py-14 transition-colors duration-500 dark:border-zinc-800 dark:bg-zinc-900/35 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
        <div className="section-container">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:mb-10 sm:flex-row sm:items-end">
            <div>
              <p className="eyebrow"><span className="eyebrow-dot" /> The toolkit</p>
              <h2 id="skills-heading" className="section-heading mt-4">Tools of the <span className="accent-text">dev.</span></h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-zinc-600 dark:text-zinc-400 sm:leading-7">A practical mix of technologies I use to design, develop, debug and ship products.</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {groups.map(({ icon: Icon, title, detail, tone, skills }, index) => (
              <motion.button
                key={title}
                type="button"
                layout
                layoutId={`tool-card-${title}`}
                onClick={() => setSelected({ icon: Icon, title, detail, tone, skills })}
                onTap={() => setSelected({ icon: Icon, title, detail, tone, skills })}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ type: "spring", stiffness: 240, damping: 28, delay: index * 0.045 }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.965, y: 2 }}
                className="group relative flex min-h-[230px] min-w-0 flex-col overflow-hidden rounded-[1.75rem] border border-zinc-200/90 bg-white p-5 text-left shadow-[0_4px_20px_rgba(24,24,27,0.035)] transition-colors hover:border-orange-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-orange-400/50 sm:p-6"
              >
                <div className="flex w-full items-start justify-between">
                  <span className={`grid h-12 w-12 place-items-center rounded-[1.15rem] ${tones[tone]}`}><Icon size={21} strokeWidth={1.9} /></span>
                  <span className="rounded-full bg-zinc-100 px-3 py-1.5 text-[10px] font-semibold tabular-nums text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">{String(skills.length).padStart(2, "0")} skills</span>
                </div>
                <div className="mt-auto pt-6">
                  <h3 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">{title}</h3>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{detail}</p>
                </div>
                <div className="mt-5 flex w-full items-center justify-between border-t border-zinc-100 pt-4 dark:border-zinc-800">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Explore skills</span>
                  <ArrowUpRight size={15} className="text-zinc-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-orange-600 dark:text-zinc-600 dark:group-hover:text-orange-400" />
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      <AnimatePresence>
        {selected && (
          <motion.div
            className="fixed inset-0 z-[110] grid place-items-center overflow-y-auto bg-zinc-950/45 p-4 backdrop-blur-xl sm:p-6"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onPointerDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}
          >
            <motion.div
              layoutId={`tool-card-${selected.title}`}
              role="dialog" aria-modal="true" aria-labelledby="toolkit-dialog-title"
              className="relative m-auto w-full max-w-2xl overflow-hidden rounded-[2rem] border border-white/70 bg-white p-6 shadow-[0_30px_100px_rgba(0,0,0,0.28)] dark:border-zinc-700 dark:bg-zinc-900 sm:p-8"
              transition={{ layout: { type: "spring", stiffness: 280, damping: 30, mass: 0.85 }, opacity: { duration: 0.2 } }}
            >
              <button type="button" onClick={() => setSelected(null)} aria-label="Close skills" className="absolute right-5 top-5 grid h-10 w-10 place-items-center rounded-full bg-zinc-100 text-zinc-700 transition hover:bg-orange-100 hover:text-orange-800 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-orange-400/15"><X size={19} /></button>
              <div className="flex items-center gap-4 pr-12">
                <span className={`grid h-14 w-14 place-items-center rounded-2xl text-2xl ${tones[selected.tone]}`}><selected.icon size={25} /></span>
                <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-700 dark:text-orange-400">Skill breakdown</p><h3 id="toolkit-dialog-title" className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">{selected.title}</h3><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{selected.detail}</p></div>
              </div>
              <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                {selected.skills.map(([skill, level]) => (
                  <div key={skill}>
                    <div className="mb-2 flex items-center justify-between gap-3"><span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{skill}</span><span className="text-xs font-semibold tabular-nums text-orange-700 dark:text-orange-400">{level}%</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><motion.div initial={{ width: 0 }} animate={{ width: `${level}%` }} transition={{ duration: 0.65, ease: "easeOut", delay: 0.12 }} className="h-full rounded-full bg-orange-500" /></div>
                  </div>
                ))}
              </div>
              <p className="mt-7 border-t border-zinc-200 pt-5 text-xs leading-5 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">Percentages are self-assessed estimates of current practical confidence, not formal test scores.</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </LayoutGroup>
  );
}
