import type { ReactNode } from 'react';

interface SnapshotProps {
  /** What the snippet shows, for people who can't see it. */
  description: string;
  children: ReactNode;
  className?: string;
}

/**
 * Look-only piece of the real app UI. `inert` keeps its buttons out of the
 * tab order and away from screen readers, which get the description instead.
 */
export function Snapshot({ description, children, className = '' }: SnapshotProps) {
  return (
    <figure className={className}>
      {/* React 18 has no typed `inert` prop; as a string it reaches the DOM. */}
      <div {...{ inert: '' }}>{children}</div>
      <figcaption className="sr-only">{description}</figcaption>
    </figure>
  );
}
