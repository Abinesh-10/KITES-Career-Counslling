"use client";

import { useState } from "react";

const TICKS = 41;
const GAP = 4.9;

/**
 * The assessment ruler. Drag, click or use the arrow keys: the marker follows
 * and the ticks around it rise. It is play only and measures nothing.
 */
export function InteractiveScale() {
  const [at, setAt] = useState(25);
  return (
    <div className="relative w-60 max-w-full">
      <svg aria-hidden viewBox="0 0 200 40" className="block h-12 w-full overflow-visible text-brand">
        {Array.from({ length: TICKS }, (_, i) => {
          const near = Math.max(0, 1 - Math.abs(i - at) / 5);
          return (
            <g
              key={i} className="transition-transform duration-200 ease-out"
              style={{ transform: `scaleY(${1 + near * near * 0.45})`, transformOrigin: "0 34px" }}
            >
              <rect
                className="motion-tick" style={{ animationDelay: `${i * 22}ms` }}
                x={i * GAP} y={i % 10 === 0 ? 4 : i % 5 === 0 ? 12 : 20} width="1.6" height={i % 10 === 0 ? 30 : i % 5 === 0 ? 22 : 14}
                fill={near > 0.75 ? "#0b6e69" : "currentColor"}
              />
            </g>
          );
        })}
        <g className="transition-transform duration-300 ease-out" style={{ transform: `translateX(${at * GAP + 0.8}px)` }}>
          {/* below the ticks, so raised ones never cover it */}
          <path className="motion-marker" d="M0 36l6 9h-12Z" fill="#f26b5b" />
        </g>
      </svg>
      {/* the real control, invisible on top: it brings dragging, keys and screen-reader support */}
      <input
        type="range" min={0} max={TICKS - 1} value={at} onChange={(e) => setAt(Number(e.target.value))}
        aria-label="Slide the marker along the ruler" aria-valuetext={`Position ${at + 1} of ${TICKS}`}
        className="peer absolute -top-4 left-0 h-[4.5rem] w-full cursor-ew-resize opacity-0"
      />
      <span aria-hidden className="pointer-events-none absolute -inset-x-2 -bottom-1 -top-4 rounded-sm peer-focus-visible:outline-2 peer-focus-visible:outline-lagoon" />
    </div>
  );
}
