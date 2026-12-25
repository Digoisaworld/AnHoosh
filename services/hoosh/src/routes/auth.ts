import {
  createHash,
  createHmac,
  createPrivateKey,
  randomBytes,
  randomUUID,
  sign as signData,
  timingSafeEqual,
} from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { requireAuth, type AuthClaims } from "../auth.js";

const b64url = (value: Buffer | string) => Buffer.from(value).toString("base64url");
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const stateCookie = "anhoosh_oauth_state";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name}_NOT_CONFIGURED`);
  return value;
}

function cookies(request: FastifyRequest) {
  return Object.fromEntries(
    String(request.headers.cookie ?? "")
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part): [string, string] => {
        const index = part.indexOf("=");
        return index < 0 ? [part, ""] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
      }),
  ) as Record<string, string>;
}

function signedState(state: string) {
  return createHmac("sha256", required("OAUTH_STATE_SECRET")).update(state).digest("base64url");
}

function validState(cookieValue: string | undefined, returnedState: string) {
  if (!cookieValue || !returnedState) return false;
  const [state, signature] = cookieValue.split(".");
  if (!state || !signature || state !== returnedState) return false;
  const expected = Buffer.from(signedState(state));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function cookieHeader(value: string, maxAge: number) {
  const secure = process.env.OAUTH_COOKIE_SECURE !== "false" ? "; Secure" : "";
  return `${stateCookie}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

function issueAccessToken(claims: Omit<AuthClaims, "iss" | "aud" | "iat" | "exp">, lifetimeSeconds = 3600) {
  const encodedKey = required("IDENTITY_PRIVATE_KEY_B64");
  const privateKey = createPrivateKey({
    key: Buffer.from(encodedKey, "base64"),
    format: "der",
    type: "pkcs8",
  });
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    ...claims,
    iss: process.env.IDENTITY_ISSUER ?? "anhoosh",
    aud: process.env.IDENTITY_AUDIENCE ?? "anhoosh",
    iat: now,
    exp: now + lifetimeSeconds,
  }));
  const input = `${header}.${payload}`;
  const signature = signData(null, Buffer.from(input), privateKey).toString("base64url");
  return `${input}.${signature}`;
}

async function googleUserInfo(accessToken: string) {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const data = await response.json() as any;
  if (!response.ok || !data.sub || !data.email || data.email_verified !== true) {
    throw new Error("GOOGLE_ACCOUNT_VERIFICATION_FAILED");
  }
  return data as { sub: string; email: string; email_verified: boolean; name?: string; picture?: string };
}

