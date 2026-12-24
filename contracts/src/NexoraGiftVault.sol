// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title NexoraGiftVault
 * @notice Non-custodial, front-run-protected Gift Link escrow for QMS Network (19480).
 *         - Creator locks native QMS with a unique giftId and one-time claimSigner address.
 *         - Recipient opens the link (#k=secret), signs binding the exact recipient address
 *           to prevent mempool front-running, and claims the locked QMS.
 *         - Creator can refund any unclaimed gift at any time.
 *         - Zero external imports required.
 */
contract NexoraGiftVault {
    struct Gift {
        address creator;
        address claimSigner;
        uint256 amount;
        bool claimed;
        bool refunded;
        address claimedBy;
        uint64 createdAt;
    }

    mapping(bytes32 => Gift) public gifts;
    uint256 private _locked;

    event GiftCreated(bytes32 indexed giftId, address indexed creator, address indexed claimSigner, uint256 amount);
    event GiftClaimed(bytes32 indexed giftId, address indexed recipient, uint256 amount);
    event GiftRefunded(bytes32 indexed giftId, address indexed creator, uint256 amount);

    error Reentrancy();
    error InvalidAmount();
    error InvalidSigner();
    error InvalidRecipient();
    error GiftAlreadyExists();
    error GiftNotFound();
    error GiftAlreadySettled();
    error InvalidSignature();
    error NotCreator();
    error TransferFailed();

    modifier nonReentrant() {
        if (_locked == 1) revert Reentrancy();
        _locked = 1;
        _;
        _locked = 0;
    }

    function createGift(bytes32 giftId, address claimSigner) external payable nonReentrant {
        if (msg.value == 0) revert InvalidAmount();
        if (claimSigner == address(0)) revert InvalidSigner();
        if (gifts[giftId].creator != address(0)) revert GiftAlreadyExists();

        gifts[giftId] = Gift({
            creator: msg.sender,
            claimSigner: claimSigner,
            amount: msg.value,
            claimed: false,
            refunded: false,
            claimedBy: address(0),
            createdAt: uint64(block.timestamp)
        });

        emit GiftCreated(giftId, msg.sender, claimSigner, msg.value);
    }

    function claimGift(
        bytes32 giftId,
        address payable recipient,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        Gift storage g = gifts[giftId];
        if (g.creator == address(0)) revert GiftNotFound();
        if (g.claimed || g.refunded) revert GiftAlreadySettled();
        if (recipient == address(0)) revert InvalidRecipient();

        bytes32 innerHash = keccak256(abi.encodePacked(block.chainid, address(this), giftId, recipient));
        bytes32 ethSignedHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", innerHash));

        // Guard against signature malleability
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) {
            revert InvalidSignature();
        }
        address recovered = ecrecover(ethSignedHash, v, r, s);
        if (recovered == address(0) || recovered != g.claimSigner) revert InvalidSignature();

        uint256 amount = g.amount;
        g.claimed = true;
        g.claimedBy = recipient;

        emit GiftClaimed(giftId, recipient, amount);

        (bool ok, ) = recipient.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function refundGift(bytes32 giftId) external nonReentrant {
        Gift storage g = gifts[giftId];
        if (g.creator == address(0)) revert GiftNotFound();
        if (msg.sender != g.creator) revert NotCreator();
        if (g.claimed || g.refunded) revert GiftAlreadySettled();

        uint256 amount = g.amount;
        g.refunded = true;

        emit GiftRefunded(giftId, g.creator, amount);

        (bool ok, ) = payable(g.creator).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
