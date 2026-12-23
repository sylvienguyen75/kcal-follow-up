import { Suspense } from "react";
import { TrackerApp } from "./tracker-app";

export default function Home() {
  return (
    <Suspense fallback={<p className="boot">Loading tracking…</p>}>
      <TrackerApp />
    </Suspense>
  );
}
