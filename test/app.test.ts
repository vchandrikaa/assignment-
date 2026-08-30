import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { PublicAccessDeniedError } from '../src/providers/linkedin-provider.js';
import type { ProfileProvider } from '../src/providers/profile-provider.js';

const provider: ProfileProvider = { getProfile: async (sourceUrl) => ({ sourceUrl, retrievedAt: '2026-01-01T00:00:00.000Z', access: 'public', name: 'Ada Lovelace', experience: [{ title: 'Programmer', company: 'Analytical Engine' }], education: [{ school: 'University of London' }], skills: ['Mathematics'], certifications: [], languages: ['English'] }) };

describe('POST /v1/profiles', () => {
  it('returns a normalized profile', async () => {
    const app = buildApp(provider);
    const response = await app.inject({ method: 'POST', url: '/v1/profiles', payload: { profileUrl: 'https://www.linkedin.com/in/ada-lovelace/' } });
    expect(response.statusCode).toBe(200);
    expect(response.json().name).toBe('Ada Lovelace');
    expect(response.json().experience).toHaveLength(1);
  });

  it('rejects non-LinkedIn URLs', async () => {
    const app = buildApp(provider);
    const response = await app.inject({ method: 'POST', url: '/v1/profiles', payload: { profileUrl: 'https://example.com/a' } });
    expect(response.statusCode).toBe(400);
  });

  it('reports when LinkedIn refuses anonymous access', async () => {
    const denied: ProfileProvider = { getProfile: async () => { throw new PublicAccessDeniedError(); } };
    const app = buildApp(denied);
    const response = await app.inject({ method: 'POST', url: '/v1/profiles', payload: { profileUrl: 'https://www.linkedin.com/in/ada-lovelace/' } });
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('Anonymous access denied by LinkedIn');
  });
});
