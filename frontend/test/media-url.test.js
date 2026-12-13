import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDisplayMediaUrl, resolveSafeMediaUrl } from '../src/utils/mediaUrl.js';

test('same-origin relative media URLs resolve on production', () => {
  const result = resolveSafeMediaUrl(
    '/api/media/0123456789abcdef01234567.pdf',
    '/api',
    'https://eltur-coptic.vercel.app',
  );

  assert.equal(result?.href, 'https://eltur-coptic.vercel.app/api/media/0123456789abcdef01234567.pdf');
});

test('the configured local API host works during development', () => {
  const result = resolveSafeMediaUrl(
    'http://localhost:8000/api/media/0123456789abcdef01234567.jpg',
    'http://localhost:8000/api',
    'http://localhost:5173',
  );

  assert.equal(result?.origin, 'http://localhost:8000');
});

test('allowlisted Vercel Blob and API HTTPS media links are supported', () => {
  const origin = 'https://eltur-coptic.vercel.app';

  assert.equal(
    resolveSafeMediaUrl('https://abc123.public.blob.vercel-storage.com/lesson.pdf', '/api', origin)?.href,
    'https://abc123.public.blob.vercel-storage.com/lesson.pdf',
  );
  assert.equal(
    resolveSafeMediaUrl('https://eltur-coptic-api-server.vercel.app/api/media/photo.jpg', '/api', origin)?.href,
    'https://eltur-coptic-api-server.vercel.app/api/media/photo.jpg',
  );
  assert.equal(
    resolveSafeMediaUrl('https://custom-api.example.com/media/audio.mp3', 'https://custom-api.example.com/api', origin)?.href,
    'https://custom-api.example.com/media/audio.mp3',
  );
});

test('untrusted HTTPS hosts, unsafe URL schemes, and untrusted plaintext HTTP links are rejected', () => {
  const origin = 'https://eltur-coptic.vercel.app';

  for (const value of [
    'https://cdn.example.org/lesson.pdf',
    'https://evil.example.com/blob.vercel-storage.com/payload.png',
    'https://blob.vercel-storage.com.attacker.invalid/payload.png',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://attacker.invalid/payload.pdf',
  ]) {
    assert.equal(resolveSafeMediaUrl(value, '/api', origin), null, value);
  }
});

test('protected API media URLs rewrite to same-origin /api/media on production', () => {
  const url = resolveDisplayMediaUrl(
    'https://eltur-coptic-api-server.vercel.app/api/media/507f1f77bcf86cd799439011',
    '/api',
    'https://eltur-coptic.vercel.app',
  );
  assert.equal(url?.href, 'https://eltur-coptic.vercel.app/api/media/507f1f77bcf86cd799439011');
});
