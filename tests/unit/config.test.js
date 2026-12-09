import { describe, it, expect, afterEach, vi } from 'vitest';

const ORIGINAL_ENV = { ...process.env };

describe('config', () => {
afterEach(() => {
process.env = { ...ORIGINAL_ENV };
vi.resetModules();
});

it('defaults to the test stub only in NODE_ENV=test', async () => {
process.env.NODE_ENV = 'test';
delete process.env.AI_PROVIDER;

const { config, validate } = await import('../../config/index.js');
expect(config.ai.provider).toBe('stub');
expect(validate()).toEqual([]);

});

it('defaults to a real provider outside test mode and fails validation without credentials', async () => {
process.env.NODE_ENV = 'development';
delete process.env.AI_PROVIDER;
delete process.env.CF_ACCOUNT_ID;
delete process.env.CF_API_TOKEN;

const { config, validate } = await import('../../config/index.js');
expect(config.ai.provider).toBe('cloudflare');
expect(validate()).toEqual(expect.arrayContaining([
  expect.stringContaining('CF_ACCOUNT_ID'),
  expect.stringContaining('CF_API_TOKEN'),
]));

});

it('rejects an explicit stub outside test unless the local-only override is set', async () => {
process.env.NODE_ENV = 'development';
process.env.AI_PROVIDER = 'stub';
delete process.env.AI_ALLOW_STUB;
const { validate } = await import('../../config/index.js');
expect(validate().some((problem) => problem.includes('AI_PROVIDER=stub is only allowed'))).toBe(true);
process.env.AI_ALLOW_STUB = 'true';
vi.resetModules();
const { validate: validateOverride } = await import('../../config/index.js');
expect(validateOverride()).toEqual([]);

});

it('validate() flags missing Cloudflare credentials', async () => {
process.env.AI_PROVIDER = 'cloudflare';
delete process.env.CF_ACCOUNT_ID;
delete process.env.CF_API_TOKEN;

vi.resetModules();
const { validate } = await import('../../config/index.js');
const problems = validate();

expect(problems.some((p) => p.includes('CF_ACCOUNT_ID'))).toBe(true);
expect(problems.some((p) => p.includes('CF_API_TOKEN'))).toBe(true);

});

it('validate() passes when Cloudflare credentials are present', async () => {
process.env.AI_PROVIDER = 'cloudflare';
process.env.CF_ACCOUNT_ID = 'acct123';
process.env.CF_API_TOKEN = 'tok123';

vi.resetModules();
const { validate } = await import('../../config/index.js');

expect(validate()).toEqual([]);

});


it('validate() rejects the stub provider in production', async () => {
  process.env.NODE_ENV = 'production';
  process.env.AI_PROVIDER = 'stub';
  vi.resetModules();
  const { validate } = await import('../../config/index.js');
  expect(validate().some((p) => p.includes('AI_PROVIDER=stub is only allowed'))).toBe(true);
});

it('validate() permits the stub provider in test environments', async () => {
  process.env.NODE_ENV = 'test';
  process.env.AI_PROVIDER = 'stub';
  vi.resetModules();
  const { validate } = await import('../../config/index.js');
  expect(validate()).toEqual([]);
});

it('redact() masks secret-shaped keys recursively', async () => {
const { redact } = await import('../../config/index.js');

const out = redact({
  apiToken: 'super-secret',
  nested: {
    password: 'p@ss',
    ok: 'fine',
  },
});

expect(out.apiToken).toBe('[REDACTED]');
expect(out.nested.password).toBe('[REDACTED]');
expect(out.nested.ok).toBe('fine');

});
});
