import { describe, expect, it } from "vitest";
import { load, evalCombinational, pack, unpack } from "../src/netlist.js";
import { buildTemplate } from "../src/template.js";
import { packT1Outputs, t1Spec, unpackT1Inputs, type T1Inputs } from "../src/spec.js";

describe("T1 template", () => {
  const built = buildTemplate();
  const circuit = load(built.netlist, built.nIn, built.nOut);

  it("reports a sane gate count", () => {
    expect(circuit.nIn).toBe(8);
    expect(circuit.nOut).toBe(8);
    expect(circuit.nState).toBe(0);
    expect(built.gateCount).toBeGreaterThan(0);
    console.log(`T1 gate count: ${built.gateCount}`);
  });

  it("matches the spec for all 256 input rows", () => {
    for (let byte = 0; byte < 256; byte++) {
      const i: T1Inputs = unpackT1Inputs(byte);
      const expected = t1Spec(i);
      const expectedByte = packT1Outputs(expected);

      const inputs = unpack(Uint8Array.from([byte]), 8);
      const outputs = evalCombinational(circuit, inputs);
      const actualByte = pack(outputs)[0] ?? 0;

      expect(actualByte, `row ${byte} (${JSON.stringify(i)})`).toBe(expectedByte);
    }
  });
});
