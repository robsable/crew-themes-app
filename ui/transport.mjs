// Crew Themes ui/transport.mjs - the SDK's scoped api when the host provides one, else same-origin fetch.
// ---------------------------------------------------------------------------
// Transport: the SDK's scoped api when the host provides one, else same-origin fetch.
// Every call returns {ok, status, body}; nothing throws.
// ---------------------------------------------------------------------------
export async function rawFetch(path, method = "GET", body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120000);
  try {
    const res = await fetch(path, { method, credentials: "same-origin", signal: ctrl.signal,
      headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = { error: text.slice(0, 300) || `HTTP ${res.status}` }; }
    return { ok: res.ok, status: res.status, body: parsed };
  } catch (exc) {
    return { ok: false, status: 0, body: { error: exc?.name === "AbortError" ? `timed out: ${method} ${path}` : String(exc) } };
  } finally {
    clearTimeout(timer);
  }
}

export function makeTransport(api) {
  const viaSdk = async (path, method, body) => {
    try {
      let out;
      if (method === "GET" && typeof api?.get === "function") out = await api.get(path);
      else if (method === "POST" && typeof api?.post === "function") out = await api.post(path, body);
      else return rawFetch(path, method, body);
      if (out && typeof out.json === "function") return { ok: out.ok !== false, status: out.status ?? 200, body: await out.json().catch(() => ({})) };
      return { ok: true, status: 200, body: out };
    } catch (exc) {
      const m = /API (\d{3}): ([\s\S]*)$/.exec(String(exc?.message || exc));
      if (m) { let b; try { b = JSON.parse(m[2]); } catch { b = { error: m[2].slice(0, 300) }; } return { ok: false, status: Number(m[1]), body: b }; }
      return rawFetch(path, method, body);
    }
  };
  const call = api ? viaSdk : rawFetch;
  return { get: (p) => call(p, "GET"), post: (p, b) => call(p, "POST", b), put: (p, b) => rawFetch(p, "PUT", b), del: (p) => rawFetch(p, "DELETE") };
}

export const errText = (r) => r?.body?.error || r?.body?.message || `HTTP ${r?.status}`;

// Upload a file as the raw request body (the gateway's /api/themes/install-zip takes the
// archive itself). Same {ok, status, body} shape; never throws.
export async function upload(path, blob, type = "application/zip") {
  try {
    const res = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": type }, body: blob });
    const text = await res.text();
    let body; try { body = JSON.parse(text); } catch { body = { error: text.slice(0, 300) || `HTTP ${res.status}` }; }
    return { ok: res.ok, status: res.status, body };
  } catch (exc) {
    return { ok: false, status: 0, body: { error: String(exc) } };
  }
}
