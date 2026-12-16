import type { ReactNode } from "react";
import type { ModeId } from "../story/economy";

/**
 * A small set of line icons (24 × 24, 1.75 px strokes), drawn for this game so
 * the interface uses no emoji and no icon font. They inherit `currentColor`.
 */

function Svg({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

const GEAR_ICONS: Record<ModeId, ReactNode> = {
 plane:<><path d="M3 12h18M12 3v18M5 18l7-3 7 3M5 10l7-4 7 4"/></>,
  walk: (
    <>
      <circle cx="12.5" cy="4.5" r="1.9" />
      <path d="M12 8.2 10.6 13.6l2.7 2.4.9 4.8" />
      <path d="M10.6 13.6 8.4 20.5" />
      <path d="M8 11.6l2.6-3.2 3 .6 2.4 2.6" />
    </>
  ),
  truck: (
    <>
      <path d="M2.5 15.5v-4h9.5V7.5h4.6l3 4h2v4" />
      <path d="M12 11.5h7.6" />
      <circle cx="7" cy="16.5" r="2" />
      <circle cx="17" cy="16.5" r="2" />
      <path d="M9 16.5h6" />
    </>
  ),
  horse: (
    <>
      <path d="M8.5 21v-4.5c0-2.6 1.1-4.6 3-6.1L8.2 9.1 9.4 6c2.7-.3 5 .5 6.9 2.4l3.2 3.4-1.2 2.1-3.1-1.2c-.6 1.6-.9 3.3-.9 5.2V21" />
      <path d="M12 4.2 13 2.5" />
      <circle cx="13.4" cy="8.1" r=".4" fill="currentColor" />
    </>
  ),
  car: (
    <>
      <path d="M2 16v-2.6l2.8-.9 3.7-3.4h6.2l3.9 3.4 3 .9V16" />
      <path d="M8.2 12.4h9.6" />
      <circle cx="6.5" cy="16.2" r="1.9" />
      <circle cx="17.5" cy="16.2" r="1.9" />
      <path d="M8.4 16.2h7.2" />
    </>
  ),
  jetpack: (
    <>
      <rect x="5.5" y="3.5" width="5.5" height="12" rx="2.75" />
      <rect x="13" y="3.5" width="5.5" height="12" rx="2.75" />
      <path d="M11 8h2" />
      <path d="M8.25 18v2.5M15.75 18v2.5" />
    </>
  ),
  heli: (
    <>
      <path d="M3 5.5h15" />
      <path d="M10.5 5.5v3" />
      <path d="M4.5 13c0-2.5 2.2-4.5 5.5-4.5h2c2.8 0 4.5 2 4.5 4.5s-1.7 3.5-4.5 3.5h-5C5.5 16.5 4.5 15 4.5 13Z" />
      <path d="M16.5 12.5h4.5M21 10v5" />
      <path d="M6.5 19.5h9M8 16.5v3M14 16.5v3" />
    </>
  ),
  trail: (
    <>
      <path d="M2.5 14.5v-4h8.5V6.5h5l2.8 4h2.7v4" />
      <path d="M10.5 4.5h6.5" />
      <circle cx="6.8" cy="16.2" r="2.6" />
      <circle cx="17.2" cy="16.2" r="2.6" />
    </>
  ),
  hauler: (
    <>
      <path d="M1.5 15.5v-4h11V7.5h4.5l3 4h2.5v4" />
      <rect x="3.5" y="7.8" width="6.5" height="3.7" rx=".6" />
      <circle cx="6" cy="16.5" r="2" />
      <circle cx="17.5" cy="16.5" r="2" />
      <path d="M8 16.5h7.5" />
    </>
  ),
  sedan: (
    <>
      <path d="M2 16v-3.2l3-.8 3-3.2h6.6l3.6 3.2 3.8.8V16" />
      <path d="M8.2 12h9.6" />
      <circle cx="6.5" cy="16.2" r="1.9" />
      <circle cx="17.5" cy="16.2" r="1.9" />
      <path d="M8.4 16.2h7.2" />
    </>
  ),
  suv: (
    <>
      <path d="M2.5 16v-4.5l2-1.2 2.5-3.8h11l2.5 4.4 1 .6V16" />
      <path d="M7.5 11.5h12.5" />
      <path d="M8 5.5h9" />
      <circle cx="7" cy="16.4" r="2.1" />
      <circle cx="17.5" cy="16.4" r="2.1" />
      <path d="M9.1 16.4h6.3" />
    </>
  ),
  roadster: (
    <>
      <path d="M2 16v-2.4l3.4-1h4.6l2-2.6h1.2l-1 2.6h8.3l1.5 1V16" />
      <path d="M9.5 12.6c.6-1.3 1.6-2 2.8-2" />
      <circle cx="6.5" cy="16.2" r="1.9" />
      <circle cx="17.5" cy="16.2" r="1.9" />
      <path d="M8.4 16.2h7.2" />
    </>
  ),
  coupe: (
    <>
      <path d="M2 16v-2.8l3-.8 3.4-3.4h5.6l5 3.4 3 .8V16" />
      <path d="M8.4 12.4h10.2" />
      <circle cx="6.5" cy="16.2" r="1.9" />
      <circle cx="17.5" cy="16.2" r="1.9" />
      <path d="M8.4 16.2h7.2" />
    </>
  ),
  super: (
    <>
      <path d="M1.5 16v-2l4-1.4 4.5-2.8h4.5l4.5 2.6h3.5v.6l-1 3" />
      <path d="M19 10.4h3" />
      <circle cx="6.5" cy="16.2" r="1.9" />
      <circle cx="17.5" cy="16.2" r="1.9" />
      <path d="M8.4 16.2h7.2" />
    </>
  ),
  boat: (
    <>
      <path d="M2.5 14h19l-2.6 4.2H5.4Z" />
      <path d="M8 14V9.5h6l2.5 4.5" />
      <path d="M2 20.5c1.6 0 1.6-.8 3.3-.8s1.6.8 3.3.8 1.6-.8 3.3-.8 1.6.8 3.3.8 1.6-.8 3.3-.8 1.6.8 3.3.8" />
    </>
  ),
  bus: (
    <>
      <rect x="2.5" y="6" width="19" height="10" rx="1.5" />
      <path d="M2.5 10h19M7 6v4M11.5 6v4M16 6v4" />
      <circle cx="7" cy="16.5" r="1.8" />
      <circle cx="17" cy="16.5" r="1.8" />
    </>
  ),
  elephant: (
    <>
      <path d="M3.5 18.5v-6C3.5 9.2 6 7 9.5 7h4.2c3.2 0 5.6 2.4 5.6 5.6V16c0 1.4.7 2.3 1.7 2.5" />
      <path d="M13.5 8.5c-1.6 1.2-1.6 4.4 0 5.6" />
      <path d="M7 18.5v-3M12.5 18.5v-3" />
      <circle cx="16.4" cy="10.6" r=".45" fill="currentColor" />
    </>
  ),
};

export function GearIcon({ mode, size }: { mode: ModeId; size?: number }) {
  return <Svg size={size}>{GEAR_ICONS[mode]}</Svg>;
}

export function LockIcon({ size = 14 }: { size?: number }) {
  return (
    <Svg size={size}>
      <rect x="5" y="11" width="14" height="9.5" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  );
}

export function PlusIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function MinusIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M5 12h14" />
    </Svg>
  );
}

