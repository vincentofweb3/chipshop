// Plain-JS reference for T1 "ChipShop Standard License v1" (CLAUDE.md §3.1).
// Used only to check the gate-level circuit (template.ts) against the spec, off-chain.

export interface T1Inputs {
  u: 0 | 1 | 2 | 3; // use tier: 0 personal, 1 commercial, 2 AI-training, 3 redistribution
  agent: boolean;
  seats: 0 | 1 | 2 | 3;
  pc: boolean; // shop policy: allow commercial
  pa: boolean; // shop policy: allow AI-training
  pr: boolean; // shop policy: allow redistribution
}

export interface T1Outputs {
  allowed: boolean;
  m: number; // 0-7
  rCommercial: boolean;
  rAITraining: boolean;
  rRedistribute: boolean;
  rAttribution: boolean;
}

const TIER_BASE = [0, 2, 3, 4] as const;

export function t1Spec(i: T1Inputs): T1Outputs {
  const allowed =
    (i.u === 0 && !i.agent) || (i.u === 1 && i.pc) || (i.u === 2 && i.pa) || (i.u === 3 && i.pr);
  const m = TIER_BASE[i.u] + i.seats;
  return {
    allowed,
    m,
    rCommercial: allowed && (i.u === 1 || i.u === 3),
    rAITraining: allowed && i.u === 2,
    rRedistribute: allowed && i.u === 3,
    rAttribution: allowed && i.u === 3,
  };
}

/** Pack T1Inputs into the 8-bit input byte (bit 0 = LSB) per CLAUDE.md §3.1. */
export function packT1Inputs(i: T1Inputs): number {
  return (
    (i.u & 0b11) |
    ((i.agent ? 1 : 0) << 2) |
    ((i.seats & 0b11) << 3) |
    ((i.pc ? 1 : 0) << 5) |
    ((i.pa ? 1 : 0) << 6) |
    ((i.pr ? 1 : 0) << 7)
  );
}

/** Unpack the 8-bit input byte into T1Inputs. */
export function unpackT1Inputs(byte: number): T1Inputs {
  return {
    u: (byte & 0b11) as 0 | 1 | 2 | 3,
    agent: ((byte >> 2) & 1) === 1,
    seats: ((byte >> 3) & 0b11) as 0 | 1 | 2 | 3,
    pc: ((byte >> 5) & 1) === 1,
    pa: ((byte >> 6) & 1) === 1,
    pr: ((byte >> 7) & 1) === 1,
  };
}

/** Pack T1Outputs into the 8-bit output byte per CLAUDE.md §3.1. */
export function packT1Outputs(o: T1Outputs): number {
  return (
    (o.allowed ? 1 : 0) |
    ((o.m & 0b111) << 1) |
    ((o.rCommercial ? 1 : 0) << 4) |
    ((o.rAITraining ? 1 : 0) << 5) |
    ((o.rRedistribute ? 1 : 0) << 6) |
    ((o.rAttribution ? 1 : 0) << 7)
  );
}
