import type { PieceType } from "@/lib/catalog";

const PATHS: Record<string, string> = {
  plus: "M12 5v14M5 12h14",
  search: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.2-4.2",
  home: "M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z",
  pages:
    "M8 4.5h7l4 4V17a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 17V6A1.5 1.5 0 0 1 8 4.5zM14.5 4.5V9H19M9.5 12.5h6M9.5 15.5h4",
  save: "M7 4.5h10a1 1 0 0 1 1 1V20l-6-4-6 4V5.5a1 1 0 0 1 1-1z",
  globe:
    "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c2.4 2.3 3.6 5 3.6 8s-1.2 5.700-3.600 8c-2.400-2.300-3.600-5-3.600-8s1.200-5.700 3.600-8z",
  folder:
    "M3.500 7A1.500 1.500 0 0 1 5 5.500h4l2 2.500h8a1.500 1.500 0 0 1 1.500 1.500v8A1.500 1.500 0 0 1 19 19H5a1.500 1.500 0 0 1-1.500-1.500z",
  hash: "M9.500 4 8 20M16 4l-1.500 16M4.500 9h16M3.500 15h16",
  x: "m6 6 12 12M18 6 6 18",
  check: "m5 12.500 4.500 4.500L19 7.500",
  back: "M19 12H5M11 6l-6 6 6 6",
  down: "m7 10 5 5 5-5",
  up: "m7 14 5-5 5 5",
  outline: "M4.500 6h15M7.500 12h12M7.500 18h9",
  link: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 7.500V12l3 2",
  pen: "M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z",
  focus: "M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4",
  out: "M12 15V4M8 8l4-4 4 4M5 14v5h14v-5",
  lock: "M7 11h10a1.500 1.500 0 0 1 1.500 1.500V18a1.500 1.500 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 18v-5.500A1.500 1.500 0 0 1 7 11zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  flag: "M6 21V4h11l-2 4 2 4H6",
  mail: "M5 6h14a1.500 1.500 0 0 1 1.500 1.500V17a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 17V7.500A1.500 1.500 0 0 1 5 6zM4 7.500l8 6 8-6",
  copy: "M4 14 7.500 5 11 14M5.200 11h4.600M12.500 17l3 3 5.500-6.500",
  undo: "M8 6 4 10l4 4M4 10h10a5 5 0 0 1 0 10h-3",
  grid: "M5.500 4.500h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM14.500 4.500h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM5.500 13.500h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM14.500 13.500h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z",
  list: "M4.500 6.500h15M4.500 12h15M4.500 17.500h15",
  argument: "M12 4v16M7 20h10M5 7h14M5 7l-2.500 6h5zM19 7l-2.500 6h5z",
  flow: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a3 3 0 0 1 0 6h-4a3 3 0 0 0 0 6h6",
  prose: "M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z",
  evidence: "M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM20 20l-4.200-4.200",
  fairness: "M12 4 5 6.500V12c0 4 3 6.800 7 8 4-1.200 7-4 7-8V6.500z",
  value: "M12 4v5M12 15v5M4 12h5M15 12h5M7 7l2.500 2.500M14.500 14.500 17 17M17 7l-2.500 2.500M9.500 14.500 7 17",
  report:
    "M7 4.500h10a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM8.800 9l1 1 1.700-2M13.500 9h2M8.800 14l1 1 1.700-2M13.500 14h2",
  img: "M5.500 5.500h13A1.500 1.500 0 0 1 20 7v10a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17V7a1.500 1.500 0 0 1 1.500-1.500zM9 8.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM5 17l4.500-4 3 2.500 3-3L20 16",
  quote:
    "M9.500 7C7 8 6 10 6 12.500V17h4.500v-4.500H8.300c0-1.800.7-3 2.200-3.800zM18 7c-2.500 1-3.500 3-3.500 5.500V17H19v-4.500h-2.200c0-1.800.7-3 2.200-3.800z",
  rule: "M4 12h16",
  note: "M6 8h5M6 16h12M6 12h9M16 5v5M14.500 6.500 16 5",
  embed: "M6 5.500h12A2 2 0 0 1 20 7.500v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM10.500 9.500l4 2.500-4 2.500z",
  ul: "M9 7h11M9 12h11M9 17h11M4.800 7h.4M4.800 12h.4M4.800 17h.4",
  ol: "M10 7h10M10 12h10M10 17h10M4.500 5.500 5.500 5v4M4.500 15h2l-2 3.500h2",
  eye: "M3.500 12S6.500 6.500 12 6.500 20.500 12 20.500 12 17.500 17.500 12 17.500 3.500 12 3.500 12zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z",
  heading: "M6 5v14M18 5v14M6 12h12",
  trash: "M5 7h14M9.500 7V4.500h5V7M7 7l1 12.500h8L17 7M10.500 10.500v6M13.500 10.500v6",
  settings:
    "M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
};

