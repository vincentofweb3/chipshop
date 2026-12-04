// Clearly-labeled sample data (CLAUDE.md §7 / orchestrator brief). Nothing
// here is presented as a live chain read -- every screen that uses this
// data shows a "sample data" ribbon. Swap for real chain/subgraph reads in
// Phase 2 once ChipShopMarket is deployed and has listings.
export const MOCK_MODE = true;

export interface MockShop {
  shopId: number;
  processorNumber: number;
  name: string;
  partNumber: string;
  policy: { pc: boolean; pa: boolean; pr: boolean };
}

export interface MockProduct {
  productId: number;
  shop: MockShop;
  title: string;
  description: string;
  fileName: string;
  fileSize: string;
  plainSha256: string;
  cipherSha256: string;
  storage: string;
  basePrice: number;
  coverLabel: string;
}

export const MOCK_SHOP: MockShop = {
  shopId: 7,
  processorNumber: 412,
  name: "Adaeze Studio",
  partNumber: "CHIP-412-0007",
  policy: { pc: true, pa: true, pr: false },
};

export const MOCK_PRODUCT: MockProduct = {
  productId: 42,
  shop: MOCK_SHOP,
  title: "Lagos UI Kit",
  description:
    "240 Figma components and 36 screens for fintech and commerce apps, designed for African markets: Naira formatting, low-bandwidth states, and local payment patterns.",
  fileName: "lagos-ui-kit.fig",
  fileSize: "38.2 MB",
  plainSha256: "9f2c3a7d1e4b8f0c6a2d5e9b1c4f7a3d8e0b6c2f4a9d1e7b3c5f8a0d2e6b4c9f",
  cipherSha256: "a41e0c7b2d9f5a3c8e1b4d6f0a2c5e9b7d3f1a8c4e0b6d2f9a5c3e7b1d8f4a0c",
  storage: "TapeRelay · encrypted",
  basePrice: 9,
  coverLabel: "PRODUCT COVER 1600×1000",
};
