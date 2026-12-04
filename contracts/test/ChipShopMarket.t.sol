// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {ChipShopMarket} from "../src/ChipShopMarket.sol";
import {ICircuits, ITransistors} from "../src/interfaces/ITapeOut.sol";
import {IUSDT0} from "../src/interfaces/IUSDT0.sol";

/// @dev Fork tests against real X Layer mainnet state (CLAUDE.md §0.1). `setUp` does a real
/// mint + two rounds of real `tapeout()` against the OrderGuard processor (provisional
/// processor, see deployments/xlayer.json) to create T1 and all 8 shop-policy wrappers, then
/// deploys ChipShopMarket against that real templateId. Fees are always read live, never
/// hardcoded (CLAUDE.md §0.3).
contract ChipShopMarketTest is Test {
    // OrderGuard (processor #30), per deployments/xlayer.json `chipshop.processor` (provisional).
    address constant PROCESSOR = 0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355;
    address constant TRANSISTORS = 0x8e71FC45ff47E5a7bA1ad2960793ebAdD2739D9e;
    address constant USDT0 = 0x779Ded0c9e1022225f8E0630b35a9b54bE713736;

    // T1 "ChipShop Standard License v1" netlist, 92 NAND gates, nIn=8/nOut=8 — deterministic
    // output of circuits/src/template.ts's buildTemplate(), printed via tsx per the task brief.
    bytes constant T1_NETLIST =
        hex"0000000200000200000003000003000000040000040000000a00000b0000000d00000d0000000200000b0000000f00000f0000000a0000030000001100001100000002000003000000130000130000000e00000c0000001500001500000010000007000000170000170000001200000800000019000019000000140000090000001b00001b00000016000016000000180000180000001d00001e0000001a00001a0000001c00001c000000200000210000001f00001f000000220000220000002300002400000002000002000000030000030000002600002700000002000002000000020000030000000200002a0000000300002a0000002b00002c000000290000280000002e00002e0000002d000028000000300000300000002f0000050000002f00003200000005000032000000330000340000002f000005000000360000360000003100000600000031000038000000060000380000003900003a0000003b0000370000003b00003c0000003700003c0000003d00003e00000031000006000000400000400000003700003b000000420000420000004100004100000043000043000000440000450000001400004600000014000047000000460000470000004800004900000010000010000000140000140000004b00004c0000002500004d0000004e00004e00000025000012000000500000500000002500001400000052000052000000250000140000005400005400000025000025000000350000350000003f00003f0000004a00004a0000004f00004f000000510000510000005300005300000055000055000000560000560000005700005700000058000058000000590000590000005a00005a0000005b00005b0000005c00005c0000005d00005d";

    ICircuits circuits = ICircuits(PROCESSOR);
    ITransistors transistors = ITransistors(TRANSISTORS);
    IUSDT0 usdt0 = IUSDT0(USDT0);

    ChipShopMarket market;

    address seller = makeAddr("seller");
    address treasury = makeAddr("treasury");
    address relayer = makeAddr("relayer");
    address deliverer = makeAddr("deliverer");
    address owner = makeAddr("owner");

    uint256 buyerPk = 0xB0B;
    address buyer;
    uint256 buyer2Pk = 0xB0B2;
    address buyer2;

    uint256 templateId;
    // Indexed by policy bits: bit0=PC, bit1=PA, bit2=PR (shop.ts's policyToBits).
    uint256[8] shopIds;
    uint256[8] productIds;

    uint96 constant BASE_PRICE = 1_000_000; // 1.00 USD₮0 (6 decimals)

    function setUp() public {
        vm.createSelectFork("https://rpc.xlayer.tech");
        buyer = vm.addr(buyerPk);
        buyer2 = vm.addr(buyer2Pk);

        vm.deal(seller, 10 ether);

        // Mint 92 NAND, read fees live (CLAUDE.md §0.3).
        vm.startPrank(seller);
        uint256 mintFee = transistors.protocolFee() + transistors.mintPrice() * 92;
        transistors.mint{value: mintFee}(transistors.NAND(), 92);

        uint256 tapeoutFee = circuits.TAPEOUT_FEE();
        templateId = circuits.tapeout{value: tapeoutFee}(T1_NETLIST, 8, 8);

        (uint32 tNIn, uint32 tNOut, uint32 tNState, uint32 tGates) = circuits.circuitInfo(templateId);
        require(tNIn == 8 && tNOut == 8 && tNState == 0 && tGates == 92, "T1 tapeout sanity failed");

        for (uint256 polBits = 0; polBits < 8; polBits++) {
            bool pc = (polBits & 1) != 0;
            bool pa = (polBits & 2) != 0;
            bool pr = (polBits & 4) != 0;
            bytes memory shopNetlist = _buildShopNetlist(templateId, PROCESSOR, pc, pa, pr);
            uint256 shopId = circuits.tapeout{value: tapeoutFee}(shopNetlist, 5, 8);
            shopIds[polBits] = shopId;
        }
        vm.stopPrank();

        market = new ChipShopMarket(PROCESSOR, templateId, USDT0, treasury, relayer, deliverer, owner);

        vm.startPrank(seller);
        for (uint256 polBits = 0; polBits < 8; polBits++) {
            market.registerShop(shopIds[polBits], "shop meta");
            productIds[polBits] = market.listProduct(
                shopIds[polBits], BASE_PRICE, bytes32(uint256(1)), bytes32(uint256(2)), "cipherRef", "", "product meta"
            );
        }
        vm.stopPrank();
    }

    // ---------------------------------------------------------------------
    // Fixture helpers
    // ---------------------------------------------------------------------

    function _buildShopNetlist(uint256 tid, address processorAddr, bool pc, bool pa, bool pr)
        internal
        pure
        returns (bytes memory)
    {
        return abi.encodePacked(
            bytes1(0x02),
            processorAddr,
            uint64(tid),
            uint8(8),
            uint8(8),
            uint24(2),
            uint24(3),
            uint24(4),
            uint24(5),
            uint24(6),
            uint24(pc ? 1 : 0),
            uint24(pa ? 1 : 0),
            uint24(pr ? 1 : 0)
        );
    }

    function _signAuthorization(
        uint256 pk,
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce
    ) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 typehash = keccak256(
            "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
        );
        bytes32 structHash = keccak256(abi.encode(typehash, from, to, value, validAfter, validBefore, nonce));
        bytes32 domainSeparator = usdt0.DOMAIN_SEPARATOR();
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (v, r, s) = vm.sign(pk, digest);
    }

    function _buyWithAuth(uint256 productId, uint8 userInputs, bytes32 buyerKey, uint256 pk, bytes32 salt)
        internal
        returns (uint256 receiptId, uint256 price)
    {
        address from = vm.addr(pk);
        (, price,) = market.quote(productId, userInputs);
        deal(USDT0, from, price);
        bytes32 nonce = keccak256(abi.encode(address(market), productId, userInputs, buyerKey, salt));
        uint256 validAfter = 0;
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = _signAuthorization(pk, from, address(market), price, validAfter, validBefore, nonce);
        receiptId = market.buyWithAuthorization(
            productId, userInputs, buyerKey, from, price, validAfter, validBefore, salt, v, r, s
        );
    }

    // T1 spec, ported from circuits/src/spec.ts, for the exhaustive quote test.
    function _specOutputs(uint8 u, bool a, uint8 seats, bool pc, bool pa, bool pr) internal pure returns (uint8) {
        bool allowed = (u == 0 && !a) || (u == 1 && pc) || (u == 2 && pa) || (u == 3 && pr);
        uint8[4] memory tierBase = [0, 2, 3, 4];
        uint8 m = tierBase[u] + seats;
        bool rCommercial = allowed && (u == 1 || u == 3);
        bool rAITraining = allowed && u == 2;
        bool rRedistribute = allowed && u == 3;
        bool rAttribution = allowed && u == 3;
        uint8 out = (allowed ? 1 : 0) | (m << 1) | (rCommercial ? 1 << 4 : 0) | (rAITraining ? 1 << 5 : 0)
            | (rRedistribute ? 1 << 6 : 0) | (rAttribution ? 1 << 7 : 0);
        return out;
    }

    function _mult(uint8 code) internal pure returns (uint16) {
        uint16[8] memory m = [uint16(1), 2, 3, 5, 8, 12, 20, 40];
        return m[code];
    }

    // =====================================================================
    // 1. quote() matches the spec, for every one of the 8 shop policies.
    // =====================================================================

    function test_Quote_MatchesSpec_AllPolicies() public {
        for (uint256 polBits = 0; polBits < 8; polBits++) {
            bool pc = (polBits & 1) != 0;
            bool pa = (polBits & 2) != 0;
            bool pr = (polBits & 4) != 0;
            uint256 productId = productIds[polBits];

            for (uint8 u = 0; u < 4; u++) {
                for (uint8 a01 = 0; a01 < 2; a01++) {
                    for (uint8 seats = 0; seats < 4; seats++) {
                        bool a = a01 == 1;
                        uint8 userInputs = u | (a01 << 2) | (seats << 3);
                        uint8 expectedOut = _specOutputs(u, a, seats, pc, pa, pr);
                        bool expectedAllowed = (expectedOut & 1) == 1;

                        (bool allowed, uint256 price, uint8 outputs) = market.quote(productId, userInputs);

                        assertEq(outputs, expectedOut, "outputs mismatch");
                        assertEq(allowed, expectedAllowed, "allowed mismatch");
                        if (expectedAllowed) {
                            uint8 code = (expectedOut >> 1) & 7;
                            assertEq(price, uint256(BASE_PRICE) * _mult(code), "price mismatch");
                        } else {
                            assertEq(price, 0, "price should be 0 when disallowed");
                        }
                    }
                }
            }
        }
    }

    // =====================================================================
    // 2. Netlist parser rejects every malformed variant (via vm.mockCall on the real
    //    processor address, isolating the parser from the processor's own REF-validity rules).
    // =====================================================================

    function _mockGoodNetlist(uint256 fakeShopId) internal returns (bytes memory nl) {
        nl = _buildShopNetlist(templateId, PROCESSOR, true, true, true);
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));
        vm.mockCall(
            PROCESSOR,
            abi.encodeWithSelector(ICircuits.circuitInfo.selector, fakeShopId),
            abi.encode(uint32(5), uint32(8), uint32(0), uint32(100))
        );
        vm.mockCall(
            PROCESSOR, abi.encodeWithSelector(ICircuits.ownerOf.selector, fakeShopId), abi.encode(seller)
        );
    }

    function test_RegisterShop_Rejects_WrongLength() public {
        uint256 fakeShopId = 9001;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        bytes memory bad = new bytes(nl.length - 1);
        for (uint256 i = 0; i < bad.length; i++) bad[i] = nl[i];
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(bad));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: wrong length"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_WrongByte0() public {
        uint256 fakeShopId = 9002;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        nl[0] = 0x00; // NAND opcode instead of REF
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: not a REF element"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_WrongCpu() public {
        uint256 fakeShopId = 9003;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        // Overwrite the cpu field (bytes 1..21) with a different address.
        bytes20 badCpu = bytes20(address(0xdEaD));
        for (uint256 i = 0; i < 20; i++) nl[1 + i] = badCpu[i];
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: wrong cpu"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_WrongTemplateId() public {
        uint256 fakeShopId = 9004;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        bytes8 badId = bytes8(uint64(templateId + 12345));
        for (uint256 i = 0; i < 8; i++) nl[21 + i] = badId[i];
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: wrong template id"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_WrongArity() public {
        uint256 fakeShopId = 9005;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        nl[29] = 0x07; // nIns=7 instead of 8
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: wrong arity"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_WrongWiring() public {
        uint256 fakeShopId = 9006;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        // ins[0] should be signal 2 (u24 at offset 31..34); corrupt it to signal 3.
        nl[34] = 0x03;
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: wrong wiring"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_NonBooleanPolicyBit() public {
        uint256 fakeShopId = 9007;
        bytes memory nl = _mockGoodNetlist(fakeShopId);
        // ins[5] (PC) is the u24 at offset 31+15=46..49; set it to signal 2 (a real input, not
        // a constant) instead of 0 or 1 — a smuggled backdoor letting the buyer control PC.
        nl[48] = 0x02;
        vm.mockCall(PROCESSOR, abi.encodeWithSelector(ICircuits.netlist.selector, fakeShopId), abi.encode(nl));

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: policy bits not boolean"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Rejects_WrongCircuitInfo() public {
        uint256 fakeShopId = 9008;
        _mockGoodNetlist(fakeShopId);
        // Netlist bytes are fine, but circuitInfo disagrees (nIn=6 instead of 5).
        vm.mockCall(
            PROCESSOR,
            abi.encodeWithSelector(ICircuits.circuitInfo.selector, fakeShopId),
            abi.encode(uint32(6), uint32(8), uint32(0), uint32(100))
        );

        vm.prank(seller);
        vm.expectRevert(bytes("netlist: wrong circuitInfo"));
        market.registerShop(fakeShopId, "meta");
    }

    function test_RegisterShop_Accepts_GoodNetlist() public {
        uint256 fakeShopId = 9009;
        _mockGoodNetlist(fakeShopId);
        vm.prank(seller);
        market.registerShop(fakeShopId, "meta");
        (bool registered, uint8 policy) = market.shops(fakeShopId);
        assertTrue(registered);
        assertEq(policy, 7); // pc|pa|pr all true
    }

    // =====================================================================
    // 3. EIP-3009 authorization path, including a front-run attempt.
    // =====================================================================

    function test_BuyWithAuthorization_HappyPath() public {
        uint256 productId = productIds[7]; // all policies allowed
        uint8 userInputs = 1; // u=1 commercial, a=0, seats=0
        bytes32 buyerKey = keccak256("buyer-x25519-pub");
        (uint256 receiptId, uint256 price) = _buyWithAuth(productId, userInputs, buyerKey, buyerPk, bytes32(uint256(1)));

        (uint256 rProductId, address rBuyer,,, uint96 rPaid,, uint8 rStatus, bytes32 rBuyerKey) = market.receipts(receiptId);
        assertEq(rProductId, productId);
        assertEq(rBuyer, buyer);
        assertEq(rPaid, price);
        assertEq(rStatus, 1); // escrow
        assertEq(rBuyerKey, buyerKey);
        assertEq(usdt0.balanceOf(address(market)), price);
    }

    function test_BuyWithAuthorization_FrontRun_ChangedProductIdReverts() public {
        uint256 productA = productIds[7];
        uint256 productB = productIds[0]; // a different product, different shop
        uint8 userInputs = 1;
        bytes32 buyerKey = keccak256("buyer-x25519-pub");
        bytes32 salt = bytes32(uint256(42));

        (, uint256 priceA,) = market.quote(productA, userInputs);
        deal(USDT0, buyer, priceA);

        // Buyer signs intending to buy productA.
        bytes32 nonceForA = keccak256(abi.encode(address(market), productA, userInputs, buyerKey, salt));
        uint256 validAfter = 0;
        uint256 validBefore = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) =
            _signAuthorization(buyerPk, buyer, address(market), priceA, validAfter, validBefore, nonceForA);

        // Attacker tries to redeem the same signature against productB. Product B is PC=PA=PR=0
        // so u=1 (commercial) is disallowed there too — but even if we picked a product where it
        // happened to be allowed, the recomputed nonce (bound to productB) would not match what
        // was actually signed (bound to productA), so USDT0 rejects the signature.
        vm.expectRevert();
        market.buyWithAuthorization(
            productB, userInputs, buyerKey, buyer, priceA, validAfter, validBefore, salt, v, r, s
        );
    }

    function test_Buy_FallbackApprovePath() public {
        uint256 productId = productIds[7];
        uint8 userInputs = 1;
        (, uint256 price,) = market.quote(productId, userInputs);
        deal(USDT0, buyer2, price);

        vm.startPrank(buyer2);
        usdt0.approve(address(market), price);
        uint256 receiptId = market.buy(productId, userInputs, keccak256("buyer2-key"));
        vm.stopPrank();

        (,,,, uint96 rPaid,, uint8 rStatus,) = market.receipts(receiptId);
        assertEq(rPaid, price);
        assertEq(rStatus, 1);
    }

    // =====================================================================
    // 4. Delivery payout math, including the payee changing after an NFT transfer.
    // =====================================================================

    function test_Deliver_PayoutMath() public {
        uint256 productId = productIds[7];
        uint8 userInputs = 1;
        (uint256 receiptId, uint256 price) = _buyWithAuth(productId, userInputs, keccak256("k"), buyerPk, bytes32(uint256(2)));

        uint256 treasuryBefore = usdt0.balanceOf(treasury);
        uint256 sellerBefore = usdt0.balanceOf(seller); // seller authored T1 AND owns the shop

        vm.prank(deliverer);
        market.deliver(receiptId, new bytes(104));

        uint256 fee = (price * 500) / 10_000;
        uint256 royalty = (price * 100) / 10_000;
        uint256 rest = price - fee - royalty;

        assertEq(usdt0.balanceOf(treasury) - treasuryBefore, fee);
        // seller is both templateAuthor and shopOwner here, so receives royalty + rest.
        assertEq(usdt0.balanceOf(seller) - sellerBefore, royalty + rest);

        (,,,,,, uint8 rStatus,) = market.receipts(receiptId);
        assertEq(rStatus, 2); // delivered
    }

    function test_Deliver_PayeeChangesAfterNftTransfer() public {
        uint256 productId = productIds[7];
        uint256 shopId = shopIds[7];
        uint8 userInputs = 1;
        (uint256 receiptId, uint256 price) = _buyWithAuth(productId, userInputs, keccak256("k2"), buyerPk, bytes32(uint256(3)));

        address newOwner = makeAddr("newShopOwner");
        vm.prank(seller);
        ICircuitsERC721(PROCESSOR).transferFrom(seller, newOwner, shopId);
        assertEq(circuits.ownerOf(shopId), newOwner);

        uint256 newOwnerBefore = usdt0.balanceOf(newOwner);
        uint256 sellerBefore = usdt0.balanceOf(seller);

        vm.prank(deliverer);
        market.deliver(receiptId, new bytes(104));

        uint256 fee = (price * 500) / 10_000;
        uint256 royalty = (price * 100) / 10_000; // still to seller, the template author
        uint256 rest = price - fee - royalty;

        assertEq(usdt0.balanceOf(newOwner) - newOwnerBefore, rest, "new owner should get the rest");
        assertEq(usdt0.balanceOf(seller) - sellerBefore, royalty, "old owner (still template author) gets only royalty");
    }

    function test_Deliver_OnlyDelivererOrShopOwner() public {
        uint256 productId = productIds[7];
        uint8 userInputs = 1;
        (uint256 receiptId,) = _buyWithAuth(productId, userInputs, keccak256("k3"), buyerPk, bytes32(uint256(4)));

        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(bytes("not authorized"));
        market.deliver(receiptId, new bytes(104));

        // shop owner (seller) can also deliver.
        vm.prank(seller);
        market.deliver(receiptId, new bytes(104));
    }

    // =====================================================================
    // 5. Refund timing.
    // =====================================================================

    function test_Refund_TooEarlyReverts() public {
        uint256 productId = productIds[7];
        (uint256 receiptId,) = _buyWithAuth(productId, 1, keccak256("k4"), buyerPk, bytes32(uint256(5)));

        vm.prank(buyer);
        vm.expectRevert(bytes("too early"));
        market.refund(receiptId);
    }

    function test_Refund_AfterWindowSucceeds() public {
        uint256 productId = productIds[7];
        (uint256 receiptId, uint256 price) = _buyWithAuth(productId, 1, keccak256("k5"), buyerPk, bytes32(uint256(6)));

        vm.warp(block.timestamp + market.DELIVERY_WINDOW() + 1);

        uint256 buyerBefore = usdt0.balanceOf(buyer);
        vm.prank(buyer);
        market.refund(receiptId);
        assertEq(usdt0.balanceOf(buyer) - buyerBefore, price);

        (,,,,,, uint8 rStatus,) = market.receipts(receiptId);
        assertEq(rStatus, 3); // refunded

        // Refunding again reverts (no longer in escrow).
        vm.prank(buyer);
        vm.expectRevert(bytes("not in escrow"));
        market.refund(receiptId);
    }

    function test_Refund_OnlyBuyer() public {
        uint256 productId = productIds[7];
        (uint256 receiptId,) = _buyWithAuth(productId, 1, keccak256("k6"), buyerPk, bytes32(uint256(7)));
        vm.warp(block.timestamp + market.DELIVERY_WINDOW() + 1);

        address stranger = makeAddr("stranger2");
        vm.prank(stranger);
        vm.expectRevert(bytes("not buyer"));
        market.refund(receiptId);
    }

    // =====================================================================
    // 6. Reentrancy: a malicious token that tries to reenter `refund` mid-payout must fail.
    // =====================================================================

    function test_Reentrancy_RefundBlocksReentry() public {
        MaliciousReentrantToken evilToken = new MaliciousReentrantToken();
        ChipShopMarket evilMarket =
            new ChipShopMarket(PROCESSOR, templateId, address(evilToken), treasury, relayer, deliverer, owner);
        evilToken.setMarket(address(evilMarket));

        // Register + list using the real processor/shop (netlist parsing is independent of usdt0).
        vm.prank(seller);
        evilMarket.registerShop(shopIds[7], "meta");
        vm.prank(seller);
        uint256 productId = evilMarket.listProduct(shopIds[7], BASE_PRICE, bytes32(0), bytes32(0), "ref", "", "m");

        address evilBuyer = makeAddr("evilBuyer");
        evilToken.mint(evilBuyer, 10_000_000);
        vm.prank(evilBuyer);
        evilToken.approve(address(evilMarket), type(uint256).max);
        vm.prank(evilBuyer);
        uint256 receiptId1 = evilMarket.buy(productId, 1, keccak256("evil1"));

        // The token itself also buys a second receipt, so when its transfer() hook reenters the
        // market it is calling as the *legitimate* buyer of receiptId2 — the only thing that can
        // block it is the nonReentrant guard, not the `msg.sender == rcpt.buyer` check.
        evilToken.mint(address(evilToken), 10_000_000);
        evilToken.setAllowance(address(evilToken), address(evilMarket), type(uint256).max);
        vm.prank(address(evilToken));
        uint256 receiptId2 = evilMarket.buy(productId, 1, keccak256("evil2"));

        vm.warp(block.timestamp + evilMarket.DELIVERY_WINDOW() + 1);
        evilToken.setReentryTarget(address(evilMarket), receiptId2);

        // evilBuyer refunds receiptId1; mid-payout, the token's transfer() hook tries to reenter
        // refund() on receiptId2 (which it legitimately owns). nonReentrant must block that, and
        // the failure must bubble all the way up and revert the whole outer call.
        vm.prank(evilBuyer);
        vm.expectRevert();
        evilMarket.refund(receiptId1);

        // Atomicity: the whole attack tx rolled back, so receiptId1 must still be in escrow.
        (,,,,,, uint8 status1,) = evilMarket.receipts(receiptId1);
        assertEq(status1, 1, "receipt1 should still be in escrow after the reverted attack");
    }

    // =====================================================================
    // 7. Fee-on-transfer token: the balance-delta check must fail closed, not silently
    //    under-collateralize escrow.
    // =====================================================================

    function test_FeeOnTransferToken_BuyReverts() public {
        FeeOnTransferToken feeToken = new FeeOnTransferToken();
        ChipShopMarket feeMarket =
            new ChipShopMarket(PROCESSOR, templateId, address(feeToken), treasury, relayer, deliverer, owner);

        vm.prank(seller);
        feeMarket.registerShop(shopIds[7], "meta");
        vm.prank(seller);
        uint256 productId = feeMarket.listProduct(shopIds[7], BASE_PRICE, bytes32(0), bytes32(0), "ref", "", "m");

        address feeBuyer = makeAddr("feeBuyer");
        feeToken.mint(feeBuyer, 10_000_000);
        vm.prank(feeBuyer);
        feeToken.approve(address(feeMarket), type(uint256).max);

        vm.prank(feeBuyer);
        vm.expectRevert(bytes("fee-on-transfer token not supported"));
        feeMarket.buy(productId, 1, keccak256("feekey"));
    }

    // =====================================================================
    // 8. Paused behaviour: blocks only new listings, not escrow/delivery/refund of existing
    //    receipts.
    // =====================================================================

    function test_Paused_BlocksOnlyNewListings() public {
        // Set up a purchase BEFORE pausing.
        uint256 productId = productIds[7];
        (uint256 receiptId,) = _buyWithAuth(productId, 1, keccak256("pk"), buyerPk, bytes32(uint256(8)));

        vm.prank(owner);
        market.setListingsPaused(true);

        // New listing blocked.
        vm.prank(seller);
        vm.expectRevert(bytes("listings paused"));
        market.listProduct(shopIds[7], BASE_PRICE, bytes32(0), bytes32(0), "ref", "", "m");

        // Existing escrow can still be delivered while paused.
        vm.prank(deliverer);
        market.deliver(receiptId, new bytes(104));
        (,,,,,, uint8 rStatus,) = market.receipts(receiptId);
        assertEq(rStatus, 2);

        // A second purchase (against an already-listed, still-active product) still works
        // while paused — pause only blocks *new* listings.
        (uint256 receiptId2,) = _buyWithAuth(productId, 1, keccak256("pk2"), buyer2Pk, bytes32(uint256(9)));
        vm.warp(block.timestamp + market.DELIVERY_WINDOW() + 1);
        vm.prank(buyer2);
        market.refund(receiptId2);
    }

    // =====================================================================
    // 9. Owner powers are limited to deliverer + pause; owner cannot touch escrowed funds.
    // =====================================================================

    function test_Owner_CannotCallDeliverOrRefund() public {
        uint256 productId = productIds[7];
        (uint256 receiptId,) = _buyWithAuth(productId, 1, keccak256("ok"), buyerPk, bytes32(uint256(10)));

        vm.prank(owner);
        vm.expectRevert(bytes("not authorized"));
        market.deliver(receiptId, new bytes(104));

        vm.warp(block.timestamp + market.DELIVERY_WINDOW() + 1);
        vm.prank(owner);
        vm.expectRevert(bytes("not buyer"));
        market.refund(receiptId);
    }

    function test_Owner_CanOnlySetDelivererAndPause() public {
        address stranger = makeAddr("stranger3");
        vm.prank(stranger);
        vm.expectRevert();
        market.setDeliverer(stranger);

        vm.prank(stranger);
        vm.expectRevert();
        market.setListingsPaused(true);

        vm.prank(owner);
        market.setDeliverer(stranger);
        assertEq(market.deliverer(), stranger);
    }
}

