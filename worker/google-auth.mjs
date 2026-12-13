// Pure Google OAuth 2.0 / OIDC helpers used by worker/index.mjs.

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export function buildGoogleAuthUrl({ clientId, origin, state }) {
  const cleanOrigin = String(origin || "").replace(/\/$/, "");
  const target = new URL(GOOGLE_AUTH_URL);
  target.searchParams.set("client_id", String(clientId || ""));
  target.searchParams.set("redirect_uri", `${cleanOrigin}/auth/google/callback`);
  target.searchParams.set("response_type", "code");
  target.searchParams.set("scope", "openid email profile");
  target.searchParams.set("state", String(state || ""));
  target.searchParams.set("prompt", "select_account");
  return target.href;
}

export async function exchangeGoogleCode({
  code,
  clientId,
  clientSecret,
  origin,
  fetchImpl = fetch,
}) {
  const cleanOrigin = String(origin || "").replace(/\/$/, "");
  const form = new URLSearchParams({
    code: String(code || ""),
    client_id: String(clientId || ""),
    client_secret: String(clientSecret || ""),
    redirect_uri: `${cleanOrigin}/auth/google/callback`,
    grant_type: "authorization_code",
  });

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "vendor-exit",
    },
    body: form.toString(),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body || !body.access_token) {
    const reason =
      (body && (body.error_description || body.error)) ||
      `HTTP ${res.status || "error"}`;
    return { ok: false, error: String(reason) };
  }

  return { ok: true, accessToken: String(body.access_token) };
}

export async function fetchGoogleUser({ accessToken, fetchImpl = fetch }) {
  const res = await fetchImpl(GOOGLE_USERINFO_URL, {
    headers: {
      authorization: `Bearer ${String(accessToken || "")}`,
      accept: "application/json",
      "user-agent": "vendor-exit",
    },
  });

  if (!res.ok) {
    return { ok: false, error: "Google sent no account. Try again." };
  }

  const profile = await res.json().catch(() => null);
  if (!profile || !profile.sub) {
    return { ok: false, error: "Google sent no account. Try again." };
  }

  const verifiedEmail =
    typeof profile.email === "string" && profile.email_verified === true
      ? profile.email.trim()
      : "";
  const name = String(profile.name || verifiedEmail || "Google user").trim();

  return {
    ok: true,
    user: {
      sub: `google:${String(profile.sub)}`,
      login: verifiedEmail,
      name,
    },
  };
}
