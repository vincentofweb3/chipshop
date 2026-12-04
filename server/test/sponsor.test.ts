import { describe, expect, it } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { signTypedData } from "viem/accounts";
import { sponsorTypedData, verifyCreateShopSignature, type SponsorRequest } from "../src/routes/sponsor.js";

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
