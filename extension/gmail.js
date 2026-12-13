(() => {
  const currentPage = new URL(location.href);
  const originalPage = currentPage.searchParams.get('view') === 'om';
  let messageSelection;
  let busy = false;

  if (!originalPage) {
    const selectMessage = (event) => {
      if (!event.isTrusted) return;
      const button = event.target instanceof Element
        ? event.target.closest('button, [role="button"]')
        : null;
      if (!button) return;
      const label = button.getAttribute('aria-label') || button.getAttribute('data-tooltip');
      if (
        !['More', 'More message options', 'More options'].includes(label) &&
        !button.matches('button.Wsq5Cf')
      ) return;

      const message = button.closest('[data-message-id], [data-legacy-message-id]');
      const legacyId = message?.dataset.legacyMessageId?.replace(/^#/, '');
      messageSelection = {
        button,
        page: location.href,
        legacyId,
        messageIds: [message?.dataset.messageId?.replace(/^#/, ''), legacyId].filter(Boolean)
      };
    };
    document.addEventListener('click', selectMessage, true);
    document.addEventListener('keydown', (event) => {
      if (['Enter', ' ', 'ArrowDown'].includes(event.key)) selectMessage(event);
    }, true);
  }

  let updateQueued = false;
  const update = originalPage ? addOriginalButton : addMenuItem;
  const observer = new MutationObserver(() => {
    if (updateQueued) return;
    updateQueued = true;
    requestAnimationFrame(() => {
      updateQueued = false;
      if (update() && originalPage) observer.disconnect();
    });
  });
  if (!update() || !originalPage) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-hidden', 'class', 'hidden', 'style']
    });
  }

  function addMenuItem() {
    const menuSelector = '[role="menu"], div.tB5Jxf-M-X-ql-Kq ul.aqdrmf-Kf, .b7.J-M[aria-haspopup="true"]';
    for (const menu of document.querySelectorAll(menuSelector)) {
      if (!visible(menu) || menu.querySelector('[data-send-to-dot]')) continue;

      const items = [...menu.querySelectorAll('[role="menuitem"], li > button, li > a')].filter(visible);
      const original = items.find((item) => item.textContent.trim() === 'Show original');
      const download = items.find((item) => item.textContent.trim() === 'Download message');
      if (!original || !download) continue;

      const button = makeButton();
      button.setAttribute('role', 'menuitem');
      button.classList.add('send-to-dot-menu-item');
      const icon = document.createElement('span');
      icon.className = 'send-to-dot-menu-icon';
      icon.setAttribute('aria-hidden', 'true');
      button.prepend(icon);
      const listItem = download.closest('li');
      if (listItem && menu.contains(listItem)) {
        const row = document.createElement('li');
        row.setAttribute('role', 'none');
        row.style.listStyle = 'none';
        row.append(button);
        listItem.after(row);
      } else {
        download.after(button);
      }
      button.addEventListener('click', (event) => {
        if (!event.isTrusted) return;
        event.stopPropagation();
        const page = location.href;
        const selection = messageSelection;
        const selectedMessage = selection?.page === page && selection.button.isConnected ? selection : undefined;
        const directDownload = getGmailLink(download) || getMessageDownload(selectedMessage?.legacyId);
        void transferOriginal(directDownload, button, {
          fallback: () => openOriginal(original, selectedMessage?.messageIds || [], selection, page)
        });
      });
    }
  }

  function addOriginalButton() {
    if (document.querySelector('[data-send-to-dot]')) return true;
    const download = [...document.querySelectorAll('a[href]')]
      .find((link) => /^download original$/i.test(link.textContent.trim()));
    const url = download && getGmailLink(download);
    if (!url) return false;

    const button = makeButton();
    button.style.marginInlineStart = '0.75rem';
    download.after(button);
    button.addEventListener('click', (event) => {
      if (event.isTrusted) void transferOriginal(url, button);
    });
    chrome.runtime.sendMessage({ type: 'claim-gmail-original' }).then((reply) => {
      if (reply?.ok && reply.claimed) return transferOriginal(url, button, { closeOriginal: true });
    }).catch(() => {});
    return true;
  }

  function visible(element) {
    return !element.closest('[aria-hidden="true"], [hidden]') &&
      element.checkVisibility({ visibilityProperty: true });
  }

  function getGmailLink(element) {
    const link = element.closest('a[href]') || element.querySelector('a[href]');
    const url = URL.parse(link?.href || '');
    if (
      url?.origin !== location.origin ||
      !url.pathname.startsWith('/mail/') ||
      !url.search ||
      url.href === location.href
    ) return null;
    return url.href;
  }

  function getMessageDownload(legacyId) {
    const { origin, pathname } = location;
    if (!/^[a-f0-9]{12,20}$/i.test(legacyId || '') || !/^\/mail\/(?:u\/[^/]+\/?)?$/.test(pathname)) return null;

    const mailbox = pathname === '/mail/' ? pathname : pathname.replace(/\/$/, '');
    const url = new URL(mailbox, origin);
    // Gmail's whole-message download uses the selected message's legacy ID.
    url.search = new URLSearchParams({ view: 'att', th: legacyId, attid: '0', disp: 'comp', safe: '1', zw: '' });
    return url.href;
  }

  async function openOriginal(original, messageIds, selection, page) {
    const canOpen = () => location.href === page && messageSelection === selection &&
      original.isConnected && visible(original) && navigator.userActivation.isActive;
    const manual = 'Open Show original on this message, then choose Send to Dot beside Download original.';

    if (!canOpen()) {
      showStatus(manual);
      return;
    }
    const reply = await chrome.runtime.sendMessage({
      type: 'expect-gmail-original',
      originalUrl: getGmailLink(original),
      messageIds
    });
    if (!reply?.ok) throw new Error(reply?.error || manual);
    if (!canOpen()) {
      showStatus(manual);
      return;
    }
    original.click();
    showStatus('Opening Gmail’s original email. If it stays open, use Send to Dot beside Download original.');
  }

  function makeButton() {
    const button = document.createElement('button');
    button.dataset.sendToDot = '';
    button.type = 'button';
    button.textContent = 'Send to Dot';
    return button;
  }

  async function fetchOriginal(url) {
    if (!url) throw new Error('Gmail did not provide a direct download for this message.');
    const response = await fetch(url, {
      credentials: 'same-origin',
      redirect: 'follow',
      signal: AbortSignal.timeout(12000)
    });
    const downloadOrigin = URL.parse(response.url)?.origin;
    if (downloadOrigin !== location.origin && downloadOrigin !== 'https://mail-attachment.googleusercontent.com') {
      throw new Error('Gmail redirected the download to an unexpected host.');
    }
    if (!response.ok || response.headers.get('content-type')?.startsWith('text/html')) {
      throw new Error('Gmail did not return an .eml file.');
    }
    const contents = await response.blob();
    if (!contents.size) throw new Error('Gmail returned an empty .eml file.');
    return new File([contents], 'gmail-message', { type: 'message/rfc822' });
  }

  async function transferOriginal(url, button, { closeOriginal = false, fallback } = {}) {
    if (busy) return;
    busy = true;
    button.disabled = true;
    try {
      const setup = await chrome.runtime.sendMessage({ type: 'check-dot-url' });
      if (!setup?.ok) {
        showStatus(setup?.error || 'Could not check your Dot conversation URL. Try again.');
        return;
      }
      showStatus('Preparing your Dot draft…');
      const file = await fetchOriginal(url).catch((error) => {
        if (!fallback) throw error;
        return null;
      });
      if (!file) {
        await fallback();
        return;
      }
      const reply = await chrome.runtime.sendMessage({
        type: 'prepare-draft',
        file: await sendToDotFiles.encode(file),
        closeOriginal
      });
      showStatus(reply?.ok ? reply.status : reply?.error || 'The Dot draft could not be prepared.');
    } catch (error) {
      const download = originalPage ? 'Download original' : 'Download message';
      showStatus(`${error.message} Use ${download} in Gmail, then attach the .eml in your Dot conversation.`);
    } finally {
      button.disabled = false;
      busy = false;
    }
  }

  function showStatus(text) {
    document.getElementById('send-to-dot-status')?.remove();
    const status = document.createElement('div');
    status.id = 'send-to-dot-status';
    status.setAttribute('role', 'status');
    status.textContent = text;
    Object.assign(status.style, {
      position: 'fixed',
      zIndex: '2147483647',
      insetInlineEnd: '16px',
      bottom: '16px',
      maxWidth: '28rem',
      padding: '12px 16px',
      border: '1px solid GrayText',
      borderRadius: '8px',
      background: 'Canvas',
      color: 'CanvasText',
      font: '14px/1.4 system-ui'
    });
    document.body.append(status);
    setTimeout(() => status.remove(), 20000);
  }
})();
