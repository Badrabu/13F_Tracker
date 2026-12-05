import type { ReactNode } from "react";

/** Level 3: closed until the reader asks. Level 1 and 2 stay outside this element. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="disclosure">
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
