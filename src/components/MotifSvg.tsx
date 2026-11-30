import type { CraftMotif } from '../types';

interface MotifSvgProps {
  svgKey: CraftMotif['svgKey'];
  stroke?: string;
  accent?: string;
  className?: string;
}

export function MotifSvg({
  svgKey,
  stroke = '#A64B35',
  accent = '#C5A15B',
  className = 'w-24 h-24',
}: MotifSvgProps) {
  switch (svgKey) {
    case 'saura-dancers':
      return (
        <svg viewBox="0 0 160 80" className={className} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="6" y1="10" x2="154" y2="10" stroke={accent} strokeWidth="1.5" strokeDasharray="4 3" />
          <line x1="6" y1="70" x2="154" y2="70" stroke={accent} strokeWidth="1.5" strokeDasharray="4 3" />
          {[28, 62, 96, 130].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="22" r="4" fill={stroke} />
              <polygon points={`${cx - 8},29 ${cx + 8},29 ${cx},42`} fill={stroke} />
              <polygon points={`${cx},42 ${cx - 8},55 ${cx + 8},55`} fill={stroke} />
              <line x1={cx - 8} y1="30" x2={cx - 17} y2="38" />
              <line x1={cx + 8} y1="30" x2={cx + 17} y2="38" />
              <line x1={cx - 4} y1="55" x2={cx - 6} y2="65" />
              <line x1={cx + 4} y1="55" x2={cx + 6} y2="65" />
            </g>
          ))}
        </svg>
      );

    case 'tree-of-life':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round">
          <rect x="8" y="8" width="104" height="104" stroke={accent} strokeWidth="1.5" />
          <line x1="60" y1="102" x2="60" y2="26" strokeWidth="2.5" />
          <path d="M44 102 Q60 92 76 102" />
          {[36, 52, 68, 84].map((y, idx) => (
            <g key={y}>
              <line x1="60" y1={y} x2={60 - 14 - idx * 5} y2={y - 10} />
              <line x1="60" y1={y} x2={60 + 14 + idx * 5} y2={y - 10} />
              <circle cx={60 - 16 - idx * 5} cy={y - 11} r="2.2" fill={accent} stroke="none" />
              <circle cx={60 + 16 + idx * 5} cy={y - 11} r="2.2" fill={accent} stroke="none" />
            </g>
          ))}
          <circle cx="60" cy="21" r="4" fill={stroke} />
          <circle cx="28" cy="28" r="5" stroke={accent} strokeWidth="1.5" />
          <path d="M90 23 A6 6 0 1 0 96 31 A4.5 4.5 0 1 1 90 23 Z" fill={accent} stroke="none" />
        </svg>
      );

    case 'saura-sun':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" stroke={stroke} strokeWidth="2">
          <circle cx="60" cy="60" r="14" fill={accent} fillOpacity="0.25" />
          <circle cx="60" cy="60" r="24" strokeDasharray="3 3" />
          <circle cx="60" cy="60" r="34" stroke={accent} strokeWidth="1.5" />
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = (i * 30 * Math.PI) / 180;
            const x1 = 60 + Math.cos(angle) * 26;
            const y1 = 60 + Math.sin(angle) * 26;
            const x2 = 60 + Math.cos(angle) * 46;
            const y2 = 60 + Math.sin(angle) * 46;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeLinecap="round" />;
          })}
        </svg>
      );

    case 'tribal-diamond':
      return (
        <svg viewBox="0 0 160 80" className={className} fill="none" stroke={stroke} strokeWidth="1.8">
          <rect x="6" y="8" width="148" height="64" stroke={accent} strokeWidth="1.2" />
          {[28, 62, 96, 130].map((cx) => (
            <g key={cx}>
              <polygon points={`${cx},16 ${cx + 16},40 ${cx},64 ${cx - 16},40`} />
              <polygon points={`${cx},26 ${cx + 8},40 ${cx},54 ${cx - 8},40`} fill={accent} fillOpacity="0.3" />
              <circle cx={cx} cy="40" r="2.5" fill={stroke} />
            </g>
          ))}
        </svg>
      );

    case 'terracotta-wave':
      return (
        <svg viewBox="0 0 160 80" className={className} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="8,24 24,12 40,24 56,12 72,24 88,12 104,24 120,12 136,24 152,12" />
          <line x1="8" y1="36" x2="152" y2="36" stroke={accent} strokeWidth="1.6" />
          <polyline points="8,54 24,42 40,54 56,42 72,54 88,42 104,54 120,42 136,54 152,42" />
          {[24, 56, 88, 120].map((cx) => (
            <circle key={cx} cx={cx} cy="64" r="3" fill={accent} stroke="none" />
          ))}
        </svg>
      );

    case 'lotus-mandala':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" stroke={stroke} strokeWidth="1.8">
          <circle cx="60" cy="60" r="44" stroke={accent} strokeDasharray="4 2" />
          <circle cx="60" cy="60" r="12" fill={accent} fillOpacity="0.28" />
          {Array.from({ length: 8 }).map((_, i) => (
            <path
              key={i}
              d="M60 18 Q72 38 60 48 Q48 38 60 18 Z"
              transform={`rotate(${i * 45} 60 60)`}
              fill={stroke}
              fillOpacity="0.14"
            />
          ))}
        </svg>
      );

    case 'pattachitra-border':
      return (
        <svg viewBox="0 0 160 80" className={className} fill="none" stroke={stroke} strokeWidth="1.8">
          <line x1="6" y1="14" x2="154" y2="14" strokeWidth="2.5" />
          <line x1="6" y1="66" x2="154" y2="66" strokeWidth="2.5" />
          <path d="M10 40 Q30 16 50 40 T90 40 T130 40 T150 40" stroke={accent} strokeWidth="2" />
          {[30, 70, 110, 140].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="40" r="7" fill={stroke} fillOpacity="0.16" />
              <circle cx={cx} cy="40" r="2.5" fill={stroke} />
            </g>
          ))}
        </svg>
      );

    case 'sambalpuri-shankha':
      return (
        <svg viewBox="0 0 160 80" className={className} fill="none" stroke={stroke} strokeWidth="2">
          {[20, 60, 100, 140].map((cx) => (
            <g key={cx}>
              <polygon points={`${cx},12 ${cx + 14},36 ${cx - 14},36`} fill={stroke} fillOpacity="0.2" />
              <rect x={cx - 8} y="44" width="16" height="16" stroke={accent} />
              <rect x={cx - 4} y="48" width="8" height="8" fill={stroke} />
            </g>
          ))}
        </svg>
      );

    case 'pipili-sunburst':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" stroke={stroke} strokeWidth="1.8">
          <polygon points="60,10 72,38 102,26 84,52 110,60 84,68 102,94 72,82 60,110 48,82 18,94 36,68 10,60 36,52 18,26 48,38" fill={accent} fillOpacity="0.22" />
          <circle cx="60" cy="60" r="14" fill={stroke} fillOpacity="0.25" />
          <circle cx="60" cy="60" r="5" fill={stroke} />
        </svg>
      );

    case 'dhokra-spiral':
    default:
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round">
          <path d="M60 60 m-2 0 a2 2 0 1 0 4 0 a6 6 0 1 0 -12 0 a12 12 0 1 0 24 0 a18 18 0 1 0 -36 0 a26 26 0 1 0 52 0 a34 34 0 1 0 -68 0" />
          <circle cx="60" cy="60" r="42" stroke={accent} strokeDasharray="3 4" />
        </svg>
      );
  }
}
