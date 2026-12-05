import type { ReactNode } from "react";
import { glossaryById } from "@shared/glossary";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

/** Dotted term. Hover, focus and tap show the glossary definition. */
export function Term({ id, children }: { id: string; children?: ReactNode }) {
  const g = glossaryById[id];
  if (!g) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="term" data-term={id}>{children || g.term}</button>
      </TooltipTrigger>
      <TooltipContent className="term-tip"><p>{g.definition}</p></TooltipContent>
    </Tooltip>
  );
}