export function Icon({ name }: { name: string }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

const PAGE = "M9 3.500h58L88.500 25v92a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V7.500a4 4 0 0 1 4-4z";
const INSIDE: Record<PieceType, React.ReactNode> = {
  blog: (
    <>
      <rect className="s" x="14" y="31" width="68" height="28" rx="2" />
      <path className="af" d="M14 59l19-17 12 10 10-8 27 15z" />
      <path className="h" d="M14 70h46" />
      <path className="l" d="M14 80h68M14 88h62M14 96h68M14 104h38" />
    </>
  ),
  newspaper: (
    <>
      <path className="m" d="M14 18.500h42" />
      <path className="l" d="M14 28.500h68M14 31.500h68" />
      <path className="h" d="M14 41h68M14 48h44" />
      <rect className="s" x="38" y="58" width="44" height="23" rx="1" />
      <path className="af" d="M38 81l12-11 9 6 9-9 14 14z" />
      <path
        className="l"
        d="M14 60h19M14 66.500h19M14 73h19M14 79.500h19M14 86h19M14 92.500h19M14 99h19M14 105.500h12M38 89h20M38 95.500h20M38 102h20M63 89h19M63 95.500h19M63 102h12"
      />
    </>
  ),
  newsletter: (
    <>
      <rect className="af" x="14" y="30" width="68" height="20" rx="2" />
      <path className="env" d="M39 35.500h18v9.500H39zM39 36l9 6 9-6" />
      <path className="h" d="M14 60h32" />
      <path className="l" d="M14 68h68M14 75h56" />
      <path className="h" d="M14 86h26" />
      <path className="l" d="M14 94h68M14 101h60M14 108h40" />
    </>
  ),
  criticism: (
    <>
      <text className="cap" x="13" y="51">
        A
      </text>
      <path className="l" d="M36 34h46M36 41.500h46M36 49h46M14 58h68M14 65.500h60" />
      <path className="q" d="M24 77h48M30 84.500h36" />
      <path className="l" d="M14 96h68M14 103.500h68M14 111h34" />
    </>
  ),
};

export function DocIcon({ type, idea }: { type: PieceType; idea?: boolean }) {
  return (
    <svg className={`doc t-${type}${idea ? " idea" : ""}`} viewBox="0 0 96 124" aria-hidden="true">
      <path className="pg" d={PAGE} />
      <path className="fo" d="M67 3.500V21a4 4 0 0 0 4 4h17.500" />
      <g className="in">{INSIDE[type]}</g>
    </svg>
  );
}

export function NewDocIcon() {
  return (
    <svg className="doc new" viewBox="0 0 96 124" aria-hidden="true">
      <path className="pg" d={PAGE} />
      <path className="pl" d="M47 50v26M34 63h26" />
    </svg>
  );
}

const PALETTES = [
  ["#33463a", "#6f8794", "#bcc9bd", "#e4e4d4"],
  ["#4d3350", "#886a83", "#c6a9d2", "#ebe4ea"],
  ["#26342c", "#849a8e", "#bcdcae", "#eef0e4"],
  ["#2f3d4a", "#6f8794", "#a9bcc6", "#e6eaea"],
  ["#50403c", "#8f7a6c", "#c5b6a2", "#ece6d8"],
];

/** The same words always give the same numbers, between 0 and 1. */
function numbersFrom(seed: string, count: number): number[] {
  let h = 1779033703;
  for (const c of `${seed}stet${seed}`) {
    h = Math.imul(h ^ c.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return Array.from({ length: count }, () => (h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** A quiet picture for saved items that don't have one. */
export function Art({ seed }: { seed: string }) {
  const nums = numbersFrom(seed, 40);
  const take = nums.values();
  const rnd = () => take.next().value ?? 0.5;
  const n = (v: number) => Math.round(v * 10) / 10;
  const c = PALETTES[Math.floor(rnd() * PALETTES.length)];
  const kind = Math.floor(rnd() * 4);
  const shapes: React.ReactNode[] = [];
  if (kind === 0) {
    shapes.push(
      <rect key="b" width="160" height="90" fill={c[3]} />,
      <circle key="s" cx={n(40 + rnd() * 80)} cy={n(22 + rnd() * 18)} r={n(9 + rnd() * 9)} fill={c[2]} />,
    );
    for (let i = 0; i < 3; i++) {
      const y = 46 + i * 15;
      let d = `M0 ${y}`;
      for (let x = 40; x <= 160; x += 40) d += ` S ${x - 20} ${n(y - 14 + rnd() * 22)}, ${x} ${n(y - 5 + rnd() * 10)}`;
      shapes.push(<path key={i} d={`${d} V90 H0z`} fill={[c[2], c[1], c[0]][i]} />);
    }
  } else if (kind === 1) {
    shapes.push(<rect key="b" width="160" height="90" fill={c[0]} />);
    for (let i = 0; i < 7; i++)
      shapes.push(
        <path key={i} d={`M${6 + i * 22} 90V${n(27 + rnd() * 48)}a9 9 0 0 1 18 0V90z`} fill={c[1 + Math.floor(rnd() * 3)]} />,
      );
  } else if (kind === 2) {
    shapes.push(
      <rect key="b" width="160" height="90" fill={c[3]} />,
      <circle key="1" cx="62" cy="48" r="32" fill={c[1]} />,
      <circle key="2" cx={n(92 + rnd() * 14)} cy={n(36 + rnd() * 18)} r="26" fill={c[0]} opacity=".88" />,
      <path key="3" d={`M0 ${n(70 + rnd() * 8)}H160V90H0z`} fill={c[2]} />,
    );
  } else {
    shapes.push(<rect key="b" width="160" height="90" fill={c[2]} />);
    for (let i = 0; i < 5; i++)
      shapes.push(
        <path
          key={i}
          d={`M0 ${14 + i * 18}q40 ${n(-16 + rnd() * 32)} 80 0t80 0V90H0z`}
          fill={[c[3], c[2], c[1], c[0], c[0]][i]}
          opacity=".85"
        />,
      );
  }
  return (
    <svg className="art" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {shapes}
    </svg>
  );
}
