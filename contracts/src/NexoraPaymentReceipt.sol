// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title NexoraPaymentReceipt
 * @notice Minimal non-custodial payment relay for QMS Network (Chain ID 19480).
 *         Forwards native QMS immediately to the recipient and emits an indexed
 *         receipt event for unambiguous on-chain payment reconciliation.
 *         No funds are ever held in this contract.
 */
contract NexoraPaymentReceipt {
    event PaymentSettled(
        bytes32 indexed paymentRef,
        address indexed payer,
        address indexed recipient,
        uint256 amount,
        uint256 timestamp
    );

    error InvalidRecipient();
    error InvalidAmount();
    error TransferFailed();

    function pay(bytes32 paymentRef, address payable recipient) external payable {
        if (recipient == address(0)) revert InvalidRecipient();
        if (msg.value == 0) revert InvalidAmount();

        emit PaymentSettled(paymentRef, msg.sender, recipient, msg.value, block.timestamp);

        (bool ok, ) = recipient.call{value: msg.value}("");
        if (!ok) revert TransferFailed();
    }
}
