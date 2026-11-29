export interface SharePreviewInput {
  postId: string;
  title: string;
  description: string;
  imageUrl?: string;
  shareUrl?: string;
  destinationUrl?: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] || character);
}

function safeHttpUrl(value: string | undefined, fallback: string): string {
  try {
    const url = new URL(value || fallback);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

/** HTML response for social crawlers; regular browsers are redirected to the SPA post route. */
export function buildPostSharePreviewHtml(input: SharePreviewInput): string {
  const origin = 'https://nexoraapp.com.ng';
  const shareUrl = safeHttpUrl(input.shareUrl, origin);
  const destinationUrl = safeHttpUrl(input.destinationUrl, origin);
  const imageUrl = safeHttpUrl(input.imageUrl, origin + '/icons/icon-512.png');
  const title = escapeHtml(input.title.slice(0, 120) || 'A post on NEXORA');
  const description = escapeHtml(input.description.slice(0, 300) || 'Discover conversations, creators and communities on NEXORA.');
  const imageAlt = escapeHtml(title);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${description}">
<link rel="canonical" href="${destinationUrl}">
<meta property="og:type" content="article"><meta property="og:site_name" content="NEXORA">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${shareUrl}"><meta property="og:image" content="${imageUrl}">
<meta property="og:image:secure_url" content="${imageUrl}"><meta property="og:image:alt" content="${imageAlt}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${imageUrl}">
<meta name="theme-color" content="#070611">
<script>window.location.replace(${JSON.stringify(destinationUrl)});</script>
</head><body><p>Opening this post on <a href="${destinationUrl}">NEXORA</a>…</p></body></html>`;
}
