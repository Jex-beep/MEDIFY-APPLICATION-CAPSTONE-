import { resolveDataSource } from './config';

const URL = 'http://127.0.0.1:54321';
const KEY = 'public-anon-key';
const dev = { isDev: true };

describe('resolveDataSource (plan D1)', () => {
  it('defaults to supabase when both the URL and the anon key are set', () => {
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: URL, EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, dev)).toEqual({
      source: 'supabase',
      url: URL,
      anonKey: KEY,
    });
  });

  it('defaults to mock when either value is missing', () => {
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: URL }, dev)).toEqual({ source: 'mock' });
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, dev)).toEqual({ source: 'mock' });
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: ' ', EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, dev)).toEqual({
      source: 'mock',
    });
  });

  it('honours an explicit mock flag even when Supabase is configured', () => {
    const env = { EXPO_PUBLIC_DATA_SOURCE: 'mock', EXPO_PUBLIC_SUPABASE_URL: URL, EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY };
    expect(resolveDataSource(env, dev)).toEqual({ source: 'mock' });
  });

  it('ignores an invalid flag value and falls back to the default', () => {
    expect(resolveDataSource({ EXPO_PUBLIC_DATA_SOURCE: 'prod' }, dev)).toEqual({ source: 'mock' });
    const env = { EXPO_PUBLIC_DATA_SOURCE: 'x', EXPO_PUBLIC_SUPABASE_URL: URL, EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY };
    expect(resolveDataSource(env, dev).source).toBe('supabase');
  });

  it('reports a bad URL or a missing key as misconfigured', () => {
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: 'ftp://x', EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, dev).source).toBe(
      'misconfigured',
    );
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: 'not a url', EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, dev).source).toBe(
      'misconfigured',
    );
    expect(resolveDataSource({ EXPO_PUBLIC_DATA_SOURCE: 'supabase', EXPO_PUBLIC_SUPABASE_URL: URL }, dev).source).toBe(
      'misconfigured',
    );
  });

  it('strips a trailing slash from the URL', () => {
    const resolved = resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: `${URL}/`, EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, dev);
    expect(resolved.source === 'supabase' && resolved.url).toBe(URL);
  });

  it('refuses mock data outside development', () => {
    const release = { isDev: false };
    expect(resolveDataSource({}, release).source).toBe('misconfigured');
    expect(resolveDataSource({ EXPO_PUBLIC_DATA_SOURCE: 'mock' }, release).source).toBe('misconfigured');
    expect(resolveDataSource({ EXPO_PUBLIC_SUPABASE_URL: URL, EXPO_PUBLIC_SUPABASE_ANON_KEY: KEY }, release).source).toBe(
      'supabase',
    );
  });
});
