"use client";

import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

type Stage = { title: string; focus: string; detail: string };
type Point = { x: number; y: number };

const FLIGHT = "M40 372C150 372 150 262 262 268C345 273 335 345 420 330C505 314 440 205 535 184C640 160 650 262 725 232C800 204 765 96 905 82";
/** how far along the flight each stage sits */
const STOPS = [0.2, 0.56, 0.965];
const FLY_MS = 1700;
const REST_MS = 2300;
const SAMPLES = 360;
const POOL = 56;

const GOLD = "#f4b731", TURQUOISE = "#2cc4ba", CORAL = "#f26b5b", PAPER = "#fbf8ef";
const SPARKS = [GOLD, TURQUOISE, CORAL, PAPER];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const hex = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const [from, to] = [hex(a), hex(b)];
  return `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * t)).join(",")})`;
};

type Particle = { on: boolean; x: number; y: number; vx: number; vy: number; age: number; life: number; spin: number; size: number };

/** Option kites that float beside the Explore stop: where each hangs, and its colours. */
const OPTIONS = [
  { dx: 55, dy: -100, turn: 14, left: GOLD, right: TURQUOISE },
  { dx: 140, dy: -126, turn: -10, left: CORAL, right: PAPER },
  { dx: -42, dy: -96, turn: -18, left: TURQUOISE, right: GOLD },
];

const STARS = [[70, 40], [150, 95], [230, 30], [310, 70], [120, 170], [40, 120], [380, 28], [470, 62], [250, 140], [560, 30], [190, 215], [610, 85]];
const HOME_LIGHTS = [[60, 392], [95, 389], [310, 384], [350, 383], [520, 372], [575, 370], [760, 378], [830, 372], [880, 370]];

const Cloud = ({ x, y, scale, className }: { x: number; y: number; scale: number; className: string }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path className={className} d="M0 30a22 22 0 0 1 27-21 31 31 0 0 1 57-3 24 24 0 0 1 34 24Z" fill="#fff" opacity=".1" />
  </g>
);

/**
 * Discover, Explore, Choose told as one kite flight. The kite is a small
 * physical thing: it springs from stage to stage, leans into its speed, can be
 * dragged along the way, and reacts to gusts. The sky warms as it goes.
 */
