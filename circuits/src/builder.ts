// A small NAND-only netlist builder (TAP-02). Every helper appends NAND elements and
// returns the signal number of its result, so callers can wire gates together without
// hand-tracking signal indices.

import { encode, type Element, NAND } from "./netlist.js";

export class NandBuilder {
  readonly nIn: number;
  private elements: Element[] = [];
  private nextSignal: number;

  constructor(nIn: number) {
    this.nIn = nIn;
    this.nextSignal = 2 + nIn;
  }

  readonly CONST0 = 0;
  readonly CONST1 = 1;

  input(i: number): number {
    if (i < 0 || i >= this.nIn) throw new Error(`input ${i} out of range`);
    return 2 + i;
  }

  nand(a: number, b: number): number {
    const s = this.nextSignal;
    this.elements.push({ op: NAND, ins: [a, b], cpu: new Uint8Array(0), cid: 0n, nOut: 1, firstOut: s });
    this.nextSignal++;
    return s;
  }

  not(a: number): number {
    return this.nand(a, a);
  }

  and(a: number, b: number): number {
    return this.not(this.nand(a, b));
  }

  or(a: number, b: number): number {
    return this.nand(this.not(a), this.not(b));
  }

  xor(a: number, b: number): number {
    const n1 = this.nand(a, b);
    const n2 = this.nand(a, n1);
    const n3 = this.nand(b, n1);
    return this.nand(n2, n3);
  }

  halfAdder(a: number, b: number): { sum: number; carry: number } {
    return { sum: this.xor(a, b), carry: this.and(a, b) };
  }

  fullAdder(a: number, b: number, cin: number): { sum: number; carry: number } {
    const s1 = this.xor(a, b);
    const sum = this.xor(s1, cin);
    const c1 = this.and(a, b);
    const c2 = this.and(cin, s1);
    const carry = this.or(c1, c2);
    return { sum, carry };
  }

  /**
   * Appends 2*signals.length NAND elements as two passes of NOT (so every requested
   * signal gets a fresh "NOT(NOT(x))" buffer), and returns the final nOut signals in the
   * same order as `signals`. The last elements appended, in order, are exactly these
   * buffered outputs — required by TAP-02's "outputs are the last nOut signals" rule,
   * since a raw signal may already be referenced by earlier gates and so can't itself
   * be relied on to be in final position.
   */
  bufferOutputs(signals: number[]): number[] {
    const ys = signals.map((s) => this.not(s));
    return ys.map((y) => this.not(y));
  }

  gateCount(): number {
    return this.elements.length;
  }

  build(): Uint8Array {
    return encode(this.elements);
  }
}
