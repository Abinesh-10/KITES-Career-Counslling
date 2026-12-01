import { Patang } from "@/components/patang";

type Stage = { title: string; focus: string; detail: string };

// kite heights along the rising string, matching the SVG path below
const LIFT = ["lg:mt-[9.5rem]", "lg:mt-[5.75rem]", "lg:mt-[1.5rem]"];

/** Three student stages threaded on one rising kite string. */
export function FlightPath({ stages }: { stages: Stage[] }) {
  return (
    <div className="relative mt-10">
      <svg aria-hidden viewBox="0 0 1000 220" preserveAspectRatio="none" className="absolute inset-x-0 top-0 hidden h-[13.75rem] w-full text-brand/50 lg:block">
        <path d="M-20 214C20 212 25 188 45 180C150 140 260 150 385 120C500 90 590 80 718 52C820 30 920 30 1020 4" fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* on phones the string runs down the side */}
      <span aria-hidden className="absolute bottom-6 left-[1.05rem] top-6 w-px bg-brand/35 lg:hidden" />
      <ol className="relative grid gap-10 lg:grid-cols-3 lg:gap-10">
        {stages.map((stage, index) => (
          <li key={stage.title} className={`flex items-start gap-5 lg:block ${LIFT[index] ?? ""}`}>
            <Patang className="relative h-11 w-9 shrink-0 rotate-[14deg] lg:h-14 lg:w-12" />
            <div className="lg:mt-5">
              <h3 className="text-3xl font-extrabold">{stage.title}</h3>
              <p className="mt-2 font-bold text-ink">{stage.focus}</p>
              <p className="mt-2 max-w-xs leading-7 text-muted">{stage.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
