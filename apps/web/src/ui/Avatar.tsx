import { memo } from "react";

const SKIN = ["#f3cfb1", "#e3ac8a", "#c98d66", "#a06c4b", "#704a34"];
const HAIR = ["#1d1916", "#3a281e", "#6a4227", "#a7713a", "#d8b06d", "#8d919b", "#5b2b2e"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

interface Props {
  seed: string;
  color: string; // shirt colour (department)
  size?: number;
  headset?: boolean;
  label?: string;
}

/** Code-drawn bust portrait, deterministic per seed. */
export const Avatar = memo(function Avatar({ seed, color, size = 56, headset, label }: Props) {
  const h = hash(seed);
  const skin = SKIN[h % SKIN.length];
  const hair = HAIR[(h >>> 3) % HAIR.length];
  const style = (h >>> 7) % 6;
  const glasses = (h >>> 11) % 4 === 0;
  const id = `av${h.toString(36)}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={label ?? "avatar"} style={{ display: "block" }}>
      <defs>
        <clipPath id={id}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="64" height="64" style={{ fill: `color-mix(in oklab, ${color} 18%, var(--panel))` }} />
        {style === 2 && <path d="M17 28 C17 12 47 12 47 28 L48 50 C40 53 24 53 16 50 Z" fill={hair} />}
        <path d="M7 66 C7 49 19 43 32 43 C45 43 57 49 57 66 Z" style={{ fill: color }} />
        <path d="M25 43.5 L32 50 L39 43.5" fill="none" stroke="rgba(0,0,0,.25)" strokeWidth="1.6" />
        <rect x="27.5" y="35" width="9" height="9" rx="3" fill={skin} />
        <rect x="27.5" y="38" width="9" height="3" fill="rgba(0,0,0,.12)" />
        <circle cx="32" cy="27" r="12.2" fill={skin} />
        {hairPath(style, hair)}
        <circle cx="27.6" cy="28.2" r="1.35" fill="#1b1714" />
        <circle cx="36.4" cy="28.2" r="1.35" fill="#1b1714" />
        <path d="M29.2 32.6 Q32 34.6 34.8 32.6" fill="none" stroke="#5a3526" strokeWidth="1.2" strokeLinecap="round" />
        {glasses && (
          <g fill="none" stroke="#1b1714" strokeWidth="1.1" opacity=".85">
            <circle cx="27.6" cy="28.2" r="3.4" />
            <circle cx="36.4" cy="28.2" r="3.4" />
            <path d="M31 28 L33 28" />
          </g>
        )}
        {headset && (
          <g fill="none" stroke="#2b2f38" strokeWidth="2" strokeLinecap="round">
            <path d="M19.5 28 C19.5 13 44.5 13 44.5 28" />
            <rect x="17.5" y="25" width="4" height="7" rx="2" fill="#2b2f38" />
            <path d="M19.5 31.5 C20 36 24 37.5 27 37.5" strokeWidth="1.4" />
          </g>
        )}
      </g>
    </svg>
  );
});

function hairPath(style: number, c: string) {
  switch (style) {
    case 0: // crop
      return <path d="M19.6 26 C19.4 15.5 26 12.6 32.4 12.8 C39.6 13 44.8 17 44.4 26 C42.6 20.8 38 18.6 32 18.8 C26.4 19 22 21.4 19.6 26 Z" fill={c} />;
    case 1: // side part
      return <path d="M19.8 27 C19 15 27 12 33 12.5 C41 13 45.4 18.5 44.2 27.5 C43 22 40.5 19.5 36.5 18.6 C31 21.5 25 22.5 19.8 27 Z" fill={c} />;
    case 2: // long (back layer drawn earlier)
      return <path d="M19.6 27.5 C19.6 15 26.5 12.4 32 12.4 C38.5 12.4 44.6 15.6 44.4 27.5 C41 21 36 19.5 32 19.4 C27.5 19.4 22.6 21.5 19.6 27.5 Z" fill={c} />;
    case 3: // bun
      return (
        <g fill={c}>
          <circle cx="32" cy="11" r="5.4" />
          <path d="M19.8 26 C19.6 16 26 13.2 32 13.2 C38.4 13.2 44.6 16 44.2 26 C42 21 37.6 19.4 32 19.4 C26.6 19.4 22 21 19.8 26 Z" />
        </g>
      );
    case 4: // curls
      return (
        <g fill={c}>
          {[
            [21, 22, 4.6], [25, 16.5, 4.8], [31, 14, 5], [37.5, 15.5, 4.8], [42.6, 20.5, 4.6], [44, 26, 3.6], [20, 26.5, 3.6],
          ].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} />
          ))}
        </g>
      );
    default: // buzz
      return <path d="M20 25 C20.5 16 26 13.6 32 13.6 C38 13.6 43.5 16 44 25 C41.5 20.5 37 19 32 19 C27 19 22.5 20.5 20 25 Z" fill={c} opacity=".8" />;
  }
}
