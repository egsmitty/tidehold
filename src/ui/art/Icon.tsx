import type { ReactNode } from 'react';

interface IconProps {
  size: number;
  /** Side of the square drawing area. */
  box?: number;
  className?: string;
  children: ReactNode;
}

/** Icons sit next to a visible name or count, so screen readers skip them. */
export const Icon = ({ size, box = 32, className, children }: IconProps) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox={`0 0 ${box} ${box}`}
    aria-hidden="true"
    focusable="false"
    style={{ flex: 'none' }}
  >
    {children}
  </svg>
);
