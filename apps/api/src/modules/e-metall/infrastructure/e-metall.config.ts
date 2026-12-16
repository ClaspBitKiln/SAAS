export interface EMetallConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
}

export function loadEMetallConfig(): EMetallConfig {
  const apiKey = process.env.EMETALL_API_KEY ?? '';
  const enabled = process.env.EMETALL_ENABLED === 'true';
  return {
    enabled,
    baseUrl: process.env.EMETALL_API_BASE_URL ?? 'https://api.e-metall.example/v1',
    apiKey,
    webhookSecret: process.env.EMETALL_WEBHOOK_SECRET ?? '',
  };
}

function isValidEMetallBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    const isLocalHttp =
      url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !isLocalHttp) return false;
    if (url.hostname.endsWith('.example') || url.hostname === 'example.com') return false;
    return Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isEMetallConfigured(config: EMetallConfig): boolean {
  return (
    config.enabled &&
    config.apiKey.trim().length > 0 &&
    isValidEMetallBaseUrl(config.baseUrl)
  );
}
