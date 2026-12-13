import { prepareEmail } from './email.js';
import { getDotUrl } from './settings.js';

const originalRequests = new Map();
let preparingDraft = false;

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handleMessage(message, sender).then(
    (result) => reply({ ok: true, ...result }),
    (error) => reply({ ok: false, error: error.message })
  );
  return true;
});

async function handleMessage(message, sender) {
  const mailbox = getMailbox(sender.url);
  const fromGmail = mailbox !== null && sender.frameId === 0;
  const fromPopup = sender.url === chrome.runtime.getURL('popup.html');

  if (message.type === 'check-dot-url' && fromGmail) {
    await getSavedDotUrl();
    return {};
  }
  if (message.type === 'prepare-draft' && (fromPopup || fromGmail)) {
    const result = await prepareDraft(message.file, sender.tab?.windowId);
    if (fromGmail && message.closeOriginal && result.focused && result.filesHandedOff) {
      await closeOriginalTab(sender);
    }
    return { status: result.status };
  }
  if (message.type === 'expect-gmail-original' && fromGmail) {
    const tabs = await chrome.tabs.query({ windowId: sender.tab.windowId });
    const request = {
      mailbox,
      windowId: sender.tab.windowId,
      messageIds: message.messageIds,
      originalUrl: message.originalUrl,
      existingTabIds: new Set(tabs.map((tab) => tab.id))
    };
    originalRequests.set(sender.tab.id, request);
    setTimeout(() => {
      if (originalRequests.get(sender.tab.id) === request) {
        originalRequests.delete(sender.tab.id);
      }
    }, 15000);
    return {};
  }
  if (message.type === 'claim-gmail-original' && fromGmail) {
    return { claimed: claimOriginal(sender, mailbox) };
  }
  throw new Error('This action is available from Gmail or the Send to Dot toolbar.');
}

function getMailbox(value) {
  const url = URL.parse(value || '');
  if (url?.origin !== 'https://mail.google.com') return null;
  const match = url.pathname.match(/^\/mail\/(?:u\/([^/]+)\/)?/);
  return match ? match[1] || '0' : null;
}