export function FlightStory({ stages }: { stages: Stage[] }) {
  const sky = useId().replace(/\W/g, "");
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const flown = useRef<SVGPathElement>(null);
  const kite = useRef<SVGGElement>(null);
  const tail = useRef<SVGPathElement>(null);
  const bows = useRef<(SVGPathElement | null)[]>([]);
  const skyTop = useRef<SVGStopElement>(null);
  const skyBottom = useRef<SVGStopElement>(null);
  const sun = useRef<SVGGElement>(null);
  const starsLayer = useRef<SVGGElement>(null);
  const farLayer = useRef<SVGGElement>(null);
  const midLayer = useRef<SVGGElement>(null);
  const nearLayer = useRef<SVGGElement>(null);
  const sparks = useRef<(SVGPathElement | null)[]>([]);

  // everything that changes every frame lives here, not in React state
  const motion = useRef({
    pos: 0, vel: 0, target: 0, dragging: false, dragTarget: 0, gust: 0, gustTarget: 0, gustUntil: 0, gustDir: 1,
    pointer: null as Point | null, look: { x: 0, y: 0 }, camera: 0, lastSpark: 0, burstFor: -2,
    particles: Array.from({ length: POOL }, (): Particle => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, spin: 0, size: 1 })),
    samples: [] as { x: number; y: number }[],
  });

  const [active, setActive] = useState(-1);
  const [hover, setHover] = useState(-1);
  const [auto, setAuto] = useState(true);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [still, setStill] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [touched, setTouched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [points, setPoints] = useState<Point[]>([]);
  const addGust = useRef<(at: Point) => void>(() => {});
  const register = useCallback((add: (at: Point) => void) => { addGust.current = add; }, []);
  const [arrivals, setArrivals] = useState(0);

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const small = window.matchMedia("(max-width: 640px)");
    const update = () => { setStill(calm.matches); setNarrow(small.matches); };
    update();
    calm.addEventListener("change", update);
    small.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.35 });
    if (root.current) observer.observe(root.current);

    // measured once from the path itself: the stage knots and a table for dragging
    const line = path.current;
    if (line) {
      const length = line.getTotalLength();
      setPoints(STOPS.map((stop) => line.getPointAtLength(stop * length)));
      motion.current.samples = Array.from({ length: SAMPLES + 1 }, (_, i) => line.getPointAtLength((i / SAMPLES) * length));
    }
    return () => {
      calm.removeEventListener("change", update);
      small.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  // take off once visible, then move from stage to stage until the last one
  useEffect(() => {
    if (!visible || paused || !auto || active >= stages.length - 1) return;
    const timer = window.setTimeout(() => setActive((a) => a + 1), active < 0 ? 250 : FLY_MS + REST_MS);
    return () => window.clearTimeout(timer);
  }, [visible, paused, auto, active, stages.length]);

  useEffect(() => {
    if (!motion.current.dragging) motion.current.target = active < 0 ? 0 : STOPS[active];
    motion.current.burstFor = -2;
  }, [active]);

  useEffect(() => {
    const line = path.current;
    if (!line) return;
    const length = line.getTotalLength();
    const size = narrow ? 1.9 : 1.15;
    const m = motion.current;
    let last = performance.now();

    const spawn = (x: number, y: number, speed: number, count: number, life: number, up = 0) => {
      for (let n = 0; n < count; n++) {
        const p = m.particles.find((candidate) => !candidate.on);
        if (!p) return;
        const angle = Math.random() * Math.PI * 2, push = speed * (0.35 + Math.random() * 0.65);
        Object.assign(p, {
          on: true, x, y, vx: Math.cos(angle) * push, vy: Math.sin(angle) * push - up, age: 0, life: life * (0.7 + Math.random() * 0.5),
          spin: (Math.random() - 0.5) * 9, size: 0.6 + Math.random() * 0.9,
        });
        const element = sparks.current[m.particles.indexOf(p)];
        element?.setAttribute("fill", SPARKS[Math.floor(Math.random() * SPARKS.length)]);
      }
    };

    const draw = (time: number) => {
      const dt = clamp((time - last) / 1000, 0.001, 0.05);
      last = time;
      const calm = still;

      // the kite is on a spring: it overshoots a little and settles, like a real one
      const previous = m.pos;
      if (calm) { m.pos = STOPS[STOPS.length - 1]; m.vel = 0; }
      else if (m.dragging) {
        m.pos += (m.dragTarget - m.pos) * (1 - Math.exp(-dt * 26));
        m.vel = (m.pos - previous) / dt;
      } else {
        m.vel += (34 * (m.target - m.pos) - 9.5 * m.vel) * dt;
        m.pos += m.vel * dt;
      }
      m.pos = clamp(m.pos, 0, 1);
      // the breeze swells over a third of a second and fades over a second, so nothing ever snaps
      if (time > m.gustUntil) m.gustTarget = 0;
      m.gust += (m.gustTarget - m.gust) * (1 - Math.exp(-dt * (m.gustTarget ? 6 : 1.8)));

      const at = m.pos;
      const point = line.getPointAtLength(at * length);
      const sway = calm ? 0 : Math.sin(time / 520);
      const lift = calm ? 0 : Math.sin(time / 760) * 6 - m.gust * 7;

      // it glances toward the pointer when that is close
      const near = m.pointer && Math.hypot(m.pointer.x - point.x, m.pointer.y - point.y) < 170 && !calm;
      const wantX = near ? clamp((m.pointer!.x - point.x) * 0.07, -14, 14) : 0;
      const wantY = near ? clamp((m.pointer!.y - point.y) * 0.07, -14, 14) : 0;
      m.look.x += (wantX - m.look.x) * (1 - Math.exp(-dt * 5));
      m.look.y += (wantY - m.look.y) * (1 - Math.exp(-dt * 5));

      const lean = 14 + sway * 6 + clamp(m.vel * 34, -26, 26) + m.gust * 8 + m.look.x * 0.9;
      const grab = m.dragging ? 1.1 : 1;
      kite.current?.setAttribute(
        "transform",
        `translate(${point.x + m.look.x + m.gust * 6} ${point.y + lift + m.look.y}) rotate(${lean}) scale(${size * grab})`,
      );

      // the tail streams out behind and ripples faster when the kite moves faster
      const speed = clamp(Math.abs(m.vel) * 6, 0, 1.6) + m.gust * 0.7;
      const wave = (i: number) => (calm ? [8, -6, 7][i] : Math.sin(time / (190 - speed * 40) - i * 1.3) * (6 + i * 3 + speed * 7));
      const [a, b, c] = [wave(0), wave(1), wave(2)];
      tail.current?.setAttribute("d", `M0 34 Q${a} 52 ${-4 + a / 2} 66 T${-10 + b} 98 T${-20 + c} 130`);
      [[-4 + a / 2, 66], [-10 + b, 98], [-20 + c, 130]].forEach(([x, y], i) => {
        bows.current[i]?.setAttribute("transform", `translate(${x} ${y}) rotate(${wave(i) * 2})`);
      });
      if (flown.current) flown.current.style.strokeDasharray = `${at * length} ${length}`;

      // the sky warms and the sun comes up as the kite nears its goal
      skyTop.current?.setAttribute("stop-color", mix("#072b2d", "#0e4a4d", clamp(at * 1.4, 0, 1)));
      skyBottom.current?.setAttribute("stop-color", mix("#0e4a4d", "#1d6b64", at));
      const dawn = clamp((at - 0.3) / 0.7, 0, 1);
      sun.current?.setAttribute("opacity", String(dawn));
      starsLayer.current?.setAttribute("opacity", String(clamp(1 - at * 1.7, 0, 1)));

      // layers drift against the pointer and the flight, deeper ones less
      const wind = m.gust * m.gustDir;
      const pointerX = m.pointer ? m.pointer.x / 1000 - 0.5 : 0;
      const pointerY = m.pointer ? m.pointer.y / 420 - 0.5 : 0;
      m.camera += ((pointerX) - m.camera) * (1 - Math.exp(-dt * 3));
      const shift = (depth: number) => `translate(${(-(at - 0.5) * 34 * depth - m.camera * 22 * depth + wind * 9 * depth).toFixed(2)} ${(-pointerY * 8 * depth).toFixed(2)})`;
      if (!calm) {
        farLayer.current?.setAttribute("transform", shift(0.4));
        midLayer.current?.setAttribute("transform", shift(0.8));
        nearLayer.current?.setAttribute("transform", shift(1.3));
      }

      // a trail of sparks while it flies, and a burst when it arrives
      if (!calm) {
        if (time - m.lastSpark > 45 && Math.abs(m.vel) > 0.06) {
          m.lastSpark = time;
          spawn(point.x, point.y + 22, 24, 1, 700);
        }
        const settled = Math.abs(m.target - at) < 0.012 && Math.abs(m.vel) < 0.12;
        if (settled && !m.dragging && active >= 0 && m.burstFor !== active) {
          m.burstFor = active;
          spawn(point.x, point.y, active === stages.length - 1 ? 150 : 90, active === stages.length - 1 ? 34 : 16, 1100, 30);
          setArrivals((n) => n + 1);
        }
        m.particles.forEach((p, i) => {
          const element = sparks.current[i];
          if (!element) return;
          if (!p.on) { element.setAttribute("opacity", "0"); return; }
          p.age += dt * 1000;
          if (p.age >= p.life) { p.on = false; element.setAttribute("opacity", "0"); return; }
          p.vy += 110 * dt;
          p.vx *= 1 - dt * 1.5; p.vy *= 1 - dt * 0.8;
          p.x += p.vx * dt; p.y += p.vy * dt;
          const left = 1 - p.age / p.life;
          element.setAttribute("opacity", String(left));
          element.setAttribute("transform", `translate(${p.x} ${p.y}) rotate(${p.age * p.spin * 0.3}) scale(${p.size * (0.5 + left * 0.7)})`);
        });
      }
    };

    if (still) {
      draw(performance.now());
      return;
    }
    if (paused || !visible) return;
    last = performance.now();
    let frame = requestAnimationFrame(function tick(time) {
      draw(time);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [still, paused, visible, narrow, active, stages.length]);

  const shown = still ? stages.length - 1 : active;

  // ── interaction ──
  const toSvg = (event: React.PointerEvent): Point | null => {
    const element = svg.current;
    const matrix = element?.getScreenCTM();
    if (!element || !matrix) return null;
    const point = element.createSVGPoint();
    point.x = event.clientX; point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, y: local.y };
  };

  const nearestProgress = (at: Point, around: number) => {
    const { samples } = motion.current;
    let best = around, bestDistance = Infinity;
    samples.forEach((sample, i) => {
      const progress = i / SAMPLES;
      if (Math.abs(progress - around) > 0.4) return;
      const distance = (sample.x - at.x) ** 2 + (sample.y - at.y) ** 2;
      if (distance < bestDistance) { bestDistance = distance; best = progress; }
    });
    return best;
  };

  const interact = () => { setTouched(true); setAuto(false); setPaused(false); };

  function grabKite(event: React.PointerEvent) {
    if (still) return;
    event.stopPropagation();
    interact();
    svg.current?.setPointerCapture(event.pointerId);
    const m = motion.current;
    m.dragging = true; m.dragTarget = m.pos;
    setDragging(true);
  }

  function moveOver(event: React.PointerEvent) {
    const at = toSvg(event);
    const m = motion.current;
    m.pointer = at;
    if (m.dragging && at) m.dragTarget = nearestProgress(at, m.pos);
  }

  function letGo(event: React.PointerEvent) {
    const m = motion.current;
    if (!m.dragging) return;
    svg.current?.releasePointerCapture(event.pointerId);
    m.dragging = false;
    setDragging(false);
    // it settles on the nearest stage, which also updates the cards below
    const nearest = STOPS.reduce((best, stop, i) => (Math.abs(stop - m.pos) < Math.abs(STOPS[best] - m.pos) ? i : best), 0);
    m.target = STOPS[nearest];
    setActive(nearest);
  }

  function blow(event: React.PointerEvent) {
    if (still) return;
    const at = toSvg(event);
    if (!at) return;
    interact();
    const m = motion.current;
    m.gustTarget = 1;
    m.gustUntil = performance.now() + 450;
    m.gustDir = 1; // the wind always blows the same way across the sky
    addGust.current(at);
  }

  // a finger that starts a page scroll must not count as a gust, so touch needs a short, still tap
  const tapStart = useRef<{ x: number; y: number; at: number } | null>(null);
  function pressSky(event: React.PointerEvent) {
    if (event.pointerType === "mouse") return blow(event);
    tapStart.current = { x: event.clientX, y: event.clientY, at: performance.now() };
  }
  function liftFromSky(event: React.PointerEvent) {
    letGo(event);
    const start = tapStart.current;
    tapStart.current = null;
    if (start && performance.now() - start.at < 300 && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 10) blow(event);
  }

  const lights = still ? 1 : undefined;

  return (
    <div ref={root} data-paused={paused ? "" : undefined} className="overflow-hidden rounded-lg bg-brand text-white">
      <div className="relative">
        <svg
          ref={svg} viewBox="0 0 1000 420" role="img"
          aria-label={`A kite flying through three stages: ${stages.map((s) => s.title).join(", ")}`}
          className={`block w-full select-none ${dragging ? "cursor-grabbing" : ""}`}
          onPointerMove={moveOver} onPointerUp={liftFromSky} onPointerCancel={(e) => { tapStart.current = null; letGo(e); }}
          onPointerLeave={() => { if (!motion.current.dragging) motion.current.pointer = null; }}
          onPointerDown={pressSky}
        >
          <defs>
            <linearGradient id={`${sky}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop ref={skyTop} offset="0" stopColor="#072b2d" />
              <stop ref={skyBottom} offset="1" stopColor="#0e4a4d" />
            </linearGradient>
            <radialGradient id={`${sky}-glow`}>
              <stop offset="0" stopColor={GOLD} stopOpacity=".65" />
              <stop offset=".45" stopColor={CORAL} stopOpacity=".28" />
              <stop offset="1" stopColor={CORAL} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="1000" height="420" fill={`url(#${sky}-sky)`} />

          {/* stars that fade as the day comes up */}
          <g ref={starsLayer} aria-hidden>
            {STARS.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={i % 3 ? 1.4 : 2} fill={PAPER} className="star" style={{ animationDelay: `${(i * 0.37) % 2.8}s` }} />
            ))}
          </g>

          {/* the sun, waiting just past the last stage */}
          <g ref={sun} aria-hidden opacity={still ? 1 : 0}>
            <circle cx="900" cy="96" r="150" fill={`url(#${sky}-glow)`} />
            <circle cx="900" cy="96" r="30" fill={GOLD} opacity=".9" />
          </g>

          <g ref={farLayer} aria-hidden>
            <Cloud x={90} y={60} scale={1.1} className="cloud-slow" />
            <Cloud x={430} y={45} scale={0.7} className="cloud-fast" />
            <g className="bird" style={{ animationDelay: "-6s" }}><path d="M0 0q7-8 14 0q7-8 14 0" fill="none" stroke={PAPER} strokeOpacity=".5" strokeWidth="1.6" transform="translate(0 110)" /></g>
            <g className="bird" style={{ animationDelay: "-21s" }}><path d="M0 0q5-6 10 0q5-6 10 0" fill="none" stroke={PAPER} strokeOpacity=".4" strokeWidth="1.4" transform="translate(0 150)" /></g>
            <path d="M-40 396C100 362 220 384 340 374S560 342 700 368 900 352 1040 376V440H-40Z" fill="#0b3d40" />
          </g>

          <g ref={midLayer} aria-hidden>
            <Cloud x={600} y={310} scale={0.85} className="cloud-fast" />
            <path d="M-40 412C120 390 260 406 400 398S650 382 800 400 940 394 1040 406V440H-40Z" fill="#083033" />
            {/* a few lit windows, for the families this is for */}
            {HOME_LIGHTS.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y + 12} r="1.8" fill={GOLD} className="home-light" style={{ animationDelay: `${(i * 0.9) % 4}s` }} opacity={lights ?? 0.8} />
            ))}
          </g>

          <g ref={nearLayer}>
            <path ref={path} d={FLIGHT} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" strokeDasharray="3 9" strokeLinecap="round" />
            <path ref={flown} d={FLIGHT} fill="none" stroke={GOLD} strokeWidth="3.5" strokeLinecap="round" style={{ strokeDasharray: "0 2000" }} />

            {/* Explore: the options that were out there, which dim once one is chosen */}
            {points[1] && (
              <g aria-hidden style={{ opacity: shown >= 1 ? (shown === 2 ? 0.4 : 1) : 0, transition: "opacity 0.9s ease" }}>
                {OPTIONS.map((option, i) => {
                  const x = points[1].x + option.dx, y = points[1].y + option.dy;
                  return (
                    <g key={i}>
                      <path d={`M${points[1].x} ${points[1].y} Q${(points[1].x + x) / 2 + 12} ${(points[1].y + y) / 2 + 8} ${x} ${y + 8}`} fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="1.4" strokeDasharray="2 6" strokeLinecap="round" />
                      <g transform={`translate(${x} ${y}) rotate(${option.turn}) scale(${narrow ? 0.85 : 0.46})`}>
                        <g className="option-kite" style={{ animationDelay: `${i * -1.1}s` }}>
                          <g transform="translate(-30 -34)">
                            <path d="M30 0 2 30 30 58Z" fill={option.left} />
                            <path d="M30 0 58 30 30 58Z" fill={option.right} />
                            <path d="M30 55 19 72h22Z" fill={GOLD} />
                            <path d="M30 1V57M6 30C16 13 44 13 54 30" fill="none" stroke={PAPER} strokeWidth="2.2" strokeOpacity=".8" />
                          </g>
                        </g>
                      </g>
                    </g>
                  );
                })}
              </g>
            )}

            <StageMarkers points={points} stages={stages} active={shown} hover={hover} narrow={narrow} />

            {/* wind lines where the sky was pressed */}
            <GustLayer register={register} />

            {/* a ring of light where it lands on the last stage */}
            {points[2] && arrivals > 0 && shown === stages.length - 1 && (
              <circle key={arrivals} className="ring-burst" cx={points[2].x} cy={points[2].y} r="18" fill="none" stroke={GOLD} strokeWidth="3" />
            )}
          </g>

          <g aria-hidden>
            {Array.from({ length: POOL }, (_, i) => (
              <path key={i} ref={(element) => { sparks.current[i] = element; }} d="M0-5 3.6 0 0 5-3.6 0Z" fill={GOLD} opacity="0" />
            ))}
          </g>

          <g ref={kite} transform="translate(40 372)">
            {/* a soft call to try it, until it has been touched */}
            {!still && !touched && <circle className="kite-call" r="46" fill="none" stroke={GOLD} strokeWidth="2.5" />}
            <path ref={tail} d="M0 34 Q8 52 0 66 T-10 98 T-20 130" fill="none" stroke={PAPER} strokeWidth="1.6" />
            {[0, 1, 2].map((i) => (
              <path key={i} ref={(el) => { bows.current[i] = el; }} d="M0 0-8-5V5ZM0 0 8-5V5Z" fill={[GOLD, TURQUOISE, CORAL][i]} />
            ))}
            {/* the patang, centred on the point where the string meets it */}
            <g transform="translate(-30 -34)">
              <path d="M30 0 2 30 30 58Z" fill={TURQUOISE} />
              <path d="M30 0 58 30 30 58Z" fill={CORAL} />
              <path d="M30 55 19 72h22Z" fill={GOLD} />
              <path d="M30 1V57M6 30C16 13 44 13 54 30" fill="none" stroke={PAPER} strokeWidth="2.2" />
            </g>
            {/* the part you can take hold of */}
            {!still && <circle r="52" fill="transparent" style={{ cursor: dragging ? "grabbing" : "grab", touchAction: "none" }} onPointerDown={grabKite} />}
          </g>
        </svg>
        {!still && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="absolute bottom-2 right-2 grid size-10 place-items-center rounded-full border border-white/40 bg-brand hover:bg-brand-dark"
            aria-label={paused ? "Play animation" : "Pause animation"}
          >
            {paused ? <Play aria-hidden size={16} /> : <Pause aria-hidden size={16} />}
          </button>
        )}
      </div>

      <ol className="grid border-t border-white/20 md:grid-cols-3">
        {stages.map((stage, index) => (
          <li key={stage.title} className="border-b border-white/20 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
            <button
              type="button"
              onClick={() => {
                interact();
                setActive(index);
              }}
              onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(-1)}
              onFocus={() => setHover(index)} onBlur={() => setHover(-1)}
              aria-current={shown === index ? "step" : undefined}
              className="group relative block h-full w-full bg-brand px-6 py-7 text-left text-white transition-colors hover:bg-[#0b3e41] aria-[current=step]:bg-brand-dark sm:px-8
                before:absolute before:inset-x-0 before:top-0 before:h-1 before:origin-left before:scale-x-0 before:bg-gold before:transition-transform before:duration-500 aria-[current=step]:before:scale-x-100
                md:after:absolute md:after:-top-[9px] md:after:left-1/2 md:after:-translate-x-1/2 md:after:border-x-[9px] md:after:border-b-[9px] md:after:border-x-transparent md:after:border-b-gold md:after:opacity-0 md:after:transition-opacity md:aria-[current=step]:after:opacity-100"
            >
              <span className="flex items-center gap-3">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-white/50 text-sm font-extrabold transition-colors group-aria-[current=step]:border-gold group-aria-[current=step]:bg-gold group-aria-[current=step]:text-brand-dark">
                  {index + 1}
                </span>
                <span className="font-display text-3xl font-extrabold">{stage.title}</span>
              </span>
              <span className="block opacity-75 transition-opacity group-hover:opacity-100 group-aria-[current=step]:opacity-100">
                <span className="mt-3 block font-bold">{stage.focus}</span>
                <span className="mt-2 block leading-7 opacity-90">{stage.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Wind lines where the sky was pressed. Kept apart so a click doesn't redraw the whole scene. */
function GustLayer({ register }: { register: (add: (at: Point) => void) => void }) {
  const [gusts, setGusts] = useState<{ id: number; x: number; y: number }[]>([]);
  useEffect(() => {
    register((at) => {
      const id = Date.now() + Math.random();
      setGusts((list) => [...list.slice(-2), { id, ...at }]);
      window.setTimeout(() => setGusts((list) => list.filter((g) => g.id !== id)), 1300);
    });
  }, [register]);
  return gusts.map((gust) => (
    <g key={gust.id} aria-hidden transform={`translate(${gust.x - 40} ${gust.y})`}>
      {[0, 1, 2].map((i) => (
        <path key={i} className="gust-line" style={{ animationDelay: `${i * 0.1}s` }} d={`M0 ${i * 12 - 12}c14-8 28 8 44 0s26-8 38 0`} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
      ))}
    </g>
  ));
}

/** Knots on the string, placed by measuring the path itself. They glow when pointed at. */
function StageMarkers({
  points, stages, active, hover, narrow,
}: { points: Point[]; stages: Stage[]; active: number; hover: number; narrow: boolean }) {
  return points.map((point, index) => (
    <g key={stages[index].title}>
      {(hover === index || active === index) && (
        <circle className="marker-pulse" cx={point.x} cy={point.y} r="10" fill="none" stroke={GOLD} strokeWidth="2" />
      )}
      <circle cx={point.x} cy={point.y} r={active >= index ? 9 : 7} fill={active >= index ? GOLD : "#0e4a4d"} stroke={PAPER} strokeWidth="2.5" />
      {/* up and to the left, clear of the kite (centred on the knot) and its tail below */}
      <text
        x={point.x - (narrow ? 78 : 66)} y={point.y - (narrow ? 22 : 18)} textAnchor="end" fill="#fff" opacity={active >= index || hover === index ? 1 : 0.55}
        className="font-display font-extrabold" fontSize={narrow ? 30 : 22}
      >
        {stages[index].title}
      </text>
      <g transform={`translate(${point.x - (narrow ? 50 : 44)} ${point.y - (narrow ? 32 : 24)})`}>
        <circle r={narrow ? 15 : 11} fill={active === index ? GOLD : "none"} stroke={active === index ? GOLD : PAPER} strokeOpacity={active === index ? 1 : 0.6} strokeWidth="2" />
        <text textAnchor="middle" dominantBaseline="central" fontSize={narrow ? 18 : 13} fontWeight="800" fill={active === index ? "#072f31" : "#fff"} opacity={active === index ? 1 : 0.7}>{index + 1}</text>
      </g>
    </g>
  ));
}
