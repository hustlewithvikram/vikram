"use client";

import dynamic from "next/dynamic";

const WorldExperience = dynamic(() => import("./components/world/WorldExperience"), {
  ssr: false,
  loading: () => <main className="min-h-screen bg-[#171d25]" aria-hidden="true" />,
});

export default function Home() {
  return <WorldExperience />;
}