export function registerAuthRoutes(app: FastifyInstance, pool: Pool) {
  app.post("/api/auth/guest", async (request, reply) => {
    const ipHash = sha256(String(request.ip ?? "unknown"));
    const rate = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM anhoosh_guest_sessions WHERE ip_hash=$1 AND created_at>NOW()-INTERVAL '1 hour'",
      [ipHash],
    );
    if (Number(rate.rows[0]?.count ?? 0) >= 15) {
      return reply.code(429).send({ error: "guest_session_rate_limited" });
    }

    const identityId = randomUUID();
    await pool.query(
      "INSERT INTO hoosh_users(identity_id,email,display_name,role) VALUES($1,NULL,'مهمان','guest')",
      [identityId],
    );
    await pool.query(
      "INSERT INTO anhoosh_guest_sessions(identity_id,ip_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '24 hours')",
      [identityId, ipHash],
    );
    const accessToken = issueAccessToken({
      sub: identityId,
      email: "guest@anonymous.invalid",
      role: "guest",
      accountType: "guest",
    }, 86400);
    reply.header("Cache-Control", "no-store");
    return { accessToken, tokenType: "Bearer", expiresIn: 86400, accountType: "guest" };
  });

  app.get("/api/auth/google", async (_request, reply) => {
    const clientId = required("GOOGLE_CLIENT_ID");
    const redirectUri = required("GOOGLE_REDIRECT_URI");
    const state = randomBytes(32).toString("base64url");
    reply.header("Set-Cookie", cookieHeader(`${state}.${signedState(state)}`, 600));
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
    }).toString();
    return reply.redirect(url.toString());
  });

  app.get("/api/auth/google/callback", async (request, reply) => {
    const query = request.query as { code?: string; state?: string; error?: string };
    const stateCookieValue = cookies(request)[stateCookie];
    reply.header("Set-Cookie", cookieHeader("", 0));
    if (query.error) return reply.code(400).send({ error: "google_oauth_cancelled" });
    if (!query.code || !validState(stateCookieValue, query.state ?? "")) {
      return reply.code(400).send({ error: "invalid_oauth_state" });
    }

    const form = new URLSearchParams({
      code: query.code,
      client_id: required("GOOGLE_CLIENT_ID"),
      client_secret: required("GOOGLE_CLIENT_SECRET"),
      redirect_uri: required("GOOGLE_REDIRECT_URI"),
      grant_type: "authorization_code",
    });
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const tokenData = await tokenResponse.json() as any;
    if (!tokenResponse.ok || !tokenData.access_token) {
      return reply.code(401).send({ error: "google_token_exchange_failed" });
    }

    const google = await googleUserInfo(String(tokenData.access_token));
    const identity = await pool.query<{ id: string; email: string; display_name: string; picture_url: string | null }>(
      "INSERT INTO anhoosh_identities(id,google_sub,email,display_name,picture_url) VALUES($1,$2,$3,$4,$5) ON CONFLICT(google_sub) DO UPDATE SET email=EXCLUDED.email,display_name=EXCLUDED.display_name,picture_url=EXCLUDED.picture_url,updated_at=NOW() RETURNING id,email,display_name,picture_url",
      [randomUUID(), google.sub, google.email, google.name ?? google.email.split("@")[0], google.picture ?? null],
    );
    const user = identity.rows[0];
    await pool.query(
      "INSERT INTO hoosh_users(identity_id,email,display_name,avatar_url,role) VALUES($1,$2,$3,$4,'user') ON CONFLICT(identity_id) DO UPDATE SET email=EXCLUDED.email,display_name=EXCLUDED.display_name,avatar_url=EXCLUDED.avatar_url,updated_at=NOW()",
      [user.id, user.email, user.display_name, user.picture_url],
    );

    const oneTimeCode = randomBytes(32).toString("base64url");
    await pool.query(
      "INSERT INTO anhoosh_oauth_codes(code_hash,identity_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '2 minutes')",
      [sha256(oneTimeCode), user.id],
    );
    const frontend = new URL(process.env.FRONTEND_ORIGIN ?? "http://localhost:5173");
    frontend.searchParams.set("code", oneTimeCode);
    return reply.redirect(frontend.toString());
  });

  app.post("/api/auth/exchange", async (request, reply) => {
    const code = typeof (request.body as any)?.code === "string" ? (request.body as any).code.trim() : "";
    if (code.length < 30 || code.length > 200) return reply.code(400).send({ error: "invalid_exchange_code" });
    const consumed = await pool.query<{ identity_id: string }>(
      "UPDATE anhoosh_oauth_codes SET consumed_at=NOW() WHERE code_hash=$1 AND consumed_at IS NULL AND expires_at>NOW() RETURNING identity_id",
      [sha256(code)],
    );
    if (!consumed.rows[0]) return reply.code(401).send({ error: "exchange_code_expired_or_used" });
    const user = await pool.query<{ id: string; email: string; display_name: string; avatar_url: string | null; role: string }>(
      "SELECT identity_id AS id,email,display_name,avatar_url,role FROM hoosh_users WHERE identity_id=$1 AND status='active'",
      [consumed.rows[0].identity_id],
    );
    if (!user.rows[0]) return reply.code(401).send({ error: "identity_not_active" });
    const profile = user.rows[0];
    const accessToken = issueAccessToken({
      sub: profile.id,
      email: profile.email,
      role: profile.role,
      picture: profile.avatar_url ?? undefined,
      accountType: "google",
    });
    reply.header("Cache-Control", "no-store");
    return { accessToken, tokenType: "Bearer", expiresIn: 3600, accountType: "google", profile };
  });

  app.get("/api/auth/me", { preHandler: requireAuth }, async (request) => {
    const claims = (request as FastifyRequest & { auth: AuthClaims }).auth;
    const profile = await pool.query(
      "SELECT identity_id,email,display_name,avatar_url,role,status FROM hoosh_users WHERE identity_id=$1",
      [claims.sub],
    );
    return { accountType: claims.accountType ?? "google", profile: profile.rows[0] ?? null };
  });
}