interface ICircuitsERC721 {
    function transferFrom(address from, address to, uint256 tokenId) external;
}

interface IRefundable {
    function refund(uint256 receiptId) external;
}

/// @dev Minimal ERC20 + IUSDT0 surface that reenters `refund` from within `transfer`, used only
/// to prove ChipShopMarket's `nonReentrant` guard holds regardless of token behaviour.
contract MaliciousReentrantToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    address public market;
    address public reentryTarget;
    uint256 public reentryReceiptId;
    bool internal reentered;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function setMarket(address m) external {
        market = m;
    }

    function setReentryTarget(address target, uint256 receiptId) external {
        reentryTarget = target;
        reentryReceiptId = receiptId;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    /// @dev Test-only helper so the token itself can be set up as a legitimate buyer (holding
    /// its own receipt), letting the reentrancy attack below pass the `msg.sender == rcpt.buyer`
    /// check and isolate `nonReentrant` as the only thing blocking it.
    function setAllowance(address owner_, address spender, uint256 amount) external {
        allowance[owner_][spender] = amount;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        if (reentryTarget != address(0) && !reentered) {
            reentered = true;
            // Direct interface call (not a low-level `.call` with a discarded bool): if the
            // reentrant call reverts (as it must, via ReentrancyGuard), that revert propagates
            // all the way up through this transfer -> safeTransfer -> the outer refund/deliver
            // call, which is exactly the "the whole attack tx reverts" behaviour being tested.
            IRefundable(reentryTarget).refund(reentryReceiptId);
        }
    }

    function balanceOfView() external view returns (uint256) {
        return balanceOf[address(this)];
    }

    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256, // validAfter
        uint256, // validBefore
        bytes32, // nonce
        uint8, // v
        bytes32, // r
        bytes32 // s
    ) external {
        _transfer(from, to, value);
    }

    function DOMAIN_SEPARATOR() external pure returns (bytes32) {
        return bytes32(0);
    }

    function authorizationState(address, bytes32) external pure returns (bool) {
        return false;
    }
}

/// @dev Minimal ERC20 that keeps a 10% fee on every transfer, used only to prove
/// ChipShopMarket's balance-delta check fails closed instead of under-collateralizing escrow.
contract FeeOnTransferToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        uint256 fee = amount / 10;
        balanceOf[from] -= amount;
        balanceOf[to] += amount - fee;
        // fee is simply burned/kept by the token, mimicking a real fee-on-transfer token.
    }

    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256,
        uint256,
        bytes32,
        uint8,
        bytes32,
        bytes32
    ) external {
        _transfer(from, to, value);
    }

    function DOMAIN_SEPARATOR() external pure returns (bytes32) {
        return bytes32(0);
    }

    function authorizationState(address, bytes32) external pure returns (bool) {
        return false;
    }
}
