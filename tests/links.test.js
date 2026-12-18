import test from 'node:test';
import assert from 'node:assert/strict';
import { safeUrl } from '../src/domain/links.js';

test('http and https links pass through', () => {
  assert.equal(safeUrl('https://drive.google.com/file/d/1'), 'https://drive.google.com/file/d/1');
  assert.equal(safeUrl('http://example.com/a?b=1'), 'http://example.com/a?b=1');
});
test('a bare address gets https', () => {
  assert.equal(safeUrl('drive.google.com/file/d/1'), 'https://drive.google.com/file/d/1');
  assert.equal(safeUrl('localhost:8080/x'), 'https://localhost:8080/x');
});
test('script and other schemes are refused', () => {
  for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'jav\tascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', 'blob:https://x/y', 'ftp://x.com']) {
    assert.equal(safeUrl(bad), '', bad);
  }
});
test('empty and junk give nothing', () => {
  for (const v of ['', '   ', null, undefined, 'http://', 'https://']) assert.equal(safeUrl(v), '');
});
