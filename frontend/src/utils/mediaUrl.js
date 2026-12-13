const ALLOWED_BLOB_SUFFIX = '.blob.vercel-storage.com';

function getConfiguredBlobHost() {
  const configured = typeof import.meta !== 'undefined' && import.meta.env?.VITE_BLOB_HOST
    ? String(import.meta.env.VITE_BLOB_HOST).trim().toLowerCase()
    : '';
  if (!configured) return '';
  try {
    return configured.includes('://') ? new URL(configured).hostname.toLowerCase() : configured.replace(/\/.*$/, '');
  } catch {
    return '';
  }
}

function isAllowedMediaHost(hostname, trustedHosts) {
  const normalized = String(hostname || '').toLowerCase();
  if (!normalized) return false;
  if (trustedHosts.has(normalized)) return true;
  const configuredBlobHost = getConfiguredBlobHost();
  if (configuredBlobHost) {
    return normalized === configuredBlobHost;
  }
  return normalized.length > ALLOWED_BLOB_SUFFIX.length
    && normalized.endsWith(ALLOWED_BLOB_SUFFIX);
}

function getFallbackOrigin() {
  const configuredSiteUrl = typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL
    ? String(import.meta.env.VITE_SITE_URL).trim()
    : '';
  if (!configuredSiteUrl) return 'https://eltur-coptic.vercel.app';
  return /^[a-z][a-z\d+.-]*:\/\//i.test(configuredSiteUrl)
    ? configuredSiteUrl
    : `https://${configuredSiteUrl}`;
}

export function resolveSafeMediaUrl(value, apiBaseUrl, pageOrigin) {
  if (typeof value !== 'string' || !value.trim()) return null;

  const currentOrigin = pageOrigin
    || (typeof window !== 'undefined' ? window.location.origin : getFallbackOrigin());

  try {
    const pageUrl = new URL(currentOrigin);
    const mediaUrl = new URL(value, pageUrl);
    const apiOrigin = new URL(apiBaseUrl || '/api', pageUrl).origin;
    const trustedHttpOrigins = new Set([pageUrl.origin, apiOrigin]);
    const trustedApiHosts = new Set([
      new URL(apiOrigin).hostname.toLowerCase(),
      'eltur-coptic-api-server.vercel.app',
    ]);
    const trustedHosts = new Set([
      pageUrl.hostname.toLowerCase(),
      ...trustedApiHosts,
    ]);

    if (mediaUrl.protocol === 'blob:' && mediaUrl.origin === pageUrl.origin) return mediaUrl;

    // Older uploads could have been stored with an HTTP API URL behind a
    // reverse proxy. Upgrade only the known API host when viewed on HTTPS.
    if (mediaUrl.protocol === 'http:'
      && pageUrl.protocol === 'https:'
      && trustedApiHosts.has(mediaUrl.hostname.toLowerCase())) {
      mediaUrl.protocol = 'https:';
    }

    const localDevelopment = pageUrl.protocol === 'http:'
      && ['localhost', '127.0.0.1'].includes(pageUrl.hostname)
      && trustedHttpOrigins.has(mediaUrl.origin);
    if (mediaUrl.protocol !== 'https:' && !localDevelopment) {
      return null;
    }

    if (mediaUrl.protocol === 'https:' && !isAllowedMediaHost(mediaUrl.hostname, trustedHosts)) {
      return null;
    }

    return mediaUrl;
  } catch {
    return null;
  }
}

export function resolveDisplayMediaUrl(value, apiBaseUrl, pageOrigin) {
  const safeUrl = resolveSafeMediaUrl(value, apiBaseUrl, pageOrigin);
  if (!safeUrl || safeUrl.protocol === 'blob:') return safeUrl;

  const currentOrigin = pageOrigin
    || (typeof window !== 'undefined' ? window.location.origin : getFallbackOrigin());

  try {
    const pageUrl = new URL(currentOrigin);
    const apiOrigin = new URL(apiBaseUrl || '/api', pageUrl).origin;
    const isProtectedApiMedia = /^\/api\/media\/[a-f\d]{24}\/?$/i.test(safeUrl.pathname);
    const isBackendApiHost = safeUrl.hostname.toLowerCase() === 'eltur-coptic-api-server.vercel.app'
      || safeUrl.origin === apiOrigin;

    if (isProtectedApiMedia && isBackendApiHost && apiOrigin === pageUrl.origin && safeUrl.origin !== pageUrl.origin) {
      return new URL(`${safeUrl.pathname}${safeUrl.search}`, pageUrl.origin);
    }
  } catch {
    return safeUrl;
  }

  return safeUrl;
}
