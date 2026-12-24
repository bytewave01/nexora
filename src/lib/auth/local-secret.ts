import crypto from "crypto";

// Keep session signing working seamlessly in local `next start` previews too
// while still prioritizing NEXORA_SESSION_SECRET from .env.local in real prod deployments.
export const FALLBACK_EPHEMERAL_SECRET = crypto
  .createHash("sha256")
  .update(process.cwd() + "_nexora_local_session_v1")
  .digest("hex");
