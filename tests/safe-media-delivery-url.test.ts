import assert from 'node:assert/strict';
import test from 'node:test';
import { safeMediaDeliveryUrl } from '../src/lib/apiBaseUrl.ts';

function setTestWindow(origin: string) {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: new URL(origin) },
  });
}

test('allows HTTPS media URLs and same-origin relative media paths', () => {
  setTestWindow('https://nexoraapp.com.ng');
  assert.equal(safeMediaDeliveryUrl('https://cdn.example/video.mp4'), 'https://cdn.example/video.mp4');
  assert.equal(safeMediaDeliveryUrl('/api/media/asset_123'), 'https://nexoraapp.com.ng/api/media/asset_123');
});

test('rejects executable, data, credentialed and insecure external media URLs', () => {
  setTestWindow('https://nexoraapp.com.ng');
  assert.equal(safeMediaDeliveryUrl('javascript:alert(1)'), '');
  assert.equal(safeMediaDeliveryUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeMediaDeliveryUrl('https://user:pass@cdn.example/video.mp4'), '');
  assert.equal(safeMediaDeliveryUrl('http://cdn.example/video.mp4'), '');
});

test('preserves local raster image data URLs for profile and cover previews', () => {
  setTestWindow('https://nexoraapp.com.ng');
  assert.equal(safeMediaDeliveryUrl('data:image/png;base64,aGVsbG8='), 'data:image/png;base64,aGVsbG8=');
  assert.equal(safeMediaDeliveryUrl('data:image/jpeg;base64,aGVsbG8='), 'data:image/jpeg;base64,aGVsbG8=');
  assert.equal(safeMediaDeliveryUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
});

test('allows same-origin blob previews and localhost HTTP development media', () => {
  setTestWindow('https://nexoraapp.com.ng');
  assert.equal(safeMediaDeliveryUrl('blob:https://nexoraapp.com.ng/local-preview'), 'blob:https://nexoraapp.com.ng/local-preview');
  setTestWindow('http://localhost:5173');
  assert.equal(safeMediaDeliveryUrl('http://localhost:5173/media/test.mp4'), 'http://localhost:5173/media/test.mp4');
});

test('allows same-origin Capacitor app assets for native builds', () => {
  setTestWindow('capacitor://localhost');
  assert.equal(safeMediaDeliveryUrl('/nexora-mark.png'), 'capacitor://localhost/nexora-mark.png');
  assert.equal(safeMediaDeliveryUrl('capacitor://localhost/assets/avatar.png'), 'capacitor://localhost/assets/avatar.png');
  assert.equal(safeMediaDeliveryUrl('capacitor://attacker.example/avatar.png'), '');
});

test('rejects missing values and malformed URLs', () => {
  setTestWindow('https://nexoraapp.com.ng');
  assert.equal(safeMediaDeliveryUrl(null), '');
  assert.equal(safeMediaDeliveryUrl(''), '');
  assert.equal(safeMediaDeliveryUrl('https://[invalid'), '');
});