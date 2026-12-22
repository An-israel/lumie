import type { ReactNode } from "react";

// Shows a supplied fact, or a clearly marked placeholder for a fact the owner
// has not given yet. Placeholders must all be gone before launch.
export function Fact({ value, need }: { value: ReactNode | null | undefined; need: string }) {
  if (value === null || value === undefined || value === "") return <Placeholder>{need}</Placeholder>;
  return <>{value}</>;
}

export function Placeholder({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded bg-glow px-1 font-semibold text-night" data-placeholder="">
      [{children}]
    </mark>
  );
}
