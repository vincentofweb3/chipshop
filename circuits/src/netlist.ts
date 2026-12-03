// TAP-02 "Circuit Netlist Format and Evaluation Semantics" — TypeScript port of
// reference/TAPs/assets/tap-02/reference.py (MIT). Pure functions, no on-chain calls.

export const NAND = 0x00;
export const LATCH = 0x01;
export const REF = 0x02;

export const MAX_SIGNALS = 1 << 24;
export const MAX_PINS = 1 << 16;
export const MAX_GATES = 2 ** 32 - 1;

export class IllFormed extends Error {}

export interface Element {
  op: number;
  ins: number[]; // NAND: [a, b]; LATCH: [d]; REF: ins
  cpu: Uint8Array; // REF only, 20 bytes
  cid: bigint; // REF only, circuit id
  nOut: number;
  firstOut: number; // index of the first signal this element produces
}

export interface Circuit {
  nIn: number;
  nOut: number;
  elements: Element[];
  nSignals: number;
  subs: Map<string, Circuit>; // key = `${cpuHex}:${cid}`, for REF
  nState: number;
  nGates: number;
  stateBase: number[];
}

export type Resolver = (cpu: Uint8Array, cid: bigint) => Circuit | undefined;

function subKey(cpu: Uint8Array, cid: bigint): string {
  return `${bytesToHex(cpu)}:${cid.toString()}`;
}

