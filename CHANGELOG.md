# Changelog

[English](CHANGELOG.md) | [日本語](CHANGELOG.ja.md)

## 0.2.0

- Add QTXT2 file transfers with original file names, extensions, and exact binary restoration, including PDF, ZIP, and empty files.
- Add a file encoding command to the Command Palette and Explorer context menu, and save decoded files through a Save dialog.
- Keep QTXT1 text transfers compatible and reject mixed or unsupported protocol versions.

## 0.1.2

- Focus the QR WebView and its document when it opens so Left and Right arrow keys can navigate QR packets immediately.

## 0.1.1

- Improve Marketplace discoverability with search keywords and a more descriptive summary.

## 0.1.0

- Encode selected text or an entire document as one or more local QR codes.
- Select raw or Brotli-compressed UTF-8 automatically.
- Use the QTXT1 protocol with Base45, CRC32, transfer IDs, and ordered packet metadata.
- Navigate QR packets in a WebView with buttons or arrow keys.
- Decode shuffled packet text from an editor selection, document, or clipboard.
- Validate duplicate, missing, mixed, and corrupted packets.
- Generate one or more QR codes from original UTF-8 text without QTXT1, Brotli, or Base45 in plain text mode.
- Limit both modes to `qrTextTransfer.maxQrVersion` (default `30`) and reuse fitting plain-text lengths for faster generation.
- Regenerate either WebView mode with a dynamic maximum QR version from `4` to `40`, cache recent results, and show the actual version of the displayed QR code.
- Localize commands, settings, notifications, errors, and the QR WebView for the Japanese VS Code display language.
- Lazily generate the selected WebView mode with a loading indicator, including a command that starts directly in plain text mode without protocol processing.
