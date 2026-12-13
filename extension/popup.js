import { getDotUrl } from './settings.js';
import './file-transfer.js';

const dotInput = document.getElementById('dot-url');
const sampleButton = document.getElementById('sample');
const status = document.getElementById('status');

const { dotUrl } = await chrome.storage.local.get('dotUrl');
try {
  dotInput.value = getDotUrl(dotUrl);
} catch {
  dotInput.value = typeof dotUrl === 'string' ? dotUrl : '';
  showStatus('Open your Dot conversation in ChatGPT, paste its address here, and click Save.');
}

document.getElementById('settings').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await saveDotUrl();
    showStatus('Dot link saved.');
  } catch (error) {
    showStatus(error.message);
  }
});

sampleButton.addEventListener('click', prepareSample);

async function prepareSample() {
  sampleButton.disabled = true;
  showStatus('Preparing your Dot draft…');
  try {
    await saveDotUrl();
    const response = await fetch(chrome.runtime.getURL('fixtures/hotel-booking.eml'));
    if (!response.ok) throw new Error('Could not open the sample booking.');
    const file = new File([await response.blob()], 'hotel-booking.eml', { type: 'message/rfc822' });
    const reply = await chrome.runtime.sendMessage({
      type: 'prepare-draft',
      file: await sendToDotFiles.encode(file)
    });
    showStatus(reply?.ok ? reply.status : reply?.error || 'The Dot draft could not be prepared.');
  } catch (error) {
    showStatus(error.message);
  } finally {
    sampleButton.disabled = false;
  }
}

async function saveDotUrl() {
  const url = getDotUrl(dotInput.value.trim());
  await chrome.storage.local.set({ dotUrl: url });
  dotInput.value = url;
}

function showStatus(message) {
  status.textContent = message;
  status.hidden = false;
}
