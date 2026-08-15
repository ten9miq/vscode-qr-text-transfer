# QR Text Transfer

[English](README.md) | [日本語](README.ja.md)

QR Text Transfer is a VS Code extension for moving selected text to another environment through one or more QR codes, without uploading that text anywhere. It preserves UTF-8 text including Japanese, emoji, line endings, tabs, spaces, source code, and JSON.

## Encode text

1. Select text in an active editor.
2. Run **QR Text Transfer: Encode Selection to QR** from the Command Palette or editor context menu.
3. If there is no selection, confirm that you want to encode the entire document.
4. Scan each displayed QR code. Use **Previous** / **Next**, **First** / **Last**, or the Left / Right arrow keys to navigate multi-packet transfers.

The WebView shows the original byte count, encoded payload size, compression ratio, Base45 character count, and QR count.

## Decode a transfer

Paste the QR scanner results into an editor with one `QTXT1:` packet per line. Packet order does not matter and blank or unrelated lines are ignored.

- Select the packet lines and run **QR Text Transfer: Decode QR Transfer**, or
- Run the command with no selection and choose the Clipboard or the entire active document.

The restored text opens in a new untitled editor. Identical duplicate packets are accepted. Missing, conflicting, mixed-transfer, corrupted, and unsupported packets produce an error instead of partial output.

## Privacy

All encoding, compression, QR generation, and decoding are performed locally. This extension does not upload transferred text to any external service.

The extension has no telemetry, analytics, cloud storage, or external API calls. The `qrcode` dependency generates QR images inside the extension host.

## Protocol overview

Encoding uses this local pipeline:

```text
Text → UTF-8 → Brotli or raw bytes → chunks → Base45 → QTXT1 packets → QR
```

The smaller of Brotli-compressed and raw UTF-8 data is selected. Every packet uses the QR Alphanumeric mode, error correction level L by default, an eight-hex-digit transfer ID, sequence metadata, and a CRC32 checksum over the complete binary payload.

```text
QTXT1:<ID>:<SEQ>:<TOTAL>:<TYPE>:<CRC>:<BASE45_DATA>
```

`TYPE` is `B` for Brotli and `N` for uncompressed data. The default maximum final packet length is 2,000 characters, including the header. QR version selection is automatic.

Settings:

- `qrTextTransfer.errorCorrectionLevel`: `L` (default), `M`, `Q`, or `H`
- `qrTextTransfer.chunkSize`: maximum final packet length (default `2000`)
- `qrTextTransfer.brotliQuality`: Brotli quality from `0` to `11` (default `11`)

## Known limitations

- The extension displays QR codes but does not scan or recognize QR images.
- Scanner results must preserve packet text exactly and place each packet on its own line.
- Transfers are not encrypted. Anyone who scans every QR packet can reconstruct the text.
- Sequence and total fields support at most 999 packets.
- Camera quality, display scaling, glare, focus, and scanner behavior require manual testing on the intended devices.

## Development

Requirements: Node.js 20 or later and npm.

```bash
npm install
npm test
npm run compile
```

The test suite covers RFC 9285 Base45 vectors, compression choice, CRC32, packet validation, shuffled and duplicate packets, error cases, whitespace, Japanese, emoji, source code, JSON, long lines, and at least 100 KB of mixed Japanese text.

## Building a VSIX

Replace the placeholder `publisher` (`replace-me`) and repository URL in `package.json` before Marketplace publication. Then run:

```bash
npm install
npm test
npm run package
```

The resulting `.vsix` can be installed with **Extensions: Install from VSIX...** in VS Code.

## License

MIT. QR generation uses [`qrcode`](https://www.npmjs.com/package/qrcode), which is also MIT-licensed. No source code from other QR extensions is included.