export function bytesToHex(b: Uint8Array): string {
  return Array.from(b)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

export function decode(data: Uint8Array, nIn: number): Element[] {
  let p = 0;
  let nxt = 2 + nIn;
  const els: Element[] = [];

  const take = (k: number): Uint8Array => {
    if (p + k > data.length) {
      throw new IllFormed(`truncated record at byte ${p}`);
    }
    const b = data.subarray(p, p + k);
    p += k;
    return b;
  };

  const u24 = (): number => {
    const b = take(3);
    return (b[0] << 16) | (b[1] << 8) | b[2];
  };

  while (p < data.length) {
    const op = take(1)[0];
    let e: Element;
    if (op === NAND) {
      e = { op: NAND, ins: [u24(), u24()], cpu: new Uint8Array(0), cid: 0n, nOut: 1, firstOut: 0 };
    } else if (op === LATCH) {
      e = { op: LATCH, ins: [u24()], cpu: new Uint8Array(0), cid: 0n, nOut: 1, firstOut: 0 };
    } else if (op === REF) {
      const cpu = take(20);
      const cidBytes = take(8);
      let cid = 0n;
      for (const byte of cidBytes) cid = (cid << 8n) | BigInt(byte);
      const nIns = take(1)[0];
      const nOuts = take(1)[0];
      const ins: number[] = [];
      for (let i = 0; i < nIns; i++) ins.push(u24());
      e = { op: REF, ins, cpu, cid, nOut: nOuts, firstOut: 0 };
    } else {
      throw new IllFormed(`unknown opcode 0x${op.toString(16).padStart(2, "0")} at byte ${p - 1}`);
    }
    e.firstOut = nxt;
    nxt += e.nOut;
    els.push(e);
  }
  return els;
}

export function encode(els: Element[]): Uint8Array {
  const out: number[] = [];
  const pushU24 = (n: number) => {
    out.push((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
  };
  for (const e of els) {
    out.push(e.op);
    if (e.op === REF) {
      out.push(...e.cpu);
      const cidBytes: number[] = [];
      let cid = e.cid;
      for (let i = 0; i < 8; i++) {
        cidBytes.unshift(Number(cid & 0xffn));
        cid >>= 8n;
      }
      out.push(...cidBytes);
      out.push(e.ins.length, e.nOut);
    }
    for (const s of e.ins) pushU24(s);
  }
  return Uint8Array.from(out);
}

export function load(data: Uint8Array, nIn: number, nOut: number, resolve?: Resolver): Circuit {
  const els = decode(data, nIn);
  const nSig = 2 + nIn + els.reduce((acc, e) => acc + e.nOut, 0);
  if (nSig > MAX_SIGNALS) throw new IllFormed("more than 2^24 signals");
  if (!(nIn >= 0 && nIn <= MAX_PINS && nOut >= 1 && nOut <= MAX_PINS)) {
    throw new IllFormed("nIn/nOut out of range");
  }
  if (nSig - 2 - nIn < nOut) throw new IllFormed("too few signals for outputs");

  const c: Circuit = {
    nIn,
    nOut,
    elements: els,
    nSignals: nSig,
    subs: new Map(),
    nState: 0,
    nGates: 0,
    stateBase: [],
  };

  for (const e of els) {
    for (const s of e.ins) {
      const limit = e.op === LATCH ? nSig : e.firstOut;
      if (s >= limit) {
        throw new IllFormed(`signal ${s} referenced by element at ${e.firstOut} is not available`);
      }
    }
    c.stateBase.push(c.nState);
    if (e.op === LATCH) {
      c.nState += 1;
    } else if (e.op === REF) {
      if (!resolve) throw new IllFormed("REF without a resolver");
      const sub = resolve(e.cpu, e.cid);
      if (!sub) throw new IllFormed("REF target is not a circuit of a registered processor");
      if (sub.nIn !== e.ins.length || sub.nOut !== e.nOut) {
        throw new IllFormed("REF arity does not match the target circuit");
      }
      if (sub.nState > MAX_SIGNALS) throw new IllFormed("REF size");
      c.subs.set(subKey(e.cpu, e.cid), sub);
      c.nState += sub.nState;
      c.nGates += sub.nGates;
    }
  }
  c.nGates += els.filter((e) => e.op !== REF).length;
  if (c.nState > MAX_SIGNALS || c.nGates > MAX_GATES) throw new IllFormed("size overflow");
  return c;
}

export function beat(c: Circuit, state: number[], inputs: number[]): { newState: number[]; outputs: number[] } {
  if (state.length !== c.nState) throw new Error("state length mismatch");
  if (inputs.length !== c.nIn) throw new Error("inputs length mismatch");

  const a: number[] = [0, 1, ...inputs];
  const newState = state.slice();

  for (let i = 0; i < c.elements.length; i++) {
    const e = c.elements[i];
    const base = c.stateBase[i];
    if (e.op === NAND) {
      a.push(1 - (a[e.ins[0]] & a[e.ins[1]]));
    } else if (e.op === LATCH) {
      a.push(state[base]);
    } else {
      const sub = c.subs.get(subKey(e.cpu, e.cid))!;
      const subState = state.slice(base, base + sub.nState);
      const subInputs = e.ins.map((s) => a[s]);
      const { newState: ns, outputs } = beat(sub, subState, subInputs);
      for (let k = 0; k < ns.length; k++) newState[base + k] = ns[k];
      a.push(...outputs);
    }
  }
  for (let i = 0; i < c.elements.length; i++) {
    const e = c.elements[i];
    const base = c.stateBase[i];
    if (e.op === LATCH) {
      newState[base] = a[e.ins[0]];
    }
  }
  return { newState, outputs: a.slice(a.length - c.nOut) };
}

export function evalCombinational(c: Circuit, inputs: number[]): number[] {
  if (c.nState !== 0) throw new Error("has latch: use beat/step");
  const { outputs } = beat(c, [], inputs);
  return outputs;
}

export function pack(bits: number[]): Uint8Array {
  const out = new Uint8Array((bits.length + 7) >> 3);
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) out[i >> 3] |= 1 << (i & 7);
  }
  return out;
}

export function unpack(data: Uint8Array, n: number): number[] {
  const bits: number[] = [];
  for (let i = 0; i < n; i++) {
    const byteIdx = i >> 3;
    bits.push(byteIdx < data.length ? (data[byteIdx] >> (i & 7)) & 1 : 0);
  }
  return bits;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error("odd-length hex string");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHexPrefixed(b: Uint8Array): string {
  return `0x${bytesToHex(b)}`;
}

export function u24(n: number): number[] {
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export function nandGate(a: number, b: number): number[] {
  return [NAND, ...u24(a), ...u24(b)];
}

export function latchGate(d: number): number[] {
  return [LATCH, ...u24(d)];
}
