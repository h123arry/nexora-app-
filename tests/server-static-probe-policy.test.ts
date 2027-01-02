import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedProbePath } from '../server/staticProbePolicy.ts';

describe('production static probe path policy', () => {
  it('rejects PHP and common CMS/server configuration probes', () => {
    for (const path of [
      '/phpinfo.php',
      '/old/phpinfo.php',
      '/tmp/phpinfo.php',
      '/wp-admin/install.php',
      '/wp-login.php',
      '/phpmyadmin/',
      '/.env',
      '/.env.production',
      '/.git/config',
      '/cgi-bin/status',
      '/server-status',
      '/nested//phpinfo.php',
      '/%2eenv',
      '/%70hpinfo.php',
      '/phpinfo',
      '/_profiler/phpinfo',
      '/_environment',
      '/.aws/credentials',
      '/.ssh/id_rsa',
      '/.htaccess',
      '/.gitignore',
      '/actuator/env',
      '/vendor/phpunit/phpunit',
      '/debug/default/view',
    ]) {
      assert.equal(isBlockedProbePath(path), true, path);
    }
  });

  it('does not block normal application routes or standard well-known files', () => {
    for (const path of [
      '/',
      '/feed',
      '/api/auth/verify-email-otp',
      '/download/',
      '/assets/index.js',
      '/.well-known/assetlinks.json',
      '/.well-known/apple-app-site-association',
    ]) {
      assert.equal(isBlockedProbePath(path), false, path);
    }
  });

  it('fails open for malformed input rather than throwing', () => {
    assert.equal(isBlockedProbePath(''), false);
    assert.equal(isBlockedProbePath('phpinfo.php'), false);
    assert.equal(isBlockedProbePath(null as unknown as string), false);
  });
});
