import type { ReactNode } from "react";

interface SampleRibbonProps {
  children?: ReactNode;
}

/** Marks a screen or section as sample data, never presented as a live chain read. */
export default function SampleRibbon({ children }: SampleRibbonProps) {
  return <span className="sample-ribbon">◆ Sample data {children}</span>;
}
