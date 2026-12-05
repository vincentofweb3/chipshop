import { describe, expect, it } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { signTypedData } from "viem/accounts";
import { keccak256, toBytes } from "viem";
import {
  registerShopTypedData,
  sponsorTypedData,
  verifyCreateShopSignature,
  verifyRegisterShopSignature,
  type RegisterShopMessage,
  type SponsorRequest,
} from "../src/routes/sponsor.js";

const MARKET = "0x3333333333333333333333333333333333333333" as const;

async function signCreateShop(
  privateKey: `0x${string}`,
  req: Omit<SponsorRequest, "signature">,
  marketAddress?: `0x${string}`,
) {
  const { domain, types, primaryType } = sponsorTypedData(marketAddress);
  return signTypedData({
    privateKey,
    domain,
    types,
    primaryType,
    message: { owner: req.owner, policy: req.policy, meta: req.meta, salt: req.salt },
  });
}

describe("verifyCreateShopSignature", () => {
  it("accepts a correctly signed CreateShop message", async () => {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = {
      owner: account.address,
      policy: 7,
      meta: "my shop",
      salt: ("0x" + "11".repeat(32)) as `0x${string}`,
    };
    const signature = await signCreateShop(pk, req);
    const ok = await verifyCreateShopSignature({ ...req, signature }, undefined);
    expect(ok).toBe(true);
  });

  it("rejects a signature from a different key", async () => {
    const pk = generatePrivateKey();
    const otherPk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = {
      owner: account.address,
      policy: 7,
      meta: "my shop",
      salt: ("0x" + "22".repeat(32)) as `0x${string}`,
    };
    const signature = await signCreateShop(otherPk, req);
    const ok = await verifyCreateShopSignature({ ...req, signature }, undefined);
    expect(ok).toBe(false);
  });

  it("rejects a tampered policy field (signature covers all of owner/policy/meta/salt)", async () => {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = {
      owner: account.address,
      policy: 1,
      meta: "my shop",
      salt: ("0x" + "33".repeat(32)) as `0x${string}`,
    };
    const signature = await signCreateShop(pk, req);
    const tampered = { ...req, policy: 7, signature };
    const ok = await verifyCreateShopSignature(tampered, undefined);
    expect(ok).toBe(false);
  });

  it("is bound to the market address in the EIP-712 domain", async () => {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = {
      owner: account.address,
      policy: 7,
      meta: "my shop",
      salt: ("0x" + "44".repeat(32)) as `0x${string}`,
    };
    const marketA = "0x1111111111111111111111111111111111111111" as const;
    const marketB = "0x2222222222222222222222222222222222222222" as const;
    const signature = await signCreateShop(pk, req, marketA);
    expect(await verifyCreateShopSignature({ ...req, signature }, marketA)).toBe(true);
    expect(await verifyCreateShopSignature({ ...req, signature }, marketB)).toBe(false);
  });
});

async function signRegisterShop(privateKey: `0x${string}`, req: Omit<RegisterShopMessage, "signature">, marketAddress: `0x${string}`) {
  const { domain, types, primaryType } = registerShopTypedData(marketAddress);
  const metaHash = keccak256(toBytes(req.meta));
  return signTypedData({
    privateKey,
    domain,
    types,
    primaryType,
    message: { shopId: req.shopId, owner: req.owner, metaHash, deadline: req.deadline },
  });
}

describe("verifyRegisterShopSignature", () => {
  it("accepts a correctly signed RegisterShop message, matching the deployed contract's own typehash", async () => {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = { shopId: 42n, owner: account.address, meta: "my shop", deadline: 9_999_999_999n };
    const signature = await signRegisterShop(pk, req, MARKET);
    expect(await verifyRegisterShopSignature({ ...req, signature }, MARKET)).toBe(true);
  });

  it("rejects a signature from a different key", async () => {
    const pk = generatePrivateKey();
    const otherPk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = { shopId: 42n, owner: account.address, meta: "my shop", deadline: 9_999_999_999n };
    const signature = await signRegisterShop(otherPk, req, MARKET);
    expect(await verifyRegisterShopSignature({ ...req, signature }, MARKET)).toBe(false);
  });

  it("rejects a tampered shopId (the whole point -- shopId is only known after mint)", async () => {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = { shopId: 42n, owner: account.address, meta: "my shop", deadline: 9_999_999_999n };
    const signature = await signRegisterShop(pk, req, MARKET);
    expect(await verifyRegisterShopSignature({ ...req, shopId: 43n, signature }, MARKET)).toBe(false);
  });

  it("is bound to the market address in the EIP-712 domain", async () => {
    const pk = generatePrivateKey();
    const account = privateKeyToAccount(pk);
    const req = { shopId: 42n, owner: account.address, meta: "my shop", deadline: 9_999_999_999n };
    const otherMarket = "0x4444444444444444444444444444444444444444" as const;
    const signature = await signRegisterShop(pk, req, MARKET);
    expect(await verifyRegisterShopSignature({ ...req, signature }, MARKET)).toBe(true);
    expect(await verifyRegisterShopSignature({ ...req, signature }, otherMarket)).toBe(false);
  });
});
