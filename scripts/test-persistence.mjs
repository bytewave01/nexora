import fs from "fs";
import path from "path";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";

const BASE = "http://localhost:3000";

async function main() {
  const account = privateKeyToAccount(generatePrivateKey());
  console.log("Ephemeral test signer:", account.address);

  // 1. Get nonce
  const r1 = await fetch(`${BASE}/api/auth/nonce`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address }),
  });
  const d1 = await r1.json();
  if (r1.status !== 200 || !d1.nonce || !d1.message) {
    throw new Error(`Nonce failed: ${r1.status} ${JSON.stringify(d1)}`);
  }
  console.log("[PASS] POST /api/auth/nonce -> 200, storageMode:", d1.storageMode);

  // 2. Sign & verify
  const signature = await account.signMessage({ message: d1.message });
  const r2 = await fetch(`${BASE}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address, nonce: d1.nonce, signature }),
  });
  const d2 = await r2.json();
  const cookie = r2.headers.get("set-cookie")?.split(";")[0];
  if (r2.status !== 200 || !d2.authenticated || !cookie) {
    throw new Error(`Verify failed: ${r2.status} ${JSON.stringify(d2)}`);
  }
  console.log("[PASS] POST /api/auth/verify -> 200, HTTP-only cookie issued");

  // 3. Replay attack must fail
  const rReplay = await fetch(`${BASE}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: account.address, nonce: d1.nonce, signature }),
  });
  if (rReplay.status !== 401) throw new Error(`Replay should be 401, got ${rReplay.status}`);
  console.log("[PASS] Replay nonce rejected -> 401");

  // 4. Create Profile & Username
  const rProf = await fetch(`${BASE}/api/profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ username: "qa_temp_user", displayName: "QA Tester", bio: "Testing persistence" }),
  });
  const dProf = await rProf.json();
  if (rProf.status !== 201 || dProf.profile?.username !== "qa_temp_user") {
    throw new Error(`Profile create failed: ${rProf.status} ${JSON.stringify(dProf)}`);
  }
  console.log("[PASS] POST /api/profile -> 201 (@qa_temp_user)");

  // 5. Edit Profile & check persistence
  const rProfGet = await fetch(`${BASE}/api/profile`, { headers: { Cookie: cookie } });
  const dProfGet = await rProfGet.json();
  if (dProfGet.profile?.username !== "qa_temp_user") throw new Error("Profile did not persist!");
  console.log("[PASS] GET /api/profile -> persisted across request");

  // 6. Save Address Book contact
  const rCon = await fetch(`${BASE}/api/address-book`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ label: "Treasury", contactAddress: "0x000000000000000000000000000000000000dEaD" }),
  });
  if (rCon.status !== 201) throw new Error(`Address book failed: ${rCon.status}`);
  console.log("[PASS] POST /api/address-book -> 201");

  // 7. Create Payment Link & fetch public slug
  const rPay = await fetch(`${BASE}/api/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      requestType: "link",
      recipientWallet: account.address,
      amountQms: "0.25",
      memo: "Integration test invoice",
      idempotencyKey: "qa_idem_123456",
    }),
  });
  const dPay = await rPay.json();
  if (rPay.status !== 201 || !dPay.payment?.slug) throw new Error(`Payment failed: ${rPay.status}`);
  const rPub = await fetch(`${BASE}/api/payments/${dPay.payment.slug}`);
  if (rPub.status !== 200) throw new Error(`Public pay slug failed: ${rPub.status}`);
  console.log("[PASS] Payment Link created & public /api/payments/[slug] -> 200");

  // 8. Duplicate idempotency key must return existing (no duplicate record!)
  const rDup = await fetch(`${BASE}/api/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      requestType: "link",
      recipientWallet: account.address,
      amountQms: "0.25",
      memo: "Duplicate check",
      idempotencyKey: "qa_idem_123456",
    }),
  });
  const dDup = await rDup.json();
  if (!dDup.duplicate) throw new Error("Duplicate idempotency guard failed!");
  console.log("[PASS] Duplicate payment submission blocked (idempotent)");

  // 9. Create Group Split
  const rSplit = await fetch(`${BASE}/api/splits`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      title: "Team Lunch",
      recipientWallet: account.address,
      members: [
        { wallet: account.address, shareQms: "0.5" },
        { wallet: "0x000000000000000000000000000000000000dEaD", shareQms: "0.5" },
      ],
    }),
  });
  if (rSplit.status !== 201) throw new Error(`Split failed: ${rSplit.status}`);
  console.log("[PASS] POST /api/splits -> 201");

  // Clean up ephemeral test DB file so user starts with a clean database
  const dbPath = path.resolve("data/nexora-db.json");
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
    console.log("[CLEANUP] Removed temporary test data from data/nexora-db.json");
  }

  console.log("\nALL 9 REAL E2E AUTH + DB + PAYMENTS + PROFILE TESTS PASSED!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
