// fetch with the retries the official SDKs would give us: 429 and 5xx, short backoff, abortable.
import { LlmError } from "./types.ts";

export async function postJson(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal, who: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
    } catch (err) {
      if (signal.aborted) throw err;
      if (attempt < 2) {
        await wait(1500 * (attempt + 1), signal);
        continue;
      }
      throw new LlmError(`Couldn't reach ${who}.`);
    }
    if (res.ok) return res.json();
    const text = await res.text().catch(() => "");
    // Free tiers (Groq's especially) answer 429 with a retry-after of several seconds: wait it out
    // a few times before giving up. 5xx gets two quick retries.
    const limit = res.status === 429 ? 5 : 2;
    if ((res.status === 429 || res.status >= 500) && attempt < limit) {
      const after = Number(res.headers.get("retry-after"));
      await wait(after > 0 && after <= 60 ? after * 1000 + 250 : 2000 * (attempt + 1), signal);
      continue;
    }
    throw new LlmError(describe(res.status, text, who));
  }
}

export async function getJson(url: string, headers: Record<string, string>, who: string): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new LlmError(`Couldn't reach ${who} to check the key. Check your connection.`);
  }
  if (res.ok) return res.json();
  throw new LlmError(describe(res.status, await res.text().catch(() => ""), who));
}

function describe(status: number, text: string, who: string) {
  let msg = "";
  try {
    const j = JSON.parse(text);
    msg = j.error?.message ?? j.message ?? "";
  } catch {
    msg = text.slice(0, 160);
  }
  if (status === 401 || status === 403 || /api key not valid|invalid api key|incorrect api key/i.test(msg)) return `${who} rejected the API key.`;
  if (status === 429) return `${who} rate limit or quota reached${msg ? `: ${msg.slice(0, 140)}` : ""}.`;
  return `${who} error ${status}${msg ? `: ${msg.slice(0, 200)}` : ""}`;
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });
}
