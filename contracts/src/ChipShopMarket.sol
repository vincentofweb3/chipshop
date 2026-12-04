// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {ICircuits} from "./interfaces/ITapeOut.sol";
import {IUSDT0} from "./interfaces/IUSDT0.sol";

/// @title ChipShopMarket
/// @notice "Your shop is a chip." Licensing and pricing for a product is computed on-chain by
/// a TapeOut shop-wrapper circuit (a REF to the ChipShop Standard License v1 template). This
/// contract only escrows USD₮0, asks the circuit what is allowed and at what price, and pays
/// out at delivery to whoever owns the shop circuit NFT *at that moment*. See CLAUDE.md §4.
///
/// Independent, community-built project — not an official TapeOut product. Trust assumptions
/// (delivery service, upgradeable TapeOut factory, TapeRelay test period) are in docs/SECURITY.md.
contract ChipShopMarket is Ownable, ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;
    using SafeERC20 for IUSDT0;

    // ---------------------------------------------------------------------
    // Immutables (CLAUDE.md §4)
    // ---------------------------------------------------------------------

    ICircuits public immutable processor;
    uint256 public immutable templateId;
    IUSDT0 public immutable usdt0;
    address public immutable treasury;

    /// @dev The relayer is a distinct, equally-trusted sponsored-signer role fixed at deploy
    /// time. CLAUDE.md §4 says the owner may set only `deliverer` and pause listings, "nothing
    /// else" — so unlike `deliverer`, the relayer is NOT owner-settable; it is immutable.
    address public immutable relayer;

    uint16 public constant FEE_BPS = 500; // 5%
    uint16 public constant ROYALTY_BPS = 100; // 1%
    uint256 public constant DELIVERY_WINDOW = 2 hours;
    uint256 public constant BPS_DENOM = 10_000;

    /// @dev Gas cap for the fail-closed staticcall into the shop circuit's `eval`. CLAUDE.md §0.4.
    uint256 public constant EVAL_GAS_CAP = 300_000;

    // Solidity has no immutable/constant fixed-size array, so the price-multiplier table
    // (CLAUDE.md §4: `uint16[8] MULT=[1,2,3,5,8,12,20,40]`) is returned by a pure function —
    // semantically identical (never changes after deployment, costs no storage slot).
    function MULT() public pure returns (uint16[8] memory m) {
        m = [uint16(1), 2, 3, 5, 8, 12, 20, 40];
    }

    // ---------------------------------------------------------------------
    // Roles
    // ---------------------------------------------------------------------

    /// @dev Only settable by `owner`. The owner can set this and pause new listings — nothing
    /// else; it never touches escrowed funds (see `deliver`/`refund`, both gated on
    /// buyer/deliverer/shop-owner only, never `owner`).
    address public deliverer;

    /// @dev Blocks only `listProduct` (new listings). Existing escrow/delivery/refund flows are
    /// never paused.
    bool public listingsPaused;

    // ---------------------------------------------------------------------
    // Storage (CLAUDE.md §4, structs verbatim)
    // ---------------------------------------------------------------------

    struct Shop {
        bool registered;
        uint8 policy; // bit0 PC, bit1 PA, bit2 PR
    }

    struct Product {
        uint256 shopId;
        uint96 basePrice;
        bytes32 plainSha256;
        bytes32 cipherSha256;
        bool active;
        uint32 sales;
    }

    struct Receipt {
        uint256 productId;
        address buyer;
        uint8 inputs;
        uint8 outputs;
        uint96 paid;
        uint64 paidAt;
        uint8 status; // 1 escrow, 2 delivered, 3 refunded
        bytes32 buyerKey;
    }

    mapping(uint256 => Shop) public shops;
    mapping(uint256 => Product) public products;
    mapping(uint256 => Receipt) public receipts;

    uint256 public nextProductId = 1;
    uint256 public nextReceiptId = 1;
    uint256 public shopCount;
    uint256 public totalVolume;

    // EIP-712 sponsored registerShop: owner signs off-chain, relayer submits.
    bytes32 public constant REGISTER_SHOP_TYPEHASH =
        keccak256("RegisterShop(uint256 shopId,address owner,bytes32 metaHash,uint256 deadline)");

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event ShopRegistered(uint256 indexed shopId, address indexed owner, uint8 policy, string meta);
    event ProductListed(
        uint256 indexed productId,
        uint256 indexed shopId,
        uint96 basePrice,
        bytes32 plainSha256,
        bytes32 cipherSha256,
        string cipherRef,
        bytes sealedKeyForService,
        string meta
    );
    event ProductActiveSet(uint256 indexed productId, bool active);
    event Purchased(
        uint256 indexed receiptId,
        uint256 indexed productId,
        address indexed from,
        uint8 userInputs,
        uint8 outputs,
        uint256 price,
        bytes32 buyerKey
    );
    event Delivered(uint256 indexed receiptId, bytes sealedKey);
    event Refunded(uint256 indexed receiptId);
    event DelivererSet(address deliverer);
    event ListingsPausedSet(bool paused);

    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    constructor(
        address processor_,
        uint256 templateId_,
        address usdt0_,
        address treasury_,
        address relayer_,
        address deliverer_,
        address owner_
    ) Ownable(owner_) EIP712("ChipShopMarket", "1") {
        require(processor_ != address(0), "processor=0");
        require(usdt0_ != address(0), "usdt0=0");
        require(treasury_ != address(0), "treasury=0");
        require(relayer_ != address(0), "relayer=0");
        require(deliverer_ != address(0), "deliverer=0");
        processor = ICircuits(processor_);
        templateId = templateId_;
        usdt0 = IUSDT0(usdt0_);
        treasury = treasury_;
        relayer = relayer_;
        deliverer = deliverer_;
        emit DelivererSet(deliverer_);
    }

    // ---------------------------------------------------------------------
    // Owner-only admin: set deliverer, pause new listings. Nothing else.
    // ---------------------------------------------------------------------

    function setDeliverer(address deliverer_) external onlyOwner {
        require(deliverer_ != address(0), "deliverer=0");
        deliverer = deliverer_;
        emit DelivererSet(deliverer_);
    }

    function setListingsPaused(bool paused_) external onlyOwner {
        listingsPaused = paused_;
        emit ListingsPausedSet(paused_);
    }

    // ---------------------------------------------------------------------
    // registerShop
    // ---------------------------------------------------------------------

    /// @notice Register a shop wrapper circuit the caller already owns.
    function registerShop(uint256 shopId, string calldata meta) external {
        require(processor.ownerOf(shopId) == msg.sender, "not shop owner");
        _registerShop(shopId, msg.sender, meta);
    }

    /// @notice Sponsored path: the relayer tapes out a shop wrapper for `owner_`, transfers the
    /// NFT to them, then submits this on their behalf using an EIP-712 signature `owner_` made
    /// off-chain (CLAUDE.md §4: "the relayer registers using a seller EIP-712 signature").
    function registerShopFor(
        uint256 shopId,
        address owner_,
        string calldata meta,
        uint256 deadline,
        bytes calldata sig
    ) external {
        require(msg.sender == relayer, "not relayer");
        require(block.timestamp <= deadline, "signature expired");
        require(processor.ownerOf(shopId) == owner_, "owner_ does not own shop");
        bytes32 structHash =
            keccak256(abi.encode(REGISTER_SHOP_TYPEHASH, shopId, owner_, keccak256(bytes(meta)), deadline));
        address signer = ECDSA.recover(_hashTypedDataV4(structHash), sig);
        require(signer == owner_, "bad signature");
        _registerShop(shopId, owner_, meta);
    }

    function _registerShop(uint256 shopId, address owner_, string calldata meta) internal {
        uint8 policy = _parseShopNetlist(shopId);
        shops[shopId] = Shop({registered: true, policy: policy});
        shopCount += 1;
        emit ShopRegistered(shopId, owner_, policy, meta);
    }

    /// @dev Strict parse of `processor.netlist(shopId)` per CLAUDE.md §4. Fails closed: any
    /// deviation from the exact expected shape reverts rather than registering a
    /// misconfigured or malicious shop.
    function _parseShopNetlist(uint256 shopId) internal view returns (uint8 policy) {
        bytes memory nl = processor.netlist(shopId);
        require(nl.length == 55, "netlist: wrong length");
        require(uint8(nl[0]) == 0x02, "netlist: not a REF element");

        address cpu = address(uint160(_beUint(nl, 1, 20)));
        require(cpu == address(processor), "netlist: wrong cpu");

        uint256 id = _beUint(nl, 21, 8);
        require(id == templateId, "netlist: wrong template id");

        uint8 nIns = uint8(nl[29]);
        uint8 nOuts = uint8(nl[30]);
        require(nIns == 8 && nOuts == 8, "netlist: wrong arity");

        uint256[8] memory ins;
        for (uint256 k = 0; k < 8; k++) {
            ins[k] = _beUint(nl, 31 + 3 * k, 3);
        }
        require(
            ins[0] == 2 && ins[1] == 3 && ins[2] == 4 && ins[3] == 5 && ins[4] == 6,
            "netlist: wrong wiring"
        );
        require(ins[5] <= 1 && ins[6] <= 1 && ins[7] <= 1, "netlist: policy bits not boolean");

        (uint32 cNIn, uint32 cNOut, uint32 cNState,) = processor.circuitInfo(shopId);
        require(cNIn == 5 && cNOut == 8 && cNState == 0, "netlist: wrong circuitInfo");

        policy = uint8(ins[5]) | (uint8(ins[6]) << 1) | (uint8(ins[7]) << 2);
    }

    function _beUint(bytes memory b, uint256 offset, uint256 len) internal pure returns (uint256 v) {
        for (uint256 i = 0; i < len; i++) {
            v = (v << 8) | uint8(b[offset + i]);
        }
    }

    // ---------------------------------------------------------------------
    // listProduct / setActive
    // ---------------------------------------------------------------------

    function listProduct(
        uint256 shopId,
        uint96 basePrice,
        bytes32 plainSha256,
        bytes32 cipherSha256,
        string calldata cipherRef,
        bytes calldata sealedKeyForService,
        string calldata meta
    ) external returns (uint256 productId) {
        require(!listingsPaused, "listings paused");
        require(shops[shopId].registered, "shop not registered");
        require(processor.ownerOf(shopId) == msg.sender, "not shop owner");

        productId = nextProductId++;
        products[productId] = Product({
            shopId: shopId,
            basePrice: basePrice,
            plainSha256: plainSha256,
            cipherSha256: cipherSha256,
            active: true,
            sales: 0
        });
        emit ProductListed(
            productId, shopId, basePrice, plainSha256, cipherSha256, cipherRef, sealedKeyForService, meta
        );
    }

    function setActive(uint256 productId, bool active_) external {
        Product storage p = _requireProduct(productId);
        require(processor.ownerOf(p.shopId) == msg.sender, "not shop owner");
        p.active = active_;
        emit ProductActiveSet(productId, active_);
    }

    // ---------------------------------------------------------------------
    // quote
    // ---------------------------------------------------------------------

    /// @notice Live quote computed by the shop's circuit. `userInputs` packs U (bits 0-1),
    /// A (bit 2) and S (bits 3-4) — the 5 bits the shop wrapper actually reads; any bits above
    /// bit 4 are ignored by the circuit (nIn=5) and are not validated here.
    function quote(uint256 productId, uint8 userInputs)
        public
        view
        returns (bool allowed, uint256 price, uint8 outputs)
    {
        Product storage p = _requireProduct(productId);
        outputs = _evalShop(p.shopId, userInputs);
        allowed = (outputs & 1) == 1;
        if (!allowed) {
            return (false, 0, outputs);
        }
        uint8 code = (outputs >> 1) & 7;
        price = uint256(p.basePrice) * MULT()[code];
    }

    /// @dev Fail-closed staticcall into the shop circuit: gas-capped, strict single-byte
    /// output. CLAUDE.md §0.4. Reverts (rather than returning a sentinel) on any malformed
    /// response — a quote can legitimately be `allowed=false`, but it can never be based on a
    /// truncated or oversized eval result.
    function _evalShop(uint256 shopId, uint8 userInputs) internal view returns (uint8 result) {
        bytes memory out = processor.eval{gas: EVAL_GAS_CAP}(shopId, abi.encodePacked(userInputs));
        require(out.length == 1, "eval: wrong output length");
        result = uint8(out[0]);
    }

    function _requireProduct(uint256 productId) internal view returns (Product storage p) {
        require(productId > 0 && productId < nextProductId, "no such product");
        p = products[productId];
    }

    function _requireReceipt(uint256 receiptId) internal view returns (Receipt storage r) {
        require(receiptId > 0 && receiptId < nextReceiptId, "no such receipt");
        r = receipts[receiptId];
    }

    // ---------------------------------------------------------------------
    // buyWithAuthorization (EIP-3009, primary payment path)
    // ---------------------------------------------------------------------

    /// @notice Gasless buy: the buyer signs a USD₮0 `ReceiveWithAuthorization` whose `nonce`
    /// is bound to `(market, productId, userInputs, buyerKey, salt)`. If a relayer tries to
    /// redeem the signature against a different `productId` (or different inputs/buyerKey),
    /// the nonce this contract recomputes will not match what was actually signed, so
    /// `usdt0.receiveWithAuthorization` reverts — this is what stops front-running.
    function buyWithAuthorization(
        uint256 productId,
        uint8 userInputs,
        bytes32 buyerKey,
        address from,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 salt,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant returns (uint256 receiptId) {
        Product storage p = _requireProduct(productId);
        require(p.active, "product not active");

        (bool allowed, uint256 price, uint8 outputs) = quote(productId, userInputs);
        require(allowed, "license not allowed");
        require(value == price, "wrong value");

        bytes32 nonce = keccak256(abi.encode(address(this), productId, userInputs, buyerKey, salt));

        uint256 before = usdt0.balanceOf(address(this));
        usdt0.receiveWithAuthorization(from, address(this), value, validAfter, validBefore, nonce, v, r, s);
        require(usdt0.balanceOf(address(this)) - before == value, "fee-on-transfer token not supported");

        receiptId = _createReceipt(productId, from, userInputs, outputs, value, buyerKey);
    }

    // ---------------------------------------------------------------------
    // buy (fallback: approve + transferFrom)
    // ---------------------------------------------------------------------

    function buy(uint256 productId, uint8 userInputs, bytes32 buyerKey)
        external
        nonReentrant
        returns (uint256 receiptId)
    {
        Product storage p = _requireProduct(productId);
        require(p.active, "product not active");

        (bool allowed, uint256 price, uint8 outputs) = quote(productId, userInputs);
        require(allowed, "license not allowed");

        uint256 before = usdt0.balanceOf(address(this));
        usdt0.safeTransferFrom(msg.sender, address(this), price);
        require(usdt0.balanceOf(address(this)) - before == price, "fee-on-transfer token not supported");

        receiptId = _createReceipt(productId, msg.sender, userInputs, outputs, price, buyerKey);
    }

    function _createReceipt(
        uint256 productId,
        address buyer,
        uint8 userInputs,
        uint8 outputs,
        uint256 price,
        bytes32 buyerKey
    ) internal returns (uint256 receiptId) {
        receiptId = nextReceiptId++;
        receipts[receiptId] = Receipt({
            productId: productId,
            buyer: buyer,
            inputs: userInputs,
            outputs: outputs,
            paid: uint96(price),
            paidAt: uint64(block.timestamp),
            status: 1,
            buyerKey: buyerKey
        });
        totalVolume += price;
        emit Purchased(receiptId, productId, buyer, userInputs, outputs, price, buyerKey);
    }

    // ---------------------------------------------------------------------
    // deliver
    // ---------------------------------------------------------------------

    /// @notice Pays out 5% to `treasury`, 1% to the T1 template author (`processor.ownerOf(
    /// templateId)`), and the rest to the shop owner — both read *at delivery time*, so an NFT
    /// transfer between purchase and delivery changes the payee.
    function deliver(uint256 receiptId, bytes calldata sealedKey) external nonReentrant {
        Receipt storage rcpt = _requireReceipt(receiptId);
        require(rcpt.status == 1, "not in escrow");
        require(sealedKey.length == 104, "bad sealed key length");

        Product storage p = products[rcpt.productId];
        address shopOwner = processor.ownerOf(p.shopId);
        require(msg.sender == deliverer || msg.sender == shopOwner, "not authorized");

        rcpt.status = 2;
        p.sales += 1;

        uint256 paid = rcpt.paid;
        uint256 fee = (paid * FEE_BPS) / BPS_DENOM;
        uint256 royalty = (paid * ROYALTY_BPS) / BPS_DENOM;
        uint256 rest = paid - fee - royalty;

        address templateAuthor = processor.ownerOf(templateId);

        if (fee > 0) usdt0.safeTransfer(treasury, fee);
        if (royalty > 0) usdt0.safeTransfer(templateAuthor, royalty);
        if (rest > 0) usdt0.safeTransfer(shopOwner, rest);

        emit Delivered(receiptId, sealedKey);
    }

    // ---------------------------------------------------------------------
    // refund
    // ---------------------------------------------------------------------

    function refund(uint256 receiptId) external nonReentrant {
        Receipt storage rcpt = _requireReceipt(receiptId);
        require(msg.sender == rcpt.buyer, "not buyer");
        require(rcpt.status == 1, "not in escrow");
        require(block.timestamp > rcpt.paidAt + DELIVERY_WINDOW, "too early");

        rcpt.status = 3;
        usdt0.safeTransfer(rcpt.buyer, rcpt.paid);
        emit Refunded(receiptId);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function stats()
        external
        view
        returns (uint256 shops_, uint256 products_, uint256 receipts_, uint256 volume)
    {
        return (shopCount, nextProductId - 1, nextReceiptId - 1, totalVolume);
    }
}
