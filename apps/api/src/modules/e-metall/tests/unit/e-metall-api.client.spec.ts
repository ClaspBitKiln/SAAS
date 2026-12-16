import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HttpEMetallApiClient } from '../../infrastructure/e-metall-api.client';

describe('HttpEMetallApiClient', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = {
      ...env,
      EMETALL_ENABLED: 'false',
      EMETALL_API_KEY: '',
      EMETALL_API_BASE_URL: 'https://api.e-metall.example/v1',
    };
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    process.env = env;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('filter returns NOT_CONFIGURED when disabled', async () => {
    const client = new HttpEMetallApiClient();
    const result = await client.filter({ rawText: 'нужен лист 10мм' });
    expect(result.status).toBe('NOT_CONFIGURED');
    expect(result.relevant).toBe(false);
  });

  it('parse returns empty lines when disabled', async () => {
    const client = new HttpEMetallApiClient();
    const result = await client.parse({ rawText: 'ГОСТ 19903 лист 10х1500х6000' });
    expect(result.status).toBe('NOT_CONFIGURED');
    expect(result.lines).toEqual([]);
  });

  it('search returns empty offers when disabled', async () => {
    const client = new HttpEMetallApiClient();
    const result = await client.search({ lines: [{ steelGrade: '09Г2С', thickness: '10' }] });
    expect(result.status).toBe('NOT_CONFIGURED');
    expect(result.offers).toEqual([]);
  });

  it('preserves provider-level ERROR on a successful HTTP response', async () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = 'test-key';
    process.env.EMETALL_API_BASE_URL = 'https://api.e-metall.ru/v1';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'ERROR', offers: [], message: 'provider failed' }),
    }));

    const result = await new HttpEMetallApiClient().search({ lines: [] });
    expect(result.status).toBe('ERROR');
  });

  it('preserves provider-level NOT_CONFIGURED instead of forcing OK', async () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = 'test-key';
    process.env.EMETALL_API_BASE_URL = 'https://api.e-metall.ru/v1';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'NOT_CONFIGURED', offers: [] }),
    }));

    const result = await new HttpEMetallApiClient().search({ lines: [] });
    expect(result.status).toBe('NOT_CONFIGURED');
  });

  it('returns ERROR for a malformed successful HTTP response', async () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = 'test-key';
    process.env.EMETALL_API_BASE_URL = 'https://api.e-metall.ru/v1';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ offers: [] }),
    }));

    const result = await new HttpEMetallApiClient().search({ lines: [] });
    expect(result.status).toBe('ERROR');
  });
});
