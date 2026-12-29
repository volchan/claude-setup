// Run with: node setup/version.test.mjs
import assert from 'node:assert/strict';
import { isOlder, versionIn } from './version.mjs';

const old = '## [0.9.0] - 2027-01-02\n\n- Old.\n';
for (const [text, wanted] of [
  ['', 'unreleased'], ['# Changelog\n\n## [Unreleased]\n\n- New.\n', 'unreleased'], [`# Changelog\n\n${old}`, '0.9.0'],
  [`## [Unreleased]\n\n${old}`, '0.9.0'], [`## [Unreleased]\r\n\r\n- New.\r\n\r\n${old}`, '0.9.0+unreleased'],
  [`## [1.0.0-rc.1] - 2027-02-03\n\n- New.\n\n${old}`, '1.0.0-rc.1'], [`## [Next] - soon\n\n${old}`, 'unreleased'],
]) assert.equal(versionIn(text), wanted, text);
for (const [a, b, wanted] of [
  ['0.9.9', '0.10.0', true], ['0.10.0', '0.9.9', false], ['1.0.0', '1.0.0', false], ['0.9.0', '0.9.0+unreleased', true], ['0.9.0+unreleased', '0.9.0', false],
  ['1.0.0-rc.1', '1.0.0', true], ['1.0.0', '1.0.0-rc.1', false], ['1.0.0-rc.1', '1.0.0-rc.2', false], ['0.9.0', undefined, false], ['0.9.0', 'unreleased', false], ['unreleased', '0.9.0', false],
]) assert.equal(isOlder(a, b), wanted, `${a} before ${b}`);
console.log('version: ok');
