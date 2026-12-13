import PostalMime from './vendor/postal-mime/postal-mime.js';
import './file-transfer.js';

const { maxBytes } = globalThis.sendToDotFiles;

function filename(value) {
  return value.replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').trim().slice(0, 140);
}

export async function prepareEmail(original) {
  if (!(original instanceof File) || original.size === 0 || original.size > maxBytes) {
    throw new Error('Choose a nonempty .eml file up to 47 MiB.');
  }

  const parsed = await PostalMime.parse(await original.arrayBuffer());
  if (!parsed.headers.some(({ key }) => ['from', 'subject', 'message-id', 'date'].includes(key))) {
    throw new Error('This file does not look like an original email. Try Gmail’s Download message.');
  }

  const subject = parsed.subject?.replace(/\s+/g, ' ').trim() || '(no subject)';
  const emlName = original.name.toLowerCase().endsWith('.eml')
    ? filename(original.name.slice(0, -4))
    : filename(subject);
  const files = [new File([original], `${emlName || 'message'}.eml`, {
    type: 'message/rfc822',
    lastModified: original.lastModified
  })];
  const omitted = [];
  let totalBytes = original.size;

  for (const attachment of parsed.attachments) {
    const inlineImage = attachment.disposition === 'inline' && attachment.mimeType.startsWith('image/');
    if (attachment.related || inlineImage) continue;
    if (!attachment.filename && attachment.disposition !== 'attachment') continue;

    const name = filename(attachment.filename || '') || `attachment-${files.length + omitted.length}`;
    const file = new File([attachment.content], name, { type: attachment.mimeType });
    if (totalBytes + file.size > maxBytes) {
      omitted.push(name);
      continue;
    }
    files.push(file);
    totalBytes += file.size;
  }

  return { prompt: `FYI: ${subject}`, files, omitted };
}
