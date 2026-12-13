import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { prepareEmail } from '../dist/email.js';
import { getDotUrl } from '../extension/settings.js';

test('preserves binary files across JSON-based browser messaging', async () => {
  const bytes = Uint8Array.from({ length: 25 * 1024 + 1 }, (_, index) => index % 256);
  const file = new File([bytes], 'attachment.bin', { type: 'application/octet-stream' });
  const { encode, decode } = globalThis.sendToDotFiles;
  const message = JSON.parse(JSON.stringify(await encode(file)));
  const result = decode(message);
  assert.equal(result.name, file.name);
  assert.equal(result.type, file.type);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), bytes);
});

test('preserves the original EML and attaches only the separate booking file', async () => {
  const bytes = await readFile(new URL('../extension/fixtures/hotel-booking.eml', import.meta.url));
  const original = new File([bytes], 'gmail-message', { type: 'message/rfc822' });
  const result = await prepareEmail(original);

  assert.equal(result.prompt, 'FYI: Example Harbour Hotel booking confirmation');
  assert.deepEqual(result.files.map((file) => file.name), [
    'Example Harbour Hotel booking confirmation.eml',
    'Arrival instructions.txt'
  ]);
  assert.deepEqual(Buffer.from(await result.files[0].arrayBuffer()), bytes);
  assert.match(await result.files[0].text(), /<table>[\s\S]*Harbour Twin[\s\S]*Courtyard King[\s\S]*<\/table>/);
  assert.match(await result.files[1].text(), /DEMO-4821/);
  assert.deepEqual(result.omitted, []);
});

test('decodes a folded MIME subject and handles emails with no files', async () => {
  const original = new File([
    'From: reception@example.com\r\n',
    'Subject: =?UTF-8?Q?H=C3=B4tel?=\r\n',
    ' confirmation\r\n\r\n',
    'Your room is booked.\r\n'
  ], 'Confirmation.eml');
  const result = await prepareEmail(original);
  assert.equal(result.prompt, 'FYI: Hôtel confirmation');
  assert.deepEqual(result.files.map((file) => file.name), ['Confirmation.eml']);
});

test('rejects an HTML sign-in page instead of attaching it as an EML', async () => {
  const fake = new File(['<html><title>Sign in</title></html>'], 'message.eml');
  await assert.rejects(() => prepareEmail(fake), /does not look like an original email/);
});

test('limits the destination to a ChatGPT Dot or a specific conversation', () => {
  assert.equal(getDotUrl(), 'https://chatgpt.com/dots');
  assert.equal(getDotUrl('https://chatgpt.com/dots/'), 'https://chatgpt.com/dots');
  assert.equal(
    getDotUrl('https://chatgpt.com/dots/test-dot~test-thread'),
    'https://chatgpt.com/dots/test-dot~test-thread'
  );
  assert.equal(getDotUrl('https://chatgpt.com/c/dot-conversation'), 'https://chatgpt.com/c/dot-conversation');
  for (const url of [
    'https://chatgpt.com.example/dots',
    'https://example.com@chatgpt.com/dots',
    'https://chatgpt.com/',
    'http://chatgpt.com/dots'
  ]) {
    assert.throws(() => getDotUrl(url), /Enter a Dot or conversation link/);
  }
});
