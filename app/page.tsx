"use client";

import dynamic from "next/dynamic";
import PortfolioHome from "./components/PortfolioHome";

const WorldExperience = dynamic(() => import("./components/world/WorldExperience"), {
  ssr: false,
  loading: () => (
    <main className="grid min-h-screen place-items-center bg-[#171d25] text-white">
      <div className="text-center">
        <p className="text-xs font-semibold tracking-[0.24em] text-orange-300">VIKRAM&apos;S WORLD</p>
        <p className="mt-3 text-sm text-white/65">Preparing the city...</p>
      </div>
    </main>
  ),
});

export default function Home() {
  const siteVariant = process.env.NEXT_PUBLIC_SITE_VARIANT ?? "openworld";

  return siteVariant === "portfolio" ? <PortfolioHome /> : <WorldExperience />;
}
