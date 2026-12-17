import { createRemoteJWKSet, jwtVerify } from "jose";
import { unauthorized, forbidden } from "../utils/httpError.js";
import { oid } from "../utils/helpers.js";

/**
 * How authentication works
 * 1. The Next.js app runs Better Auth (email/password + Google) and its JWT plugin.
 * 2. After login the browser asks Better Auth for a short lived JWT (signed with a private key).
 * 3. The browser sends it to this API as   Authorization: Bearer <jwt>
 * 4. Here we verify the signature with Better Auth's PUBLIC keys (the JWKS endpoint),
 *    check issuer, audience and expiry, and then load the user from MongoDB.
 * 5. Role and blocked status always come from the database, never from the browser.
 */
export function makeJwtVerifier(config) {
  const jwks = createRemoteJWKSet(new URL(`${config.authUrl}/api/auth/jwks`), { cooldownDuration: 30_000 });
  return async (token) => {
    const { payload } = await jwtVerify(token, jwks, { issuer: config.authUrl, audience: config.authUrl });
    return payload;
  };
}

export async function verifyToken(req, _res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) throw unauthorized("Please login first", "NO_TOKEN");
  let payload;
  try {
    payload = await req.ctx.verifyJwt(header.slice(7));
  } catch (e) {
    if (e?.code === "ERR_JWT_EXPIRED") throw unauthorized("Your session expired. Please login again.", "TOKEN_EXPIRED");
    throw unauthorized("Invalid login token", "INVALID_TOKEN");
  }
  const id = oid(String(payload.sub || ""));
  const user = id && (await req.db.collection("user").findOne({ _id: id }));
  if (!user) throw unauthorized("Account not found", "USER_NOT_FOUND");
  if (user.status === "blocked") throw forbidden("Your account is blocked. Contact the admin.", "ACCOUNT_BLOCKED");
  req.user = {
    _id: user._id, id: String(user._id), name: user.name, email: user.email, image: user.image || "",
    role: user.role || "buyer", status: user.status || "active",
  };
  next();
}

const need = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden(`Only ${roles.join(" or ")} accounts can do this`, "WRONG_ROLE");
  next();
};
export const verifyAdmin = [verifyToken, need("admin")];
export const verifySeller = [verifyToken, need("seller")];
export const verifyBuyer = [verifyToken, need("buyer")];
export const verifyAny = [verifyToken];
