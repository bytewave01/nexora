import { describe, it, expect } from "vitest";
import {
  QMS_CHAIN_ID,
  QMS_NETWORK_CONFIG,
  getExplorerAddressUrl,
  getExplorerBlockUrl,
  getExplorerTxUrl,
  isQmsChain,
} from "./qms/chain";
import {
  formatTokenAmount,
  isValidEvmAddress,
  normalizeAddress,
  parseSafePositiveDecimal,
  shortenAddress,
  shortenHash,
} from "./utils";
import { buildSignInMessage, createSessionPayload, signSessionToken, verifySessionToken } from "./auth/session";
import { generateGiftClaimPair, signGiftClaim } from "./qms/gift";
import { encodePacked, keccak256, recoverMessageAddress, serializeSignature } from "viem";

describe("QMS central network config", () => {
  it("exposes exact official QMS Testnet parameters", () => {
    expect(QMS_CHAIN_ID).toBe(19480);
    expect(QMS_NETWORK_CONFIG.name).toBe("QMS Testnet");
    expect(QMS_NETWORK_CONFIG.rpcHttp).toBe("https://rpc.testnet.qms.finance");
    expect(QMS_NETWORK_CONFIG.rpcWs).toBe("wss://rpc.testnet.qms.finance");
    expect(QMS_NETWORK_CONFIG.symbol).toBe("QMS");
    expect(QMS_NETWORK_CONFIG.explorerUrl).toBe("https://testnet.qmsscan.io");
  });

  it("verifies chain ID accurately", () => {
    expect(isQmsChain(19480)).toBe(true);
    expect(isQmsChain(1)).toBe(false);
    expect(isQmsChain(undefined)).toBe(false);
  });

  it("builds valid explorer URLs", () => {
    expect(getExplorerTxUrl("0xabc")).toBe("https://testnet.qmsscan.io/tx/0xabc");
    expect(getExplorerAddressUrl("0x123")).toBe("https://testnet.qmsscan.io/address/0x123");
    expect(getExplorerBlockUrl(207556)).toBe("https://testnet.qmsscan.io/block/207556");
  });
});

describe("Address & amount utilities", () => {
  it("validates and checksums EVM addresses", () => {
    const validLower = "0x000000000000000000000000000000000000dead";
    expect(isValidEvmAddress(validLower)).toBe(true);
    expect(normalizeAddress(validLower)).toBe("0x000000000000000000000000000000000000dEaD");
    expect(isValidEvmAddress("0xinvalid")).toBe(false);
    expect(isValidEvmAddress("")).toBe(false);
  });

  it("formats addresses, hashes, and token values cleanly", () => {
    expect(shortenAddress("0x1234567890abcdef1234567890abcdef12345678", 4)).toBe("0x1234…5678");
    expect(shortenHash("0x1234567890abcdef1234567890abcdef", 6)).toBe("0x123456…abcdef");
    expect(formatTokenAmount(1500000000000000000n, 18, 4)).toBe("1.5");
    expect(formatTokenAmount(0n, 18, 4)).toBe("0");
    expect(formatTokenAmount(undefined)).toBe("—");
  });

  it("rejects non-positive or malformed payment amounts", () => {
    expect(parseSafePositiveDecimal("1.25")).toBe("1.25");
    expect(parseSafePositiveDecimal("0")).toBeNull();
    expect(parseSafePositiveDecimal("-5")).toBeNull();
    expect(parseSafePositiveDecimal("abc")).toBeNull();
    expect(parseSafePositiveDecimal("1e5")).toBeNull();
  });
});

describe("Wallet signature session signing", () => {
  it("signs and verifies session cookies with HMAC integrity", () => {
    const payload = createSessionPayload("0x000000000000000000000000000000000000dEaD", 19480);
    const token = signSessionToken(payload);
    expect(token).toBeTruthy();
    const verified = verifySessionToken(token ?? undefined);
    expect(verified?.walletAddress).toBe("0x000000000000000000000000000000000000dead");
    expect(verified?.chainId).toBe(19480);
    // Tampered token must fail
    expect(verifySessionToken(`${token}x`)).toBeNull();
  });

  it("constructs clear gasless sign-in messages", () => {
    const msg = buildSignInMessage({
      domain: "nexora.app",
      address: "0x000000000000000000000000000000000000dEaD",
      chainId: 19480,
      nonce: "abcdef0123456789",
      issuedAt: "2026-12-24T00:00:00.000Z",
    });
    expect(msg).toContain("Chain ID: 19480");
    expect(msg).toContain("Nonce: abcdef0123456789");
    expect(msg).toContain("zero gas");
  });
});

describe("Claimable Gift Links crypto proof", () => {
  it("produces front-run-protected claim signatures matching claimSigner", async () => {
    const { secretKey, giftId, claimSigner } = generateGiftClaimPair();
    const vaultAddress = "0x1111111111111111111111111111111111111111" as const;
    const recipient = "0x2222222222222222222222222222222222222222" as const;

    const sig = await signGiftClaim({
      secretKey,
      chainId: 19480,
      vaultAddress,
      giftId,
      recipient,
    });

    expect(sig.v === 27 || sig.v === 28).toBe(true);
    const innerHash = keccak256(
      encodePacked(
        ["uint256", "address", "bytes32", "address"],
        [19480n, vaultAddress, giftId, recipient]
      )
    );
    const recovered = await recoverMessageAddress({
      message: { raw: innerHash },
      signature: serializeSignature({ r: sig.r, s: sig.s, v: BigInt(sig.v) }),
    });
    expect(recovered.toLowerCase()).toBe(claimSigner.toLowerCase());
  });
});
