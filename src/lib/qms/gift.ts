import { encodePacked, keccak256, parseAbi, parseSignature, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { isValidEvmAddress } from "@/lib/utils";

export const GIFT_VAULT_STORAGE_KEY = "nexora_qms_gift_vault_addr";

export function getEnvGiftVaultAddress(): Address | null {
  const val = process.env.NEXT_PUBLIC_QMS_GIFT_VAULT_ADDRESS?.trim();
  if (!val) return null;
  return isValidEvmAddress(val) ? (val as Address) : null;
}

export const NEXORA_GIFT_VAULT_ABI = parseAbi([
  "function createGift(bytes32 giftId, address claimSigner) payable",
  "function claimGift(bytes32 giftId, address recipient, uint8 v, bytes32 r, bytes32 s)",
  "function refundGift(bytes32 giftId)",
  "function gifts(bytes32 giftId) view returns (address creator, address claimSigner, uint256 amount, bool claimed, bool refunded, address claimedBy, uint64 createdAt)",
]);

/**
 * Generates an ephemeral one-time claim keypair strictly in the creator's browser.
 * Only `giftId` and `claimSigner` go on-chain; `secretKey` stays strictly inside
 * the URL hash fragment (#k=...) and is NEVER sent to NEXORA's server database.
 */
export function generateGiftClaimPair(): {
  secretKey: Hex;
  giftId: Hex;
  claimSigner: Address;
} {
  const secretKey = generatePrivateKey();
  const claimAccount = privateKeyToAccount(secretKey);
  const giftId = keccak256(encodePacked(["bytes32", "address"], [secretKey, claimAccount.address]));
  return {
    secretKey,
    giftId,
    claimSigner: claimAccount.address,
  };
}

/**
 * Computes the front-run-protected EIP-191 claim signature matching NexoraGiftVault.sol.
 */
export async function signGiftClaim(args: {
  secretKey: Hex;
  chainId: number;
  vaultAddress: Address;
  giftId: Hex;
  recipient: Address;
}): Promise<{ v: number; r: Hex; s: Hex }> {
  const claimAccount = privateKeyToAccount(args.secretKey);
  const innerHash = keccak256(
    encodePacked(
      ["uint256", "address", "bytes32", "address"],
      [BigInt(args.chainId), args.vaultAddress, args.giftId, args.recipient]
    )
  );
  const rawSig = await claimAccount.signMessage({ message: { raw: innerHash } });
  const parsed = parseSignature(rawSig);
  const v = parsed.v !== undefined ? Number(parsed.v) : parsed.yParity === 0 ? 27 : 28;
  return {
    v,
    r: parsed.r,
    s: parsed.s,
  };
}
