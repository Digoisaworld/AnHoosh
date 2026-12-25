import { createPublicKey, verify as verifyData } from "node:crypto";
import type { FastifyRequest, FastifyReply } from "fastify";
import type { Pool } from "pg";

export type AuthClaims = {
  sub: string;
  email: string;
  role: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  picture?: string;
  accountType?: "guest" | "google";
};

const decode = (value: string) => JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
let cachedPublicKey: ReturnType<typeof createPublicKey> | undefined;

function publicKey() {
  const encoded = process.env.IDENTITY_PUBLIC_KEY_B64;
  if (!encoded) throw new Error("IDENTITY_PUBLIC_KEY_B64 must be configured");
  if (!cachedPublicKey) {
    cachedPublicKey = createPublicKey({
      key: Buffer.from(encoded, "base64"),
      format: "der",
      type: "spki",
    });
  }
  return cachedPublicKey;
}

export function verifyIdentityToken(token: string): AuthClaims | null {
  try {
    const [headerPart, payloadPart, signaturePart] = token.split(".");
    if (!headerPart || !payloadPart || !signaturePart) return null;
    const header = decode(headerPart);
    if (header.alg !== "EdDSA" || header.typ !== "JWT") return null;
    const signingInput = Buffer.from(`${headerPart}.${payloadPart}`);
    if (!verifyData(null, signingInput, publicKey(), Buffer.from(signaturePart, "base64url"))) return null;

    const claims = decode(payloadPart) as AuthClaims;
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.iss !== (process.env.IDENTITY_ISSUER ?? "anhoosh") ||
      claims.aud !== (process.env.IDENTITY_AUDIENCE ?? "anhoosh") ||
      claims.exp <= now ||
      claims.iat > now + 60 ||
      claims.exp > claims.iat + (claims.accountType === "guest" ? 86400 : 7200) ||
      !claims.sub ||
      !claims.role
    ) return null;
    return claims;
  } catch {
    return null;
  }
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const authorization = req.headers.authorization;
  const claims = authorization?.startsWith("Bearer ")
    ? verifyIdentityToken(authorization.slice(7))
    : null;
  if (!claims) return reply.code(401).send({ error: "unauthorized" });
  (req as any).auth = claims;
}

export async function requireGoogleAuth(req: FastifyRequest, reply: FastifyReply) {
  await requireAuth(req, reply);
  if (reply.sent) return;
  const claims = (req as any).auth as AuthClaims;
  if (claims.accountType === "guest" || claims.role === "guest") {
    return reply.code(403).send({ error: "google_sign_in_required" });
  }
}

export async function requireAdminInternal(_req: FastifyRequest, reply: FastifyReply) {
  const expected = process.env.HOOSH_INTERNAL_TOKEN?.trim();
  const supplied = String(_req.headers["x-admin-service-token"] ?? "").trim();
  if (!expected || supplied !== expected) {
    return reply.code(401).send({ error: "unauthorized" });
  }
}

export async function ensureHooshUser(pool: Pool, auth: AuthClaims) {
  const displayName = auth.email.split("@")[0] || "AnHoosh user";
  const result = await pool.query(
    "INSERT INTO hoosh_users(identity_id,email,display_name,role) VALUES($1,$2,$3,$4) ON CONFLICT(identity_id) DO UPDATE SET email=EXCLUDED.email,role=EXCLUDED.role RETURNING id",
    [auth.sub, auth.email, displayName, auth.role],
  );
  return result.rows[0].id;
}
