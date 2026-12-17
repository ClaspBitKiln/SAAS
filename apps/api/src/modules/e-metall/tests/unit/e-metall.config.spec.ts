import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { isEMetallConfigured, loadEMetallConfig } from '../../infrastructure/e-metall.config';

describe('EMetallConfig', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
  });

  afterEach(() => {
    process.env = env;
  });

  it('returns not configured when disabled', () => {
    process.env.EMETALL_ENABLED = 'false';
    process.env.EMETALL_API_KEY = 'secret';
    process.env.EMETALL_API_BASE_URL = 'https://api.e-metall.ru/v1';
    expect(isEMetallConfigured(loadEMetallConfig())).toBe(false);
  });

  it('returns configured when enabled with key and valid HTTPS endpoint', () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = 'secret';
    process.env.EMETALL_API_BASE_URL = 'https://api.e-metall.ru/v1';
    expect(isEMetallConfigured(loadEMetallConfig())).toBe(true);
  });

  it('rejects the example placeholder endpoint', () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = 'secret';
    delete process.env.EMETALL_API_BASE_URL;
    expect(isEMetallConfigured(loadEMetallConfig())).toBe(false);
  });

  it('rejects an invalid endpoint and a blank key', () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = '   ';
    process.env.EMETALL_API_BASE_URL = 'not-a-url';
    expect(isEMetallConfigured(loadEMetallConfig())).toBe(false);
  });

  it('allows localhost HTTP for local development', () => {
    process.env.EMETALL_ENABLED = 'true';
    process.env.EMETALL_API_KEY = 'secret';
    process.env.EMETALL_API_BASE_URL = 'http://localhost:3001/v1';
    expect(isEMetallConfigured(loadEMetallConfig())).toBe(true);
  });
});
