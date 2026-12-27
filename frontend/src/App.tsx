import { useState } from "react";
import BenchmarksLab from "./components/BenchmarksLab";
import Inspector from "./components/Inspector";
import Navbar, { type View } from "./components/Navbar";
import { useMlStatus } from "./hooks/useMlStatus";

export default function App() {
  const ml = useMlStatus();
  const [view, setView] = useState<View>("inspector");

  return (
    <div className="min-h-screen">
      <Navbar view={view} onView={setView} ml={ml} />
      <main className="mx-auto max-w-7xl p-4">
        <div className={view === "inspector" ? "" : "hidden"}>
          <Inspector ml={ml} />
        </div>
        {view === "benchmarks" && <BenchmarksLab />}
      </main>
    </div>
  );
}