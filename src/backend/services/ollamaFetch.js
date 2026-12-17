const ATTEMPT_TIMEOUT_MS = 90_000;
const MAX_RETRY_ATTEMPTS = 2;
const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_COOLDOWN_MS = 30_000;

let consecutiveFailures = 0;
let circuitOpenUntil = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

export async function fetchOllamaWithResilience(url, options = {}) {
  if (Date.now() < circuitOpenUntil) {
    const err = new Error('Ollama circuit breaker is open');
    err.code = 'OLLAMA_CIRCUIT_OPEN';
    throw err;
  }

  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRY_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });

      if (!response.ok && isRetryableStatus(response.status) && attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(1000 * (attempt + 1));
        continue;
      }

      if (response.ok) {
        consecutiveFailures = 0;
      }
      return response;
    } catch (err) {
      lastError = err;
      const isTimeoutOrNetwork =
        err.name === 'TimeoutError' ||
        err.name === 'AbortError' ||
        err.cause?.code === 'ECONNREFUSED' ||
        err.message?.includes('fetch failed');

      if (isTimeoutOrNetwork && attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      break;
    }
  }

  consecutiveFailures += 1;
  if (consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
    circuitOpenUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
  }
  throw lastError || new Error('Ollama request failed');
}
