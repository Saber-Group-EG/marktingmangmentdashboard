const PROXY_BASE = 'https://images.weserv.nl';
const R2_HOST_PATTERN = /^https?:\/\/upload\.ats\.sabergroup-eg\.com/i;

export function getProxiedCoverUrl(originalUrl: string, options?: { width?: number; quality?: number }): string {
    if (!originalUrl) return originalUrl;
    if (originalUrl.startsWith('data:') || originalUrl.startsWith('blob:')) return originalUrl;
    const { width = 800, quality = 75 } = options || {};
    return `${PROXY_BASE}/?url=${encodeURIComponent(originalUrl)}&w=${width}&q=${quality}&output=jpg`;
}

/**
 * Rewrites R2 URLs to the app's same-origin proxy. Needed for canvas access
 * (untainted images) and for real file downloads via the `download` attribute.
 */
export function getSameOriginMediaUrl(url: string): string {
    if (!url) return url;
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    if (R2_HOST_PATTERN.test(url)) return url.replace(R2_HOST_PATTERN, '/r2-proxy');
    return url;
}
