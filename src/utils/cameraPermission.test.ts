import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCameraError, getCameraConstraintAttempts } from './cameraPermission';

test('classifyCameraError distinguishes denied, not_found, in_use, and unsupported errors accurately', () => {
  const denied = classifyCameraError({ name: 'NotAllowedError' });
  assert.equal(denied.kind, 'denied');
  assert.equal(denied.title, 'Camera permission blocked');
  assert.equal(denied.canRetry, true);

  const deniedLegacy = classifyCameraError({ name: 'PermissionDeniedError' });
  assert.equal(deniedLegacy.kind, 'denied');

  const notFound = classifyCameraError({ name: 'NotFoundError' });
  assert.equal(notFound.kind, 'not_found');
  assert.equal(notFound.title, 'No camera detected');

  const busy = classifyCameraError({ name: 'NotReadableError' });
  assert.equal(busy.kind, 'in_use');
  assert.equal(busy.title, 'Camera is busy');

  const security = classifyCameraError({ name: 'SecurityError' });
  assert.equal(security.kind, 'unsupported');
  assert.equal(security.canRetry, false);

  const overconstrained = classifyCameraError({ name: 'OverconstrainedError' });
  assert.equal(overconstrained.kind, 'unsupported');
  assert.equal(overconstrained.canRetry, true);

  const unknown = classifyCameraError(new Error('unexpected failure'));
  assert.equal(unknown.kind, 'unknown');
});

test('getCameraConstraintAttempts starts with ideal environment camera and falls back to generic video:true', () => {
  const attempts = getCameraConstraintAttempts();
  assert.equal(attempts.length, 3);
  assert.equal(attempts[0].audio, false);
  assert.equal(attempts[1].audio, false);
  assert.equal(attempts[2].audio, false);
  assert.equal(attempts[2].video, true);
});
