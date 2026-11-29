import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildPostSharePreviewHtml } from '../server/sharePreview.js';

describe('post share previews', () => {
  it('emits absolute Open Graph and large Twitter image metadata', () => {
    const html = buildPostSharePreviewHtml({
      postId: 'post-1',
      title: 'Creator post',
      description: 'A photo from NEXORA',
      imageUrl: 'https://media.example.com/post.jpg',
      shareUrl: 'https://nexoraapp.com.ng/s/post/post-1',
      destinationUrl: 'https://nexoraapp.com.ng/post/post-1',
    });
    assert.match(html, /property="og:image" content="https:\/\/media\.example\.com\/post\.jpg"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /window\.location\.replace/);
  });

  it('escapes untrusted post text and rejects unsafe image schemes', () => {
    const html = buildPostSharePreviewHtml({
      postId: 'post-2',
      title: '<script>alert(1)</script>',
      description: 'A "quoted" post',
      imageUrl: 'javascript:alert(1)',
    });
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.match(html, /https:\/\/nexoraapp\.com\.ng\/icons\/icon-512\.png/);
    assert.match(html, /&lt;script&gt;/);
  });
});
