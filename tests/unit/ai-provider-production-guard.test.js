import { afterEach, describe, expect, it } from 'vitest';
import { config } from '../../config/index.js';
import { getProvider } from '../../agent/ai/index.js';

const previousEnv = config.env;
const previousProvider = config.ai.provider;

afterEach(() => {
  config.env = previousEnv;
  config.ai.provider = previousProvider;
});

describe('AI provider production guard', () => {
  it('refuses the stub provider in production instead of silently simulating agent actions', () => {
    config.env = 'production';
    config.ai.provider = 'stub';
    expect(() => getProvider()).toThrow(/AI_PROVIDER=stub is disabled in production/);
  });

  it('refuses unknown providers instead of silently falling back to the stub', () => {
    config.env = 'production';
    config.ai.provider = 'unknown-provider';
    expect(() => getProvider()).toThrow(/Unsupported AI provider/);
  });

  it('keeps the stub available for isolated tests and local development', () => {
    config.env = 'test';
    config.ai.provider = 'stub';
    expect(() => getProvider()).not.toThrow();
  });
});
