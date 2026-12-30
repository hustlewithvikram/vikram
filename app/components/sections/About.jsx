"use client";


export default function About() {
  return (
    <section id="about" className="section-space border-y border-zinc-200/80 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/35">
      <div className="section-container">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div>
            <p className="eyebrow"><span className="eyebrow-dot" /> A little about me</p>
            <h2 className="section-heading mt-5">A developer with a <span className="accent-text">builder’s mindset.</span></h2>
          </div>
          <div>
            <p className="max-w-3xl text-lg leading-8 text-zinc-700 dark:text-zinc-300 sm:text-xl sm:leading-9">
              I’m a Computer Science graduate from Maharashtra, India, working in Quality Engineering & Assurance while continuing to build software outside the 9 to 5 day job. I enjoy the space where thoughtful design meets reliable engineering.
            </p>
            <p className="mt-5 max-w-3xl leading-8 text-zinc-600 dark:text-zinc-400">
              My work spans React, React Native, JavaScript, Python and Android development. I like understanding how products work end to end — from the first interface sketch to the systems that make the experience dependable.
            </p>
          </div>
        </div>

      </div>
    </section>
  );
}
