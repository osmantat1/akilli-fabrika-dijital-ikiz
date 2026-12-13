import AkilliFabrika from "@/components/fabrika/AkilliFabrika";

/** Tek sayfa: tam ekran fabrika sahnesi (Three.js), üstünde DOM etiket/KPI/panel katmanı. */
export default function Page() {
  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <AkilliFabrika />
    </main>
  );
}
