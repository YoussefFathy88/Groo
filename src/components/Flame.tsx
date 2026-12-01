import Svg, { Path } from 'react-native-svg';

const AMBER = '#EE9603';

/** Small amber streak flame (cards, habit detail, squad). From the approved feedback canvas. */
export function Flame({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path
        fill={AMBER}
        d="M12 2s6 5 6 11a6 6 0 0 1-12 0c0-3 1.5-5 3-6.3.2 1.9 1 3.2 2.4 3.8C11 7.6 12 2 12 2z"
      />
    </Svg>
  );
}

/** Big two-tone flame for the milestone celebration. */
export function BigFlame({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 24 26" aria-hidden>
      <Path
        fill={AMBER}
        d="M12 1s7.5 6 7.5 13.5a7.5 7.5 0 0 1-15 0c0-3.8 1.9-6.4 3.8-8 .3 2.4 1.3 4 3 4.8C11 6.6 12 1 12 1z"
      />
      <Path
        fill="#FFD36B"
        d="M12 12s3.5 2.6 3.5 6a3.5 3.5 0 0 1-7 0c0-1.8 1-3 1.9-3.7.2 1 .7 1.7 1.4 2 .1-2 .2-4.3.2-4.3z"
      />
    </Svg>
  );
}

/** Small star for a habit's "good weeks" (cards, habit detail). */
export function Star({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path
        fill="#FFC21A"
        stroke="#E0A000"
        strokeWidth={1.2}
        strokeLinejoin="round"
        d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.1l-5.9 3.2 1.3-6.5L2.5 9.3l6.6-.8z"
      />
    </Svg>
  );
}

/** Sparkle burst rays around a card's icon (90x90, centered on a 48px icon box). */
export function SparkleRays({ size = 90 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 90 90" fill="none" aria-hidden>
      <Path
        d="M45 6v10M45 74v10M6 45h10M74 45h10M17 17l7 7M66 66l7 7M73 17l-7 7M24 66l-7 7"
        stroke={AMBER}
        strokeWidth={4}
        strokeLinecap="round"
      />
    </Svg>
  );
}
