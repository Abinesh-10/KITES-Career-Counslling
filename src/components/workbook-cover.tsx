/** A bound workbook drawn in code, so every upload gets a cover without an image. */

const PAPER = "#fbf8ef", TEAL = "#0e4a4d", DEEP = "#072f31", TURQUOISE = "#2cc4ba", CORAL = "#f26b5b", GOLD = "#f4b731";

function Kite({ x, y, size, tilt, left, right, tail, spar }: {
  x: number; y: number; size: number; tilt: number; left: string; right: string; tail: string; spar: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size}) translate(-20 -20)`}>
      <path d="M20 1 2 19.5 20 38Z" fill={left} />
      <path d="M20 1 38 19.5 20 38Z" fill={right} />
      <path d="M20 36 12.5 47h15Z" fill={tail} />
      <path d="M20 1.5V37M5 19C11 9 29 9 35 19" fill="none" stroke={spar} strokeWidth="1.4" />
    </g>
  );
}

const bow = (x: number, y: number, fill: string) => <path d={`M${x - 6} ${y - 4}L${x + 6} ${y + 4}V${y - 4}L${x - 6} ${y + 4}Z`} fill={fill} />;

/** one kite on a long looping string */
const Solo = () => (
  <>
    <circle cx="150" cy="82" r="62" fill={TURQUOISE} opacity=".16" />
    <path d="M142 112C130 160 70 128 82 168S40 200 -4 192" fill="none" stroke={PAPER} strokeWidth="1.4" opacity=".75" />
    {bow(115, 142, GOLD)}{bow(80, 163, CORAL)}{bow(45, 187, TURQUOISE)}
    <Kite x={146} y={82} size={2.35} tilt={18} left={TURQUOISE} right={CORAL} tail={GOLD} spar={DEEP} />
  </>
);

/** three kites pulling in different directions from one hand */
const Trio = () => (
  <>
    <circle cx="60" cy="66" r="44" fill={PAPER} opacity=".2" />
    <path d="M104 210C96 160 62 130 52 98M104 210C112 150 112 112 118 82M104 210C124 168 156 148 168 120" fill="none" stroke={DEEP} strokeWidth="1.3" opacity=".7" />
    <Kite x={50} y={78} size={1.35} tilt={-22} left={TEAL} right={PAPER} tail={GOLD} spar={CORAL} />
    <Kite x={118} y={58} size={1.6} tilt={4} left={DEEP} right={GOLD} tail={PAPER} spar={PAPER} />
    <Kite x={170} y={102} size={1.15} tilt={24} left={TEAL} right={PAPER} tail={GOLD} spar={CORAL} />
  </>
);

/** a kite flying over layered hills, with somewhere to head for */
const Horizon = () => (
  <>
    <circle cx="52" cy="62" r="30" fill={PAPER} opacity=".75" />
    <path d="M0 158C38 118 78 128 108 150S170 126 200 138V210H0Z" fill={CORAL} opacity=".85" />
    <path d="M0 176C46 150 86 192 128 172S180 158 200 168V210H0Z" fill={TEAL} />
    <path d="M134 82C122 118 96 132 90 168" fill="none" stroke={DEEP} strokeWidth="1.3" />
    {bow(115, 118, TEAL)}{bow(98, 141, CORAL)}
    <Kite x={140} y={60} size={1.85} tilt={20} left={TEAL} right={PAPER} tail={CORAL} spar={CORAL} />
  </>
);

const DESIGNS = [
  { cover: "bg-brand", spine: "bg-brand-dark", title: "text-white", label: "text-turquoise", Art: Solo },
  { cover: "bg-coral", spine: "bg-brand", title: "text-brand-dark", label: "text-brand-dark", Art: Trio },
  { cover: "bg-gold", spine: "bg-brand-dark", title: "text-brand-dark", label: "text-brand-dark", Art: Horizon },
];

/** Place inside an element with the "group" class: the cover swings open on hover and focus. */
export function WorkbookCover({ title, number }: { title: string; number: number }) {
  const { cover, spine, title: titleColour, label, Art } = DESIGNS[(number - 1) % DESIGNS.length];
  return (
    <span className="relative block aspect-[3/4] max-h-[27rem] w-full [perspective:1400px]">
      {/* the pages under the cover, which show when it swings open */}
      <span aria-hidden className="absolute inset-y-1.5 left-2 right-0 rounded-r-md border border-line-strong bg-surface shadow-[0_18px_28px_-18px_rgb(7_47_49/0.55)]">
        <span className="absolute inset-y-2 right-1 w-2 bg-[repeating-linear-gradient(to_right,#d0c9b5_0_1px,transparent_1px_3px)]" />
      </span>
      <span className={`absolute inset-y-0 left-0 right-2.5 flex origin-left overflow-hidden rounded-l-sm rounded-r-lg shadow-[6px_8px_18px_-10px_rgb(7_47_49/0.6)] transition-transform duration-500 ease-out motion-safe:group-hover:[transform:rotateY(-16deg)] motion-safe:group-focus-visible:[transform:rotateY(-16deg)] ${cover}`}>
        {/* stitched spine */}
        <span aria-hidden className={`relative w-7 shrink-0 ${spine}`}>
          <span className="absolute inset-y-4 left-1/2 border-l-2 border-dashed border-gold/80" />
        </span>
        <span aria-hidden className="w-px bg-white/30" />
        <span className="relative flex min-w-0 flex-1 flex-col">
          <svg aria-hidden viewBox="0 0 200 210" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 h-[64%] w-full overflow-visible">
            <Art />
          </svg>
          <span className="relative p-5 sm:p-6">
            <span className={`text-sm font-bold ${label}`}>KITES workbook {number}</span>
            <span className={`mt-3 line-clamp-4 break-words font-display text-2xl font-extrabold leading-tight ${titleColour}`}>{title}</span>
            <span aria-hidden className={`mt-4 block h-1 w-12 rounded-full bg-current opacity-60 ${titleColour}`} />
          </span>
        </span>
      </span>
    </span>
  );
}
