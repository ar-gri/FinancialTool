# Sync between devices without a server

Research for backlog #64. Question: can two installations (phone and phone, or phone and desktop) exchange data without a server that we run? Yes, in several ways. The transport is the smaller problem; the data model is the larger one.

## What exists today

`DataTransfer` (`src/app/data/data-transfer.ts`) exports the whole data set, receipts included, as one JSON file and imports it in `merge` or `replace` mode (`src/app/data/transfer-plan.ts`). That is a manual sync. Merge only adds records whose id the device does not have yet (the preview counts them as `skipped` otherwise).

## Prerequisite for any automatic sync: a merge that handles edits and deletes

No option below works well without this. Records in `src/app/data/model.ts` have ids but no `updatedAt` and no record of deletions. Consequences with today's model:

- An edited transaction on device A is ignored on device B, because B already has the id.
- A transaction deleted on A comes back on the next sync from B.
- `settings`, `game` and the budget limits are single objects, so two devices that changed them cannot be merged field by field.

Needed: an `updatedAt` per record (hybrid logical clock or ISO time plus device id), tombstones for deleted records (dropped after some weeks), and a rule per single object (last writer wins per field is enough for a household app). A CRDT library (Automerge, Yjs) would replace this hand-written merge, but it changes the stored format and adds a dependency; not recommended for a few hundred rows.

Also needed: receipts are separate files and must be matched by content hash, not by path. comdirect credentials and tokens stay out of the sync (they live in the keystore per device).

## Options

**1. Shared folder, synced by a third-party tool (Syncthing, Nextcloud, Dropbox, Drive).** The app writes `kakeibo-sync.json` (plus receipt files) to a folder the user picks. The sync tool moves it between devices. Syncthing is peer to peer and needs no server at all. Each device reads the other devices' files, merges, writes its own. Effort: small transport, plus the merge layer. Open point, not verified: Capacitor Filesystem cannot pick an arbitrary folder on Android (Storage Access Framework); a plugin or small native code is probably needed. Needs the user to set up the sync tool. Devices do not need to be online at the same time with a cloud tool; with Syncthing at least one must be online to hand over.

**2. WebRTC data channel, pairing by QR code.** Device A shows a QR code with its connection offer, device B scans it and shows an answer QR code, A scans that. Data then flows directly between the devices. The same code runs in the Android WebView and in Electron. On one Wi-Fi no STUN or TURN is needed. Across networks it needs a public STUN server (free, not ours, sees only IP addresses) and fails behind some NATs without TURN. Both devices must be open at the same time. Effort: medium (scanner plugin, signalling UI, chunked transfer of receipts). Not verified on the target Android WebView.

**3. Local network transfer (HTTP or WebSocket).** One device listens, the other connects to its address, shown as a QR code with a one-time key. Electron can listen easily. An Android WebView cannot open a listening socket, so phone-as-server needs a native plugin; phone-to-desktop works with only the desktop listening. Same Wi-Fi required, both devices open. Effort: small for phone and desktop, medium for phone and phone.

**4. Bluetooth, Wi-Fi Direct or Google Nearby Connections.** Works without any shared network. Android only in practice, needs native code and runtime permissions, and iOS has a different stack. Highest effort, little gain over option 2 or 3 for a household.

**5. Encrypted file in the user's own cloud account (Google Drive app data folder, iCloud).** The app uploads one encrypted blob; every device pulls and merges. No server of ours, but it needs a provider login (OAuth, a Google Cloud project, store review for scopes) and ties each platform to its cloud. Effort: high for the platform glue.

**6. QR codes only, no connection.** Rejected: a data set of a few hundred transactions is tens to hundreds of kilobytes, and receipts are images. That is hundreds of QR frames.

## Recommendation

Build the merge layer first (all options need it), then pick one transport. Option 1 is the cheapest for the user's own two devices if they accept installing Syncthing; option 2 gives sync inside the app with no extra software. Option 3 is the quickest way to desktop and phone sync. The decision between them is the user's: it depends on whether an extra app is acceptable and whether phone-to-phone or phone-to-desktop matters more.
