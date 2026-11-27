import type { ReactElement, SVGProps } from 'react';

const ICONS = {
  play: <path d="M7.5 4.8v14.4c0 .8.9 1.3 1.6.9l11.3-7.2a1 1 0 0 0 0-1.8L9.1 3.9c-.7-.4-1.6.1-1.6.9z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  skipBack: (
    <>
      <path d="M18.5 5.6v12.8c0 .8-.9 1.3-1.6.8L8.6 13a1.2 1.2 0 0 1 0-2l8.3-6.2c.7-.5 1.6 0 1.6.8z" fill="currentColor" stroke="none" />
      <path d="M5.5 5v14" />
    </>
  ),
  skipForward: (
    <>
      <path d="M5.5 5.6v12.8c0 .8.9 1.3 1.6.8l8.3-6.2a1.2 1.2 0 0 0 0-2L7.1 4.8c-.7-.5-1.6 0-1.6.8z" fill="currentColor" stroke="none" />
      <path d="M18.5 5v14" />
    </>
  ),
  restart: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
      <path d="M3.5 3.5v5h5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  maximize: <path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />,
  minimize: <path d="M4 14h6v6M20 10h-6V4M14 10l6.5-6.5M3.5 20.5L10 14" />,
  crosshair: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  rotateLeft: (
    <>
      <path d="M4 12a8 8 0 1 0 8-8 8.6 8.6 0 0 0-6 2.5L4 8.5" />
      <path d="M4 4v4.5h4.5" />
    </>
  ),
  rotateRight: (
    <>
      <path d="M20 12a8 8 0 1 1-8-8 8.6 8.6 0 0 1 6 2.5l2 2" />
      <path d="M20 4v4.5h-4.5" />
    </>
  ),
  arrowUp: <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />,
  arrowDown: <path d="M12 5v14M5.5 12.5L12 19l6.5-6.5" />,
  arrowRight: <path d="M5 12h14M13 5.5l6.5 6.5-6.5 6.5" />,
  chevronLeft: <path d="M15 5.5L8.5 12l6.5 6.5" />,
  chevronRight: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  chevronUp: <path d="M5.5 15L12 8.5l6.5 6.5" />,
  chevronDown: <path d="M5.5 9l6.5 6.5L18.5 9" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5h6V7" />,
  grip: (
    <>
      {[7, 12, 17].map((y) => (
        <g key={y}>
          <circle cx="9" cy={y} r="1.4" fill="currentColor" stroke="none" />
          <circle cx="15" cy={y} r="1.4" fill="currentColor" stroke="none" />
        </g>
      ))}
    </>
  ),
  swap: <path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4" />,
  route: (
    <>
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="5" r="2.2" />
      <path d="M8.2 19h8.3a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7h8.3" />
    </>
  ),
  upload: <path d="M12 15V3.5M7 8.5l5-5 5 5M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15" />,
  link: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1-1" />
    </>
  ),
  flag: <path d="M5 21V4M5 4.5h12l-2.5 4 2.5 4H5" />,
  pin: (
    <>
      <path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  gauge: (
    <>
      <path d="M12 14l4.5-4.5" />
      <path d="M3.6 18a9 9 0 1 1 16.8 0" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  alert: (
    <>
      <path d="M10.3 4.3L2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5M12 17.2v.3" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  camera: (
    <>
      <rect x="3" y="6.5" width="12.5" height="11" rx="2.2" />
      <path d="M15.5 10.5l5-3v9l-5-3" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16M11 8v6M8 11h6" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16M8 11h6" />
    </>
  ),
  navigation: <path d="M12 2.5l7 18.5-7-4-7 4z" />,
  key: (
    <>
      <circle cx="8" cy="15.5" r="4.5" />
      <path d="M11.3 12.2L20 3.5M16.5 7l3 3M14.5 9l2 2" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8v.2" />
    </>
  ),
  map: (
    <>
      <path d="M9 4.5L3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2z" />
      <path d="M9 4.5v13M15 6.5v13" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
      <path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </>
  ),
} satisfies Record<string, ReactElement>;

export type IconName = keyof typeof ICONS;

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 20, strokeWidth = 1.9, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {ICONS[name]}
    </svg>
  );
}
