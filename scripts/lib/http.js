/** Downloads with a timeout and a few retries (built-in fetch, no dependencies). */

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

export async function fetchText(url, { attempts = 3, pause = 3000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return await res.text();
      const error = new Error(`HTTP ${res.status} for ${url}`);
      // A refusal does not change by asking again; only retry server trouble.
      error.final = res.status < 500 && res.status !== 429;
      throw error;
    } catch (error) {
      if (error.final || attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, pause * attempt));
    }
  }
}
