"use client";

import Hero from "./sections/Hero";
import About from "./sections/About";
import Projects from "./sections/Projects";
import Skills from "./sections/Skills";
import Timeline from "./sections/Timeline";
import Footer from "@/app/components/sections/Footer";
import FloatNavBar from "./ui/FloatNavBar";

export default function PortfolioHome() {
  return (
    <main className="min-h-screen overflow-x-clip bg-white text-zinc-950 transition-colors duration-500 dark:bg-[#0b0b0d] dark:text-white">
      <FloatNavBar />
      <Hero />
      <About />
      <Timeline />
      <Projects />
      <Skills />
      <Footer />
    </main>
  );
}
