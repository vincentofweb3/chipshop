import type { CSSProperties, ReactNode } from "react";
import { useReveal } from "../lib/motion.js";

/** Fades/slides a section in once it scrolls into view (CLAUDE.md §7: reduced-motion respected). */
export default function Reveal({ children, as: Tag = "div", style }: { children: ReactNode; as?: "div" | "section"; style?: CSSProperties }) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  return (
    <Tag ref={ref as never} className={`reveal${visible ? " is-visible" : ""}`} style={style}>
      {children}
    </Tag>
  );
}
