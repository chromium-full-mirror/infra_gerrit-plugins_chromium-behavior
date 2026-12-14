/**
 * @license
 * Copyright 2026 The Chromium Authors. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import './test-setup';
import {assert} from '@open-wc/testing';

import {prepareRelandDescription} from './reland-button';

suite('reland-button test', () => {
  test('carries over Bug, Fixed, Issue, and Cq-Include-Trybots footers', () => {
    const orig =
      'Original subject\n\n' +
      'Details about the change.\n\n' +
      'Bug: 111\n' +
      'Fixed: 222\n' +
      'Issue: 333\n' +
      'Cq-Include-Trybots: luci.v8.try:v8_linux64_tsan_rel\n' +
      'Change-Id: I1234567890\n';

    const expected =
      'Reland "Original subject"\n\n' +
      'This is a reland of commit deadbeef\n\n' +
      'Changes since original: <WHAT MAKES RELANDING SAFE>\n\n' +
      "Original change's description:\n" +
      '> Original subject\n' +
      '>\n' +
      '> Details about the change.\n' +
      '>\n' +
      '> Bug: 111\n' +
      '> Fixed: 222\n' +
      '> Issue: 333\n' +
      '> Cq-Include-Trybots: luci.v8.try:v8_linux64_tsan_rel\n' +
      '> Change-Id: I1234567890\n\n' +
      'Bug: 111\n' +
      'Fixed: 222\n' +
      'Issue: 333\n' +
      'Cq-Include-Trybots: luci.v8.try:v8_linux64_tsan_rel';

    assert.equal(
      prepareRelandDescription('Original subject', 'deadbeef', orig),
      expected
    );
  });

  test('carries over Fixed footer without Bug footer', () => {
    const orig = 'Fix crash\n\nFixed: 588600385\nChange-Id: Iabc\n';
    const result = prepareRelandDescription('Fix crash', 'aceb09b8', orig);
    assert.isTrue(result.endsWith('\n\nFixed: 588600385'));
  });

  test('normalizes CAPS= footers', () => {
    const orig = 'Fix issue\n\nBUG=b:123\nFIXED=b:456\nISSUE=789\n';
    const result = prepareRelandDescription('Fix issue', 'abc123', orig);
    assert.isTrue(
      result.endsWith('\n\nBug: b:123\nFixed: b:456\nIssue: 789')
    );
  });

  test('ignores quoted footers on reland of reland', () => {
    const orig =
      'Reland "Fix crash"\n\n' +
      'This is a reland of commit 11111111\n\n' +
      "Original change's description:\n" +
      '> Fix crash\n' +
      '>\n' +
      '> Fixed: 111\n\n' +
      'Fixed: 222\n' +
      'Change-Id: Idef\n';

    const result = prepareRelandDescription(
      'Reland "Fix crash"',
      '22222222',
      orig
    );
    assert.isTrue(result.endsWith('\n\nFixed: 222'));
  });

  test('omits trailing blank lines when original has no footers', () => {
    const orig = 'Simple cleanup\n\nChange-Id: Ixyz\n';
    const result = prepareRelandDescription('Simple cleanup', 'abc123', orig);
    assert.isTrue(result.endsWith('> Change-Id: Ixyz'));
  });
});
