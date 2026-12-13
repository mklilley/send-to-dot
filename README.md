# Send to Dot

Send one Gmail message to an editable ChatGPT Dot draft. The draft starts with `FYI: [subject]` and includes the original `.eml` plus the files attached to that message. Review the draft and press **Send** yourself.

## Install from GitHub

1. Open the [latest GitHub release](https://github.com/mklilley/send-to-dot/releases/latest). Under **Assets**, download `send-to-dot-<version>.zip` and extract it.
2. Open `chrome://extensions` or `brave://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select the extracted `send-to-dot-<version>` folder containing `manifest.json`. Refresh any Gmail tabs that were already open.

## Set up your Dot

The Dot conversation URL is the address of the ChatGPT conversation where you want the extension to prepare your drafts.

1. In the same browser, sign in to ChatGPT and open your Dot’s conversation. Copy the full address from the address bar.
2. Open **Send to Dot** from the browser toolbar. If the icon is hidden, find it in the browser’s **Extensions** menu.
3. Paste the address into **Dot conversation URL** and click **Save**.

## Try the sample booking

Choose **Try a sample hotel booking** in the toolbar. Look for an unsent draft with `hotel-booking.eml` and `Arrival instructions.txt`. The sample has two stays in an HTML table inside the original email.

To check that the Dot reads the table, ask it to list each stay's dates, room, and total, then send the sample yourself. The expected results are:

- 22–23 January 2027, Harbour Twin, GBP 145.00.
- 23–25 January 2027, Courtyard King, GBP 260.00.

## Use it from Gmail

Open the three-dot menu on the individual message and choose **Send to Dot**. The extension retrieves Gmail’s original `.eml` in the background and opens your editable Dot draft with its attachments. The extension looks for the English Gmail menu labels.

If the direct download fails, the extension can open Gmail’s **Original Message** tab and close it once the draft is ready. If needed, open **Show original** on the message and choose **Send to Dot** beside **Download original**.

To attach a saved email directly, use Gmail’s **Download message** command and add the resulting `.eml` with the attachment button in your Dot conversation.

The extension looks for the matching Dot across the open ChatGPT windows in your browser profile. If the Dot is closed or has an unsent draft, it looks for another ChatGPT page it can navigate to the Dot. It opens a separate tab when it needs one to protect an existing draft.

Send to Dot reads the email after you choose to share it, parses it locally, and stores only the destination link. Inline images stay in the original email. Drive links stay as links. The combined browser transfer allows up to 47 MiB, and ChatGPT shows its own upload limits and file errors. Attaching files can start the upload before you submit the draft.

## Build from source

Use Node.js 22 or later.

```sh
npm ci
npm run build
```

Use **Load unpacked** to select the generated `dist` folder, then [set up your Dot](#set-up-your-dot). After rebuilding, click **Reload** on the Send to Dot card in the extensions page and refresh Gmail.

Run `npm test` to build and check original bytes, MIME parsing, and destination validation. With the `zip` utility installed, `npm run package` builds the versioned download in `release/`.
