import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCameraError,
  getCameraConstraintAttempts,
  stopMediaStream,
} from './cameraPermission';

test('classifyCameraError distinguishes denied (with Android hint), not_found, in_use, insecure_context, and iframe_blocked errors accurately', () => {
  const iframeBlocked = classifyCameraError(
    { name: 'NotAllowedError' },
    {
      iframeContext: { inIframe: true, isCrossOrigin: true, cameraPolicyBlocked: false },
    }
  );
  assert.equal(iframeBlocked.kind, 'iframe_blocked');
  assert.equal(iframeBlocked.canRetry, false);
  assert.ok(iframeBlocked.title.includes('Open in full browser / Android app'));

  const policyBlocked = classifyCameraError(
    { name: 'NotFoundError' },
    {
      iframeContext: { inIframe: true, isCrossOrigin: false, cameraPolicyBlocked: true },
    }
  );
  assert.equal(policyBlocked.kind, 'iframe_blocked');
  assert.equal(policyBlocked.canRetry, false);

  const explicitSandbox = classifyCameraError({ name: 'IframeSandboxedError' });
  assert.equal(explicitSandbox.kind, 'iframe_blocked');
  assert.equal(explicitSandbox.canRetry, false);

  const insecure = classifyCameraError({ name: 'InsecureContextError' });
  assert.equal(insecure.kind, 'insecure_context');
  assert.equal(insecure.canRetry, false);
  assert.ok(insecure.message.includes('HTTPS'));

  const denied = classifyCameraError({ name: 'NotAllowedError' });
  assert.equal(denied.kind, 'denied');
  assert.equal(denied.title, 'Camera permission denied');
  assert.equal(denied.canRetry, true);
  assert.ok(denied.androidHint?.includes('Permissions → Camera'));

  const deniedLegacy = classifyCameraError({ name: 'PermissionDeniedError' });
  assert.equal(deniedLegacy.kind, 'denied');

  const notFound = classifyCameraError({ name: 'NotFoundError' });
  assert.equal(notFound.kind, 'not_found');
  assert.equal(notFound.title, 'No camera detected');

  const busy = classifyCameraError({ name: 'NotReadableError' });
  assert.equal(busy.kind, 'in_use');
  assert.equal(busy.title, 'Camera is currently in use');
  assert.ok(busy.androidHint?.includes('Android:'));

  const security = classifyCameraError({ name: 'SecurityError' });
  assert.equal(security.kind, 'unsupported');
  assert.equal(security.canRetry, false);

  const overconstrained = classifyCameraError({ name: 'OverconstrainedError' });
  assert.equal(overconstrained.kind, 'unsupported');
  assert.equal(overconstrained.canRetry, true);

  const unknown = classifyCameraError(new Error('unexpected failure'));
  assert.equal(unknown.kind, 'unknown');
});

test('getCameraConstraintAttempts starts with rear environment camera, disables audio, and falls back to video:true', () => {
  const attempts = getCameraConstraintAttempts();
  assert.equal(attempts.length, 3);
  assert.deepEqual(attempts[0], { video: { facingMode: 'environment' }, audio: false });
  assert.deepEqual(attempts[1], { video: { facingMode: 'user' }, audio: false });
  assert.deepEqual(attempts[2], { video: true, audio: false });
});

test('stopMediaStream stops every track safely and tolerates null', () => {
  let stopped = 0;
  const mockStream = {
    getTracks: () => [
      { stop: () => { stopped += 1; } },
      { stop: () => { stopped += 1; } },
    ],
  } as unknown as MediaStream;

  stopMediaStream(mockStream);
  assert.equal(stopped, 2);

  stopMediaStream(null);
  stopMediaStream(undefined);
});