function claimOriginal(sender, mailbox) {
  const url = new URL(sender.url);
  if (url.searchParams.get('view') !== 'om') return false;

  const messageId = url.searchParams.get('permmsgid') || url.searchParams.get('th');
  const candidates = [];
  for (const [sourceId, request] of originalRequests) {
    const openerId = sender.tab.openerTabId;
    if (
      request.existingTabIds.has(sender.tab.id) ||
      (openerId !== undefined && openerId !== sourceId) ||
      request.windowId !== sender.tab.windowId ||
      request.mailbox !== mailbox
    ) continue;

    if (
      request.originalUrl === url.href ||
      (messageId && request.messageIds.includes(messageId.replace(/^#/, '')))
    ) {
      candidates.push(sourceId);
    }
  }
  if (candidates.length !== 1) return false;

  originalRequests.delete(candidates[0]);
  return true;
}

async function closeOriginalTab(sender) {
  if (new URL(sender.url).searchParams.get('view') !== 'om') return;
  const tab = await chrome.tabs.get(sender.tab.id).catch(() => null);
  if (tab?.url === sender.url && !tab.pendingUrl) {
    await chrome.tabs.remove(tab.id).catch(() => {});
  }
}

function isDestination(candidate, destination) {
  try {
    return getDotUrl(candidate || '') === destination;
  } catch {
    return false;
  }
}

async function getSavedDotUrl() {
  const { dotUrl } = await chrome.storage.local.get('dotUrl');
  try {
    return getDotUrl(dotUrl);
  } catch {
    throw new Error('Set your Dot conversation URL first. Open Send to Dot from the browser toolbar or Extensions menu, paste the address of your open Dot conversation, and click Save.');
  }
}

async function prepareDraft(original, sourceWindowId) {
  if (preparingDraft) throw new Error('A draft is already being prepared.');
  preparingDraft = true;
  try {
    const destination = await getSavedDotUrl();
    const email = await prepareEmail(sendToDotFiles.decode(original));
    const { tab, documentToken } = await findDotComposer(destination, sourceWindowId);
    const result = await chrome.tabs.sendMessage(tab.id, {
      type: 'fill-dot-draft',
      destination,
      documentToken,
      email: {
        ...email,
        files: await Promise.all(email.files.map(sendToDotFiles.encode))
      }
    }, { frameId: 0 });
    if (!result?.ok) throw new Error(result?.error || 'The Dot page changed before the draft could be prepared.');

    // A failed focus change should never cause a second upload.
    const focused = await chrome.tabs.update(tab.id, { active: true })
      .then(() => chrome.windows.update(tab.windowId, { focused: true }))
      .then(() => true, () => false);
    return {
      status: focused ? result.status : `${result.status} Switch to the Dot tab to continue.`,
      focused,
      filesHandedOff: result.filesHandedOff
    };
  } finally {
    preparingDraft = false;
  }
}

async function findDotComposer(destination, sourceWindowId) {
  const windowId = sourceWindowId ?? (await chrome.windows.getLastFocused()).id;
  const { incognito } = await chrome.windows.get(windowId);
  const tabs = (await chrome.tabs.query({ url: 'https://chatgpt.com/*' }))
    .filter((tab) => tab.incognito === incognito);
  const dotTabs = tabs.filter((tab) => isDestination(tab.pendingUrl || tab.url, destination));

  for (const tab of dotTabs) {
    const composer = await waitForComposer(tab.id, destination);
    if (composer.documentToken) return { tab, documentToken: composer.documentToken };
  }

  let reusedTab;
  for (const tab of tabs) {
    if (!dotTabs.includes(tab) && await reuseChatGPTTab(tab, destination)) {
      reusedTab = tab;
      break;
    }
  }

  const windowIds = new Set([...dotTabs, ...tabs].map((tab) => tab.windowId));
  windowIds.add(windowId);
  const tab = reusedTab || await openDotTab(destination, windowIds);
  const composer = await waitForComposer(tab.id, destination, reusedTab?.url);
  if (composer.error) throw new Error(composer.error);
  return { tab, documentToken: composer.documentToken };
}

async function reuseChatGPTTab(tab, destination) {
  if (!tab.url || tab.pendingUrl || tab.status !== 'complete' || tab.discarded) return false;
  const result = await messageComposer(tab.id, {
    type: 'reuse-chatgpt-tab',
    sourceUrl: tab.url,
    destination
  }).catch(() => undefined);
  if (result?.navigating) return true;

  // Navigation can tear down the old page before its reply reaches the extension.
  const currentTab = await chrome.tabs.get(tab.id).catch(() => undefined);
  return isDestination(currentTab?.pendingUrl || currentTab?.url, destination);
}

async function openDotTab(destination, windowIds) {
  let lastError;
  for (const windowId of windowIds) {
    try {
      return await chrome.tabs.create({ windowId, url: destination, active: false });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function messageComposer(tabId, message) {
  const send = () => chrome.tabs.sendMessage(tabId, message, { frameId: 0 }).catch(() => undefined);
  const result = await send();
  if (result) return result;

  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['file-transfer.js', 'chatgpt.js']
  });
  return send();
}

async function waitForComposer(tabId, destination, previousUrl) {
  const deadline = Date.now() + 12000;
  let reachedDestination = false;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete' && tab.url !== previousUrl) {
      if (!isDestination(tab.url, destination)) {
        throw new Error('ChatGPT opened a different page. Check that you’re signed in and save the link from the open Dot conversation.');
      }
      reachedDestination = true;

      const result = await messageComposer(tabId, { type: 'check-dot-composer', destination })
        .catch(() => { throw new Error('Send to Dot could not run on that page. Check its site access for chatgpt.com.'); });
      if (result?.documentToken || result?.hasDraft) return result;
      if (result?.error) throw new Error(result.error);
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(reachedDestination
    ? 'Your Dot opened, but its message composer could not be found.'
    : 'Your Dot page is still loading. Try again once the conversation is open.');
}
