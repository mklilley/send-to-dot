(() => {
  const version = chrome.runtime.getManifest().version;
  if (globalThis.sendToDotComposerVersion === version) return;
  globalThis.sendToDotComposerVersion = version;

  const documentToken = crypto.randomUUID();
  const dotEditorSelector = '[contenteditable="true"][role="textbox"][aria-label="Message"]';
  const uploadSelector = 'input[type="file"]:not([disabled])';
  const editorSelector = [
    dotEditorSelector,
    'form [contenteditable="true"][role="textbox"][aria-label="Ask ChatGPT"]',
    '#prompt-textarea[contenteditable="true"]',
    'textarea#prompt-textarea',
    '[data-testid="composer-input"][contenteditable="true"]',
    'textarea[data-testid="composer-input"]'
  ].join(', ');

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.type === 'reuse-chatgpt-tab') {
      const destination = URL.parse(message.destination);
      if (location.href !== message.sourceUrl || destination?.origin !== location.origin || !canReusePage()) {
        reply({ navigating: false });
        return;
      }

      // Check for a draft and start navigation in the same page task.
      location.assign(destination.href);
      reply({ navigating: true });
      return;
    }
    if (!['check-dot-composer', 'fill-dot-draft'].includes(message.type)) return;
    const page = new URL(location.href);
    page.pathname = page.pathname.replace(/\/+$/, '');
    if (page.href !== message.destination) {
      reply({ error: 'The Dot tab changed to a different page.' });
      return;
    }

    const composer = getComposer();
    if (!composer) {
      reply({ waiting: true });
      return;
    }

    if (composer.hasDraft) {
      reply({
        hasDraft: true,
        error: 'The Dot composer already has a draft. Finish or clear it before trying again.'
      });
      return;
    }

    if (message.type === 'check-dot-composer') {
      reply({ documentToken });
      return;
    }
    if (message.documentToken !== documentToken) return;

    try {
      const { status, warning } = fillDraft(composer.editor, composer.fileInputs, message.email);
      if (warning) showWarning(warning);
      reply({ ok: true, status, filesHandedOff: !warning });
    } catch {
      reply({ error: 'The Dot composer could not be filled. Check the tab before trying again.' });
    }
  });

  function canReusePage() {
    const blockingControls = document.querySelectorAll(
      'dialog[open], [role="dialog"][aria-modal="true"], ' +
      'button[data-testid="stop-button"], button[aria-label="Stop generating"]'
    );
    if ([...blockingControls].some((element) => element.checkVisibility())) return false;

    const composer = getComposer();
    if (composer) return !composer.hasDraft;

    const space = document.querySelector('main, [role="main"]');
    return location.pathname === '/space' && space?.checkVisibility() &&
      !space.querySelector('textarea, [contenteditable="true"]');
  }

  function getComposer() {
    const editors = [...document.querySelectorAll(editorSelector)]
      .filter((element) => element.checkVisibility() &&
        !element.matches(':disabled, [readonly], [aria-disabled="true"]'));
    const editor = editors.length === 1 ? editors[0] : null;
    const attachmentScope = editor && findAttachmentScope(editor);
    if (!attachmentScope) return null;

    const draftText = editor instanceof HTMLTextAreaElement ? editor.value : editor.textContent;
    const fileInputs = [...attachmentScope.querySelectorAll(uploadSelector)];
    const existingFile = attachmentScope.querySelector(
      '[data-testid="attachment"], [data-testid="composer-attachment"], [data-testid^="attachment-pill"], ' +
      'button[aria-label^="Remove file"], button[aria-label^="Remove attachment"], ' +
      'button[aria-label^="Remove image"]'
    );
    const hasDraft = Boolean(draftText.trim() || existingFile || editor.querySelector('img, video, audio') ||
      fileInputs.some((input) => input.files.length));
    return { editor, fileInputs, hasDraft };
  }

  function findAttachmentScope(editor) {
    if (editor.matches(dotEditorSelector)) {
      const controls = closestContainer(editor.parentElement, (element) =>
        element.querySelector('button[aria-label="Send"]') &&
        element.querySelector('button[aria-label="Add files and more"]')
      );
      if (controls) {
        // The Dot's hidden file input lives outside the inner row of composer controls.
        return closestContainer(controls, (element) => element.querySelector(uploadSelector)) || controls;
      }
    }

    return editor.closest('form') ||
      editor.closest('[data-type="unified-composer"], #thread-bottom-container');
  }

  function closestContainer(element, matches) {
    for (let parent = element; parent && parent !== document.body; parent = parent.parentElement) {
      if (matches(parent)) return parent;
    }
    return null;
  }

  function fillDraft(editor, fileInputs, { prompt, files, omitted }) {
    editor.focus();
    if (editor instanceof HTMLTextAreaElement) {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(editor, prompt);
      editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
      editor.setSelectionRange(prompt.length, prompt.length);
    } else {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      if (!document.execCommand('insertText', false, prompt)) {
        throw new Error('Could not enter the draft text.');
      }
    }

    const uploadInput = fileInputs.length === 1 ? fileInputs[0] : null;
    if (!uploadInput?.isConnected) {
      const warning = 'Add the original .eml and its files with the Dot’s attachment button.';
      return { status: `Draft text is ready. ${warning}`, warning };
    }

    const uploadCount = uploadInput.multiple ? files.length : 1;
    const transfer = new DataTransfer();
    for (const file of files.slice(0, uploadCount)) transfer.items.add(sendToDotFiles.decode(file));
    uploadInput.files = transfer.files;
    uploadInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    if (editor.isConnected) editor.focus();

    const remainingFiles = [...files.slice(uploadCount).map((file) => file.name), ...omitted];
    if (remainingFiles.length === 0) return { status: 'Draft ready.' };

    const warning = `Attach ${remainingFiles.join(', ')} manually.`;
    return { status: `Draft ready. ${warning}`, warning };
  }

  function showWarning(text) {
    document.getElementById('send-to-dot-warning')?.remove();
    const notice = document.createElement('aside');
    notice.id = 'send-to-dot-warning';
    const title = document.createElement('strong');
    title.textContent = 'Send to Dot';
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    status.textContent = text;
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.textContent = 'Dismiss';
    dismiss.addEventListener('click', () => notice.remove());
    Object.assign(notice.style, {
      position: 'fixed',
      zIndex: '2147483647',
      top: '16px',
      insetInlineEnd: '16px',
      maxWidth: 'min(28rem, calc(100vw - 32px))',
      boxSizing: 'border-box',
      padding: '12px 16px',
      border: '1px solid GrayText',
      borderRadius: '8px',
      display: 'grid',
      gap: '6px',
      overflowWrap: 'anywhere',
      font: '14px/1.4 system-ui',
      background: 'Canvas',
      color: 'CanvasText'
    });
    dismiss.style.justifySelf = 'start';
    notice.append(title, status, dismiss);
    document.body.append(notice);
  }
})();
