// Single source of truth for on-chain values (CLAUDE.md §0.9).
// Never hard-code an address in a component -- read it from here.
// A `null` value means "not deployed yet" and must render as "pending
// deploy" in muted text, never as a placeholder address.
import deploymentsJson from "../../../deployments/xlayer.json";

export interface Deployments {
  chainId: number;
  explorer: string;
  usdt0: string;
  tapeout: {
    factory: string;
    opener: string;
    siteRegistry: string;
    domainBinding: string;
    tapeSendHub: string;
  };
  chipshop: {
    processor: {
      circuits: string;
      transistors: string;
      number: number;
      name: string;
      tx: string | null;
      provisional: boolean;
    };
    templateT1: { id: string | null; gateCount: number | null; netlistSha256: string | null; tx: unknown };
    hq: { id: string | null; container: string | null; dewebName: string | null; gatewayUrl: string | null; tx: unknown };
    market: { address: string | null; deployBlock: number | null; verifiedOnOklink: boolean; tx: string | null };
    treasury: string | null;
    deliveryX25519Pub: string | null;
  };
  exampleShops: unknown[];
  exampleProducts: unknown[];
  exampleReceipts: { receiptId: string; productId: string; userInputs: number; paid: string; status: string; buyTx?: string; deliverTx?: string; note?: string }[];
  decisions: { paymentPath: string; storagePath: string | null; refOnlyNetlistAccepted: boolean };
}

export const DEPLOYMENTS: Deployments = deploymentsJson as Deployments;

export function shortenAddress(addr: string | null | undefined, lead = 6, tail = 4): string {
  if (!addr) return "";
  if (addr.length <= lead + tail + 2) return addr;
  return `${addr.slice(0, lead)}…${addr.slice(-tail)}`;
}

export function oklinkAddressUrl(addr: string): string {
  return `${DEPLOYMENTS.explorer}/address/${addr}`;
}

export function oklinkTxUrl(tx: string): string {
  return `${DEPLOYMENTS.explorer}/tx/${tx}`;
}

/** True when a required on-chain value hasn't been deployed/recorded yet. */
export function isPending(value: unknown): boolean {
  return value === null || value === undefined;
}
