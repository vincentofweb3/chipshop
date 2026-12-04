// Plain-JS mirror of the T1 "ChipShop Standard License v1" spec (CLAUDE.md
// §3.1). Used client-side for the live quote preview on the Product and
// Sell pages. The authoritative evaluation is the on-chain `eval()` call on
// the shop's circuit -- this is only a UI preview until the market
// contract exists, and every screen that uses it says so.

export const MULT = [1, 2, 3, 5, 8, 12, 20, 40] as const;
const TIER_BASE = [0, 2, 3, 4] as const; // personal, commercial, AI-training, redistribution

export type UseTier = 0 | 1 | 2 | 3;
export type Seats = 0 | 1 | 2 | 3;

export interface ShopPolicy {
  pc: boolean; // allow commercial
  pa: boolean; // allow AI-training
  pr: boolean; // allow redistribution
}

export interface LicenseResult {
  allowed: boolean;
  multCode: number; // 0-7
  mult: number;
  rCommercial: boolean;
  rAITraining: boolean;
  rRedistribute: boolean;
  rAttribution: boolean;
  inByte: number; // the 5 low bits the market would pass to eval(): U(0-1) A(2) S(3-4)
  outByte: number; // the 8-bit template output
}

export function allowedForUse(use: UseTier, policy: ShopPolicy): boolean {
  if (use === 0) return true; // personal is always included
  if (use === 1) return policy.pc;
  if (use === 2) return policy.pa;
  return policy.pr;
}

export function evaluateLicense(use: UseTier, seats: Seats, isAgent: boolean, policy: ShopPolicy): LicenseResult {
  const allowed = allowedForUse(use, policy) && !(use === 0 && isAgent);
  const multCode = TIER_BASE[use] + seats;
  const mult = MULT[multCode];
  const rCommercial = allowed && (use === 1 || use === 3);
  const rAITraining = allowed && use === 2;
  const rRedistribute = allowed && use === 3;
  const rAttribution = allowed && use === 3;
  const inByte = use | (isAgent ? 1 << 2 : 0) | (seats << 3);
  const outByte =
    (allowed ? 1 : 0) |
    (multCode << 1) |
    (rCommercial ? 1 << 4 : 0) |
    (rAITraining ? 1 << 5 : 0) |
    (rRedistribute ? 1 << 6 : 0) |
    (rAttribution ? 1 << 7 : 0);
  return { allowed, multCode, mult, rCommercial, rAITraining, rRedistribute, rAttribution, inByte, outByte };
}

export function hex2(n: number): string {
  return n.toString(16).padStart(2, "0").toUpperCase();
}

/**
 * Builds the shop wrapper netlist preview (CLAUDE.md §3.1):
 *   0x02 | processor:20B | templateId:u64 | nIns=8 | nOuts=8 | ins=[2,3,4,5,6,pc,pa,pr]
 * ins are each a u24 signal index -- 2..6 are the real inputs, the last
 * three are the constant signal (0 or 1) that burns the policy in.
 * Returns the raw bytes plus a grouped hex string for display, with the
 * byte offset range of the 3 policy constants so the UI can highlight them.
 */
export interface ShopNetlistPreview {
  bytes: Uint8Array;
  totalBytes: number;
  groupedHex: string;
  policyHexGroup: string;
  processorPending: boolean;
  templatePending: boolean;
}

function u64be(n: bigint): Uint8Array {
  const out = new Uint8Array(8);
  for (let i = 7; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

function u24be(n: number): Uint8Array {
  return new Uint8Array([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
}

export function buildShopNetlistPreview(
  processorAddress: string | null,
  templateId: bigint | null,
  policy: ShopPolicy,
): ShopNetlistPreview {
  const processorPending = !processorAddress;
  const templatePending = templateId === null || templateId === undefined;

  const processorBytes = processorPending
    ? new Uint8Array(20)
    : hexToBytes(processorAddress as string, 20);
  const templateBytes = u64be(templatePending ? 0n : (templateId as bigint));

  const ins = [2, 3, 4, 5, 6, policy.pc ? 1 : 0, policy.pa ? 1 : 0, policy.pr ? 1 : 0];
  const insBytes = ins.flatMap((v) => Array.from(u24be(v)));

  const bytes = new Uint8Array(1 + 20 + 8 + 1 + 1 + 24);
  let o = 0;
  bytes[o++] = 0x02;
  bytes.set(processorBytes, o);
  o += 20;
  bytes.set(templateBytes, o);
  o += 8;
  bytes[o++] = 0x08;
  bytes[o++] = 0x08;
  bytes.set(Uint8Array.from(insBytes), o);

  const insHexGroups = ins.map((v) => u24be(v).reduce((s, b) => s + b.toString(16).padStart(2, "0"), ""));
  const policyHexGroup = insHexGroups.slice(5).join(" ").toUpperCase();
  const groupedHex = [
    "02",
    processorPending ? "pending…" : shortHexBytes(processorBytes),
    templatePending ? "pending…" : templateBytes.reduce((s, b) => s + b.toString(16).padStart(2, "0"), ""),
    "08",
    "08",
    insHexGroups.slice(0, 5).join(" "),
    policyHexGroup,
  ]
    .join(" · ")
    .toUpperCase()
    .replace("PENDING…", "pending…".toUpperCase());

  return {
    bytes,
    totalBytes: bytes.length,
    groupedHex,
    policyHexGroup,
    processorPending,
    templatePending,
  };
}

function hexToBytes(hex: string, expectedLen?: number): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  if (expectedLen && out.length !== expectedLen) {
    const padded = new Uint8Array(expectedLen);
    padded.set(out.slice(0, expectedLen));
    return padded;
  }
  return out;
}

function shortHexBytes(bytes: Uint8Array): string {
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 4)}…${hex.slice(-4)}`;
}
