import type { SVGProps } from "react";

// Drawn marks, so "=", "≠", arrows and ticks render the same in every browser
// (the body face has no ≠ or arrow glyphs). They size to the text and take its colour.

type MarkProps = SVGProps<SVGSVGElement>;

function Mark({ children, ...props }: MarkProps) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function EqualMark(props: MarkProps) {
  return (
    <Mark {...props}>
      <path d="M4 7.5h12M4 12.5h12" />
    </Mark>
  );
}

export function NotEqualMark(props: MarkProps) {
  return (
    <Mark {...props}>
      <path d="M4 7.5h12M4 12.5h12M13.2 3.2 6.8 16.8" />
    </Mark>
  );
}

export function ArrowMark(props: MarkProps) {
  return (
    <Mark {...props}>
      <path d="M3.5 10h12.5M11.5 5.5 16 10l-4.5 4.5" />
    </Mark>
  );
}

export function TickMark(props: MarkProps) {
  return (
    <Mark {...props}>
      <path d="M4 10.5 8 14.5 16 5.5" />
    </Mark>
  );
}

export function CrossMark(props: MarkProps) {
  return (
    <Mark {...props}>
      <path d="M5.5 5.5 14.5 14.5M14.5 5.5 5.5 14.5" />
    </Mark>
  );
}
