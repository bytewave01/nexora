import { type Address, parseAbi } from "viem";
import { isValidEvmAddress } from "@/lib/utils";

function readOptionalEnvAddress(value: string | undefined): Address | null {
  if (!value) return null;
  const trimmed = value.trim();
  return isValidEvmAddress(trimmed) ? (trimmed as Address) : null;
}

export const NEXORA_PROTOCOL_ENV = {
  lendingPool: readOptionalEnvAddress(process.env.NEXT_PUBLIC_QMS_LENDING_ADDRESS),
  stakingVault: readOptionalEnvAddress(process.env.NEXT_PUBLIC_QMS_STAKING_ADDRESS),
} as const;

export const NEXORA_LENDING_ABI = parseAbi([
  "function borrowToken() view returns (address)",
  "function maxLtvBps() view returns (uint256)",
  "function liquidationLtvBps() view returns (uint256)",
  "function annualBorrowRateBps() view returns (uint256)",
  "function qmsPriceInTokenUnits() view returns (uint256)",
  "function supplyLiquidity(uint256 amount)",
  "function withdrawLiquidity(uint256 amount)",
  "function depositCollateral() payable",
  "function withdrawCollateral(uint256 qmsAmount)",
  "function borrow(uint256 amount)",
  "function repay(uint256 amount)",
  "function getPosition(address user) view returns (uint256 supplied, uint256 collateral, uint256 debt, uint256 maxBorrow, uint256 availableBorrow)",
  "function getProtocolStats() view returns (uint256 totalSupplied, uint256 totalBorrowed, uint256 availableLiquidity, uint256 utilizationBps, uint256 borrowAprBps, uint256 qmsPrice)",
]);

export const NEXORA_STAKING_ABI = parseAbi([
  "function stake() payable",
  "function unstake(uint256 amount)",
  "function claimRewards()",
  "function stakedBalance(address account) view returns (uint256)",
  "function earned(address account) view returns (uint256)",
  "function getVaultStats() view returns (uint256 totalStaked, uint256 rewardRatePerSecond, uint256 periodFinish, uint256 aprBps)",
]);
