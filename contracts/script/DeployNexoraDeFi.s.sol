// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../src/NexoraLendingPool.sol";
import "../src/NexoraStakingVault.sol";

/**
 * @title DeployNexoraDeFi
 * @notice Foundry deployment script for QMS Testnet (Chain ID 19480).
 *         Run: forge script script/DeployNexoraDeFi.s.sol --rpc-url https://rpc.testnet.qms.finance --broadcast
 */
interface Vm {
    function startBroadcast() external;
    function stopBroadcast() external;
}

contract DeployNexoraDeFi {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    // Verified QMS Testnet USDC (6 decimals)
    address constant QMS_USDC = 0xDd4D61DF875cc613E1372c78827a5F4C2741bf11;
    // Initial reference price: 0.50 USDC per QMS
    uint256 constant INITIAL_QMS_PRICE_USDC = 500_000;

    function run() external returns (address lendingPool, address stakingVault) {
        vm.startBroadcast();
        NexoraLendingPool pool = new NexoraLendingPool(QMS_USDC, INITIAL_QMS_PRICE_USDC);
        NexoraStakingVault vault = new NexoraStakingVault();
        vm.stopBroadcast();
        return (address(pool), address(vault));
    }
}