export function CrosshairIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
    </Svg>
  );
}

export function CogIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5" />
      <circle cx="12" cy="12" r="6.4" />
    </Svg>
  );
}

export function CloseIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}

export function SpeakerIcon({ size = 16, off = false }: { size?: number; off?: boolean }) {
  return (
    <Svg size={size}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" />
      {off ? <path d="m16 9.5 5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />}
    </Svg>
  );
}

export function MusicIcon({ size = 16, off = false }: { size?: number; off?: boolean }) {
  return (
    <Svg size={size}>
      <path d="M9 17.5V6l10-2v11.5" />
      <circle cx="6.5" cy="17.5" r="2.5" />
      <circle cx="16.5" cy="15.5" r="2.5" />
      {off && <path d="m4 4 16 16" />}
    </Svg>
  );
}

export function NextIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M6 6.5v11l8-5.5Z" />
      <path d="M17.5 6.5v11" />
    </Svg>
  );
}

export function MapIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3 6.5 9 4l6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20Z" />
      <path d="M9 4v13.5M15 6.5V20" />
    </Svg>
  );
}

export function CheckIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  );
}


export function ShuffleIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M3 17h3.5c1.8 0 3-1.5 4-3.3M14 9.3c1-1.4 2.1-2.3 3.5-2.3H21" />
      <path d="m18 4 3 3-3 3M18 14l3 3-3 3" />
    </Svg>
  );
}

export function UndoIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M8 5 4 9l4 4" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </Svg>
  );
}

const CHEVRON = { right: "m9 5 7 7-7 7", left: "m15 5-7 7 7 7", up: "m5 15 7-7 7 7", down: "m5 9 7 7 7-7" };

export function ChevronIcon({ size = 16, dir = "right" }: { size?: number; dir?: keyof typeof CHEVRON }) {
  return (
    <Svg size={size}>
      <path d={CHEVRON[dir]} />
    </Svg>
  );
}

export function ArrowIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M4 12h16M14 6l6 6-6 6" />
    </Svg>
  );
}

export function SearchIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </Svg>
  );
}

export function PinIcon({ size = 16 }: { size?: number }) {
  return (
    <Svg size={size}>
      <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </Svg>
  );
}
