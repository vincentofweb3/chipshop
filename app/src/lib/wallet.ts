// Plain injected EIP-1193 wallet access (CLAUDE.md §7): no wagmi/RainbowKit,
// to keep the DeWEB bundle small. "Try without a wallet" always works --
// connecting is optional and only needed to sign a purchase or sponsor a mint.
import { useCallback, useEffect, useState } from "react";

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window {
    okxwallet?: Eip1193Provider;
    ethereum?: Eip1193Provider;
  }
}

export function getProvider(): Eip1193Provider | undefined {
  if (typeof window === "undefined") return undefined;
  return window.okxwallet ?? window.ethereum;
}

export const X_LAYER_CHAIN_ID = 196;
export const X_LAYER_CHAIN_ID_HEX = "0xc4";

export interface WalletState {
  address: string | null;
  chainId: number | null;
  connecting: boolean;
  error: string | null;
  hasProvider: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchToXLayer: () => Promise<void>;
  signMessage: (message: string) => Promise<string>;
  signTypedData: (data: unknown) => Promise<string>;
  sendTransaction: (tx: { to: string; data: string; value?: bigint }) => Promise<string>;
}

// Injected EIP-1193 providers have no real "disconnect" RPC -- the extension
// still remembers the grant. This flag is our own app's memory that the user
// chose to disconnect, so the mount effect below doesn't silently
// reconnect from eth_accounts on the very next render/reload.
const DISCONNECTED_KEY = "chipshop:wallet-disconnected";

function toHexUtf8(message: string): string {
  const bytes = new TextEncoder().encode(message);
  return `0x${Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function useWallet(): WalletState {
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const provider = getProvider();

  useEffect(() => {
    if (!provider) return;
    if (localStorage.getItem(DISCONNECTED_KEY) !== "1") {
      provider
        .request({ method: "eth_accounts" })
        .then((accounts) => {
          const list = accounts as string[];
          if (list?.length) setAddress(list[0]);
        })
        .catch(() => {});
    }
    provider
      .request({ method: "eth_chainId" })
      .then((id) => setChainId(parseInt(id as string, 16)))
      .catch(() => {});

    const onAccounts = (...args: unknown[]) => {
      const accounts = args[0] as string[];
      // The extension still remembers the grant after our own disconnect() and
      // can re-fire this event on its own (tab focus, other dapp activity, etc).
      // Ignore that while the user has explicitly disconnected; connect() clears
      // the flag, so a real reconnect still works normally.
      if (accounts?.length && localStorage.getItem(DISCONNECTED_KEY) === "1") return;
      setAddress(accounts?.[0] ?? null);
    };
    const onChain = (...args: unknown[]) => {
      const id = args[0] as string;
      setChainId(parseInt(id, 16));
    };
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    return () => {
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = useCallback(async () => {
    if (!provider) {
      setError("No wallet found. Install OKX Wallet or any injected EIP-1193 wallet.");
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
      localStorage.removeItem(DISCONNECTED_KEY);
      setAddress(accounts[0] ?? null);
      const id = (await provider.request({ method: "eth_chainId" })) as string;
      setChainId(parseInt(id, 16));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect wallet.");
    } finally {
      setConnecting(false);
    }
  }, [provider]);

  const disconnect = useCallback(() => {
    localStorage.setItem(DISCONNECTED_KEY, "1");
    setAddress(null);
    setChainId(null);
    setError(null);
  }, []);

  const switchToXLayer = useCallback(async () => {
    if (!provider) return;
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: X_LAYER_CHAIN_ID_HEX }],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch network.");
    }
  }, [provider]);

  const signMessage = useCallback(
    async (message: string): Promise<string> => {
      if (!provider) throw new Error("No wallet found.");
      if (!address) throw new Error("Connect a wallet first.");
      const sig = await provider.request({ method: "personal_sign", params: [toHexUtf8(message), address] });
      return sig as string;
    },
    [provider, address],
  );

  const signTypedData = useCallback(
    async (data: unknown): Promise<string> => {
      if (!provider) throw new Error("No wallet found.");
      if (!address) throw new Error("Connect a wallet first.");
      const sig = await provider.request({ method: "eth_signTypedData_v4", params: [address, JSON.stringify(data)] });
      return sig as string;
    },
    [provider, address],
  );

  const sendTransaction = useCallback(
    async (tx: { to: string; data: string; value?: bigint }): Promise<string> => {
      if (!provider) throw new Error("No wallet found.");
      if (!address) throw new Error("Connect a wallet first.");
      const hash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: address, to: tx.to, data: tx.data, value: tx.value ? `0x${tx.value.toString(16)}` : undefined }],
      });
      return hash as string;
    },
    [provider, address],
  );

  return {
    address,
    chainId,
    connecting,
    error,
    hasProvider: !!provider,
    connect,
    disconnect,
    switchToXLayer,
    signMessage,
    signTypedData,
    sendTransaction,
  };
}
