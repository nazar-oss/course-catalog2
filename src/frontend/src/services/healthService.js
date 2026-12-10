export async function getApiHealth(signal) {
  const response = await fetch('/api/health', { signal });

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  return response.json();
}
