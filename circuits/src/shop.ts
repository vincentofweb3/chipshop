// Shop wrapper netlist (CLAUDE.md §3.1): a single REF to T1, with the shop's policy
// burned in as constant inputs. nIn=5, nOut=8, 55 bytes:
//   0x02 | processor:20B | templateId:u64 | nIns=8 | nOuts=8 | ins=[2,3,4,5,6,pc,pa,pr]

import { encode, load, type Circuit, type Element, REF, type Resolver } from "./netlist.js";

export interface ShopPolicy {
  pc: boolean; // allow commercial
  pa: boolean; // allow AI-training
  pr: boolean; // allow redistribution
}

export function policyToBits(policy: ShopPolicy): number {
  return (policy.pc ? 1 : 0) | ((policy.pa ? 1 : 0) << 1) | ((policy.pr ? 1 : 0) << 2);
}

export function bitsToPolicy(bits: number): ShopPolicy {
  return { pc: (bits & 1) === 1, pa: ((bits >> 1) & 1) === 1, pr: ((bits >> 2) & 1) === 1 };
}

export function buildShopNetlist(processor: Uint8Array, templateId: bigint, policy: ShopPolicy): Uint8Array {
  if (processor.length !== 20) throw new Error("processor must be a 20-byte address");
  const ins = [2, 3, 4, 5, 6, policy.pc ? 1 : 0, policy.pa ? 1 : 0, policy.pr ? 1 : 0];
  const element: Element = { op: REF, ins, cpu: processor, cid: templateId, nOut: 8, firstOut: 0 };
  const netlist = encode([element]);
  if (netlist.length !== 55) throw new Error(`expected a 55-byte shop netlist, got ${netlist.length}`);
  return netlist;
}

/** Loads a shop netlist with a resolver that serves the given T1 circuit for (processor, templateId). */
export function loadShopCircuit(
  shopNetlist: Uint8Array,
  processor: Uint8Array,
  templateId: bigint,
  t1Circuit: Circuit,
): Circuit {
  const resolve: Resolver = (cpu, cid) => {
    if (cid === templateId && cpu.length === processor.length && cpu.every((byte, i) => byte === processor[i])) {
      return t1Circuit;
    }
    return undefined;
  };
  return load(shopNetlist, 5, 8, resolve);
}
