// T1 "ChipShop Standard License v1" (CLAUDE.md §3.1): nIn=8, nOut=8, combinational,
// built entirely from NAND gates.

import { NandBuilder } from "./builder.js";

export interface BuiltTemplate {
  netlist: Uint8Array;
  nIn: 8;
  nOut: 8;
  gateCount: number;
}

export function buildTemplate(): BuiltTemplate {
  const b = new NandBuilder(8);

  const U0 = b.input(0);
  const U1 = b.input(1);
  const A = b.input(2);
  const S0 = b.input(3);
  const S1 = b.input(4);
  const PC = b.input(5);
  const PA = b.input(6);
  const PR = b.input(7);

  const notU0 = b.not(U0);
  const notU1 = b.not(U1);
  const notA = b.not(A);

  // U == 0/1/2/3 decode
  const eq0 = b.and(notU0, notU1);
  const eq1 = b.and(U0, notU1);
  const eq2 = b.and(notU0, U1);
  const eq3 = b.and(U0, U1);

  // allowed = (U=0 & !A) | (U=1 & PC) | (U=2 & PA) | (U=3 & PR)
  const term0 = b.and(eq0, notA);
  const term1 = b.and(eq1, PC);
  const term2 = b.and(eq2, PA);
  const term3 = b.and(eq3, PR);
  const or01 = b.or(term0, term1);
  const or23 = b.or(term2, term3);
  const allowed = b.or(or01, or23);

  // tierBase(U) = U==0 ? 0 : U+1, as 3 bits: bit0=NOT(U0), bit1=XOR(U0,U1), bit2=eq3 (=AND(U0,U1)).
  // tierBase = (U+1) masked by (U != 0), since AND(eq3, notEq0) == eq3 already (eq3 implies U!=0).
  const notEq0 = b.or(U0, U1); // U != 0
  const up1_0 = b.not(U0);
  const up1_1 = b.xor(U0, U1);
  const tb0 = b.and(up1_0, notEq0);
  const tb1 = b.and(up1_1, notEq0);
  const tb2 = eq3;

  // M = tierBase + seats (3-bit + 2-bit ripple add, 3-bit result; max 4+3=7 never overflows)
  const add0 = b.halfAdder(tb0, S0);
  const add1 = b.fullAdder(tb1, S1, add0.carry);
  const m2 = b.xor(tb2, add1.carry);
  const m0 = add0.sum;
  const m1 = add1.sum;

  const commercialOrRedistribute = b.or(eq1, eq3);
  const rCommercial = b.and(allowed, commercialOrRedistribute);
  const rAITraining = b.and(allowed, eq2);
  const rRedistribute = b.and(allowed, eq3);
  const rAttribution = b.and(allowed, eq3);

  const [outAllowed, outM0, outM1, outM2, outRCommercial, outRAITraining, outRRedistribute, outRAttribution] =
    b.bufferOutputs([allowed, m0, m1, m2, rCommercial, rAITraining, rRedistribute, rAttribution]);

  // Output signals must be the last 8 produced, in order; bufferOutputs guarantees this.
  void outAllowed;
  void outM0;
  void outM1;
  void outM2;
  void outRCommercial;
  void outRAITraining;
  void outRRedistribute;
  void outRAttribution;

  return { netlist: b.build(), nIn: 8, nOut: 8, gateCount: b.gateCount() };
}
