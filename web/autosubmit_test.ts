/**
 * @license
 * Copyright 2026 The Chromium Authors. All rights reserved.
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

import './test-setup';
import {assert} from '@open-wc/testing';
import sinon from 'sinon';
import {PluginApi} from '@gerritcodereview/typescript-api/plugin';
import {PopupPluginApi} from '@gerritcodereview/typescript-api/popup';
import {ChangeInfo} from '@gerritcodereview/typescript-api/rest-api';

import {
  AutosubmitPopup,
  installAutoSubmit,
  resetAutoSubmitStateForTesting,
} from './autosubmit';
import {AS_LABEL, CQ_LABEL, REVIEW_LABEL} from './common';

const DETAIL_URL = '/changes/12345/detail';
const REVIEW_URL = '/changes/12345/revisions/rev-abc/review';
const APPROVE = {
  labels: {[REVIEW_LABEL]: '+1'},
  drafts: 'PUBLISH_ALL_REVISIONS',
};
const APPROVE_AND_CQ = {
  labels: {[REVIEW_LABEL]: '+1', [CQ_LABEL]: '+2'},
  drafts: 'PUBLISH_ALL_REVISIONS',
};

/** A change the current user (account 2) can review, owned by account 1. */
function makeChange(autoSubmit: boolean): ChangeInfo {
  return {
    _number: 12345,
    status: 'NEW',
    current_revision: 'rev-abc',
    owner: {_account_id: 1, email: 'owner@example.com'},
    reviewers: {REVIEWER: [{_account_id: 2, email: 'me@example.com'}]},
    permitted_labels: {
      [REVIEW_LABEL]: ['-1', ' 0', '+1'],
      [CQ_LABEL]: [' 0', '+1', '+2'],
    },
    labels: {
      [REVIEW_LABEL]: {values: {'-1': '', ' 0': '', '+1': ''}, all: []},
      [CQ_LABEL]: {values: {' 0': '', '+1': '', '+2': ''}},
      [AS_LABEL]: {
        values: {' 0': '', '+1': ''},
        ...(autoSubmit ? {approved: {_account_id: 1}} : {}),
      },
    },
  } as unknown as ChangeInfo;
}

async function flush() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

suite('autosubmit quick-approve', () => {
  let container: HTMLElement;
  let popupEl: AutosubmitPopup | null;
  let alerts: string[];
  let detailStub: sinon.SinonStub;
  let postStub: sinon.SinonStub;
  let clickQuickApprove: () => Promise<void>;

  /** Installs the plugin on a page that was loaded with `change`. */
  async function install(change: ChangeInfo) {
    const actionsEl = document.createElement('div');
    actionsEl.addEventListener('show-alert', e =>
      alerts.push((e as CustomEvent<{message: string}>).detail.message)
    );
    const changeActions = {
      hideQuickApproveAction: () => {},
      add: () => 'key',
      remove: () => {},
      setEnabled: () => {},
      setActionPriority: () => {},
      addTapListener: (_key: string, handler: () => Promise<void>) => {
        clickQuickApprove = handler;
      },
      removeTapListener: () => {},
      notifyBeforeChangeAction: () => Promise.resolve(true),
      ensureEl: () => actionsEl,
    };
    const get = (url: string) =>
      url === DETAIL_URL
        ? detailStub()
        : Promise.resolve({_account_id: 2, email: 'me@example.com'});
    const popupApi: PopupPluginApi = {
      open: async () => {
        const el = document.createElement(
          'autosubmit-popup'
        ) as AutosubmitPopup;
        el.plugin = plugin;
        container.appendChild(el);
        popupEl = el;
        await el.updateComplete;
        return popupApi;
      },
      close: () => {
        popupEl?.remove();
        popupEl = null;
      },
      appendContent: () => {},
    };
    const plugin = {
      restApi: () => ({get, post: postStub}),
      changeActions: () => changeActions,
      popup: () => popupApi.open(),
    } as unknown as PluginApi;
    await installAutoSubmit(plugin, change);
  }

  function dialog(): HTMLElement {
    return popupEl!.shadowRoot!.querySelector('#autosubmitDialog')!;
  }

  setup(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    popupEl = null;
    alerts = [];
    detailStub = sinon.stub();
    postStub = sinon.stub().resolves({});
  });

  teardown(() => {
    container.remove();
    resetAutoSubmitStateForTesting();
    sinon.restore();
  });

  test('opens the popup without a network call', async () => {
    await install(makeChange(true));
    await clickQuickApprove();

    assert.isNotNull(popupEl);
    sinon.assert.notCalled(detailStub);
    sinon.assert.notCalled(postStub);
  });

  test('approves without Autosubmit without a network call', async () => {
    await install(makeChange(true));
    await clickQuickApprove();
    dialog().dispatchEvent(new CustomEvent('cancel'));
    await flush();

    assert.isNull(popupEl);
    sinon.assert.notCalled(detailStub);
    sinon.assert.calledOnceWithExactly(postStub, REVIEW_URL, APPROVE);
  });

  test('re-checks Auto-Submit before triggering it', async () => {
    let resolveDetail!: (change: ChangeInfo) => void;
    detailStub.returns(new Promise<ChangeInfo>(r => (resolveDetail = r)));
    await install(makeChange(true));
    await clickQuickApprove();
    dialog().dispatchEvent(new CustomEvent('confirm'));
    await popupEl!.updateComplete;

    // Nothing is sent while the check is running.
    assert.isTrue(dialog().hasAttribute('loading'));
    assert.equal(dialog().getAttribute('loading-label'), '');
    assert.isTrue(dialog().hasAttribute('disabled'));
    sinon.assert.notCalled(postStub);

    resolveDetail(makeChange(true));
    await flush();

    assert.isNull(popupEl);
    assert.isEmpty(alerts);
    sinon.assert.calledOnceWithExactly(postStub, REVIEW_URL, APPROVE_AND_CQ);
  });

  test('only approves if Auto-Submit was turned off', async () => {
    detailStub.resolves(makeChange(false));
    await install(makeChange(true));
    await clickQuickApprove();
    dialog().dispatchEvent(new CustomEvent('confirm'));
    await flush();

    assert.isNull(popupEl);
    assert.lengthOf(alerts, 1);
    assert.include(alerts[0], 'Auto-Submit was turned off');
    sinon.assert.calledOnceWithExactly(postStub, REVIEW_URL, APPROVE);
  });

  test('only approves if the re-check fails', async () => {
    sinon.stub(console, 'error');
    detailStub.rejects(new Error('offline'));
    await install(makeChange(true));
    await clickQuickApprove();
    dialog().dispatchEvent(new CustomEvent('confirm'));
    await flush();

    assert.isNull(popupEl);
    assert.lengthOf(alerts, 1);
    assert.include(alerts[0], 'Could not check Auto-Submit');
    sinon.assert.calledOnceWithExactly(postStub, REVIEW_URL, APPROVE);
  });

  test('approves directly if Auto-Submit is not set', async () => {
    detailStub.resolves(makeChange(false));
    await install(makeChange(false));
    await clickQuickApprove();
    await flush();

    assert.isNull(popupEl);
    sinon.assert.calledOnce(detailStub);
    sinon.assert.calledOnceWithExactly(postStub, REVIEW_URL, APPROVE);
  });
});
