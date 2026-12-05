import { describe, expect, it } from "vitest";
import vectors from "../../reference/TAPs/assets/tap-02/vectors.json" with { type: "json" };
import {
  beat,
  evalCombinational,
  hexToBytes,
  IllFormed,
  load,
  pack,
  unpack,
  type Circuit,
} from "../src/netlist.js";

const CPU_A = hexToBytes("0x00000000000000000000000000000000000000aa");

// The vectors fix a single REF resolver target for every vector: processor CPU_A, id 1,
// the "toggle" flip-flop circuit. See reference/TAPs/assets/tap-02/make_vectors.py.
const toggleEntry = vectors.valid.find((v) => v.name === "toggle")!;
const toggleCircuit: Circuit = load(hexToBytes(toggleEntry.netlist), toggleEntry.nIn, toggleEntry.nOut);

function resolve(cpu: Uint8Array, cid: bigint): Circuit | undefined {
  if (cid === 1n && cpu.length === CPU_A.length && cpu.every((b, i) => b === CPU_A[i])) {
    return toggleCircuit;
  }
  return undefined;
}

describe("TAP-02 netlist — ill-formed vectors", () => {
  for (const v of vectors.illFormed) {
    it(`rejects ${v.name}`, () => {
      expect(() => load(hexToBytes(v.netlist), v.nIn, v.nOut, resolve)).toThrow(IllFormed);
      try {
        load(hexToBytes(v.netlist), v.nIn, v.nOut, resolve);
      } catch (e) {
        expect((e as Error).message).toBe(v.reason);
      }
    });
  }
});

describe("TAP-02 netlist — valid vectors", () => {
  for (const v of vectors.valid) {
    it(`matches ${v.name}`, () => {
      const c = load(hexToBytes(v.netlist), v.nIn, v.nOut, resolve);
      expect(c.nState).toBe(v.nState);

      if ("truthTable" in v && v.truthTable) {
        for (const row of v.truthTable) {
          const inputs = unpack(hexToBytes(row.inputs), v.nIn);
          const outputs = evalCombinational(c, inputs);
          expect(pack(outputs)).toEqual(hexToBytes(row.outputs));
        }
      } else if ("beats" in v && v.beats) {
        let state = new Array(v.nState).fill(0);
        for (const row of v.beats) {
          expect(pack(state)).toEqual(hexToBytes(row.state));
          const inputs = unpack(hexToBytes(row.inputs), v.nIn);
          const { newState, outputs } = beat(c, state, inputs);
          expect(pack(outputs)).toEqual(hexToBytes(row.outputs));
          expect(pack(newState)).toEqual(hexToBytes(row.newState));
          state = newState;
        }
      } else {
        throw new Error(`vector ${(v as { name: string }).name} has neither truthTable nor beats`);
      }
    });
  }
});

describe("TAP-02 netlist — bit-packing edge cases", () => {
  const nandCircuit = load(hexToBytes(vectors.valid.find((v) => v.name === "nand")!.netlist), 2, 1);
  for (const c of vectors.packingEdgeCases.cases) {
    it(`packs ${c.case}`, () => {
      const inputs = unpack(hexToBytes(c.inputs), 2);
      const outputs = evalCombinational(nandCircuit, inputs);
      expect(pack(outputs)).toEqual(hexToBytes(c.outputs));
    });
  }
});
