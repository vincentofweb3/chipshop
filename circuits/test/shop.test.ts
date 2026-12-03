import { describe, expect, it } from "vitest";
import { evalCombinational, pack, unpack } from "../src/netlist.js";
import { buildTemplate } from "../src/template.js";
import { load } from "../src/netlist.js";
import { packT1Outputs, t1Spec, type T1Inputs } from "../src/spec.js";
import { bitsToPolicy, buildShopNetlist, loadShopCircuit, type ShopPolicy } from "../src/shop.js";

const PROCESSOR = Uint8Array.from(
  "0x1f09DAeFA827f02CBb40967cc91b259763760761"
    .slice(2)
    .match(/.{2}/g)!
    .map((h) => parseInt(h, 16)),
);
const TEMPLATE_ID = 1n;

describe("shop wrapper netlist", () => {
  const built = buildTemplate();
  const t1Circuit = load(built.netlist, built.nIn, built.nOut);

  it("is exactly 55 bytes for every policy", () => {
    for (let bits = 0; bits < 8; bits++) {
      const policy = bitsToPolicy(bits);
      const netlist = buildShopNetlist(PROCESSOR, TEMPLATE_ID, policy);
      expect(netlist.length).toBe(55);
      expect(netlist[0]).toBe(0x02);
    }
  });

  for (let bits = 0; bits < 8; bits++) {
    const policy: ShopPolicy = bitsToPolicy(bits);

    it(`matches the spec for policy ${bits} (pc=${policy.pc} pa=${policy.pa} pr=${policy.pr}) across all 32 buyer rows`, () => {
      const shopNetlist = buildShopNetlist(PROCESSOR, TEMPLATE_ID, policy);
      const shopCircuit = loadShopCircuit(shopNetlist, PROCESSOR, TEMPLATE_ID, t1Circuit);
      expect(shopCircuit.nIn).toBe(5);
      expect(shopCircuit.nOut).toBe(8);
      expect(shopCircuit.nState).toBe(0);

      for (let row = 0; row < 32; row++) {
        const u = (row & 0b11) as 0 | 1 | 2 | 3;
        const agent = ((row >> 2) & 1) === 1;
        const seats = ((row >> 3) & 0b11) as 0 | 1 | 2 | 3;
        const i: T1Inputs = { u, agent, seats, ...policy };
        const expected = t1Spec(i);
        const expectedByte = packT1Outputs(expected);

        const inputs = unpack(Uint8Array.from([row]), 5);
        const outputs = evalCombinational(shopCircuit, inputs);
        const actualByte = pack(outputs)[0] ?? 0;

        expect(actualByte, `policy ${bits} row ${row} (${JSON.stringify(i)})`).toBe(expectedByte);
      }
    });
  }
});
