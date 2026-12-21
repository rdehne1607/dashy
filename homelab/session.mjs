// The refresh grant stays in Valkey. Only the opaque session ID reaches the browser.
async function post(action, fields) {
  const issuer = process.env.HOMEPAGE_OIDC_ISSUER?.replace(/\/+$/, "");
  if (!issuer?.startsWith("https://") || !process.env.HOMEPAGE_OIDC_CLIENT_SECRET) throw Error("Missing OIDC settings");
  return fetch(issuer + "/protocol/openid-connect/" + action, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({
      client_id: process.env.HOMEPAGE_OIDC_CLIENT_ID,
      client_secret: process.env.HOMEPAGE_OIDC_CLIENT_SECRET,
      ...fields,
    }),
  });
}
export async function active(token) {
  if (!token?.grant || !token.sub || token.client !== process.env.HOMEPAGE_OIDC_CLIENT_ID) return false;
  const response = await post("token/introspect", { token: token.grant, token_type_hint: "refresh_token" });
  if (!response.ok) throw Error("Session check unavailable");
  const status = await response.json();
  return status.active === true && status.sub === token.sub && status.client_id === token.client;
}
export async function end(token) {
  if (!token?.grant || token.client !== process.env.HOMEPAGE_OIDC_CLIENT_ID) return;
  const response = await post("logout", { refresh_token: token.grant });
  if (!response.ok) throw Error("Keycloak logout unavailable");
}

export function lifetime(tokens) {
  const remaining = Number(tokens.refresh_expires_in);
  if (!Number.isSafeInteger(remaining) || remaining <= 0) throw Error("Missing refresh lifetime");
  return Math.min(remaining, 4 * 3600);
}

// Refresh only on real dashboard activity. Never turn session checks into keepalives.
export async function renew(session) {
  const response = await post("token", { grant_type: "refresh_token", refresh_token: session.grant });
  if (response.status === 400) return null;
  if (!response.ok) throw Error("Session refresh unavailable");
  const tokens = await response.json();
  const updated = { ...session, grant: tokens.refresh_token, renewed: Date.now() };
  if (!(await active(updated))) return null;
  return { updated, ttl: lifetime(tokens) };
}
