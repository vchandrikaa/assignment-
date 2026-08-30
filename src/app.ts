import Fastify from 'fastify';
import { z } from 'zod';
import { LinkedInProvider, PublicAccessDeniedError } from './providers/linkedin-provider.js';
import type { ProfileProvider } from './providers/profile-provider.js';

const requestSchema = z.object({
  profileUrl: z.string().url().refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'linkedin.com' || url.hostname.endsWith('.linkedin.com')) && url.pathname.startsWith('/in/');
  }, 'profileUrl must be an HTTPS LinkedIn /in/ profile URL'),
});

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 20);

function normaliseProfileUrl(value: string): string {
  const url = new URL(value);
  url.search = '';
  url.hash = '';
  return url.toString();
}

export function buildApp(provider: ProfileProvider = new LinkedInProvider()) {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true });
  const requests = new Map<string, { count: number; resetAt: number }>();

  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'POST' || request.url !== '/v1/profiles') return;
    const configuredKey = process.env.API_KEY;
    if (configuredKey && request.headers['x-api-key'] !== configuredKey) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
    const now = Date.now();
    const bucket = requests.get(request.ip);
    if (!bucket || bucket.resetAt <= now) {
      requests.set(request.ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
      return;
    }
    if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) {
      return reply.code(429).header('retry-after', String(Math.ceil((bucket.resetAt - now) / 1000))).send({ error: 'Rate limit exceeded' });
    }
    bucket.count += 1;
  });
  app.get('/health', async () => ({ status: 'ok' }));
  app.post('/v1/profiles', async (request, reply) => {
    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid request', details: parsed.error.flatten() });
    try {
      return await provider.getProfile(normaliseProfileUrl(parsed.data.profileUrl));
    } catch (error) {
      request.log.error(error);
      if (error instanceof PublicAccessDeniedError) {
        return reply.code(403).send({
          error: 'Anonymous access denied by LinkedIn',
          message: 'This profile is not available through LinkedIn without an authorized session.',
        });
      }
      return reply.code(502).send({ error: 'Profile retrieval failed' });
    }
  });
  return app;
}
