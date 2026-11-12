import jwt from "jsonwebtoken";

const JWT_ISSUER = "medihub-api";
const JWT_AUDIENCE = "medihub-client";

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  }
  return secret;
}

export function createSessionToken(accountId) {
  return jwt.sign({ userId: accountId }, getJwtSecret(), {
    expiresIn: "7d",
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

export function verifySessionToken(token) {
  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    return typeof payload.userId === "string" ? payload.userId : null;
  } catch {
    return null;
  }
}

export function getAuth(req) {
  const authorization = req.headers.authorization || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return { userId: match ? verifySessionToken(match[1]) : null };
}
