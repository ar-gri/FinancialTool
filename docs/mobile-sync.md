# Sync between devices

Backlog #64. The phone and the desktop app keep their data equal through one encrypted file in a folder "FinancialTool Sync" in your own Google Drive. No server of ours is involved. Options that were considered and why Drive was chosen: [mobile-sync-options.md](mobile-sync-options.md).

Sync is off by default. The view "Sync" in the sidebar (phone and desktop app, not the browser build) switches it on.

## Set up Google (once)

The app has no shared Google client. You create your own, so no Google review of the app is needed.

1. Open the Google Cloud console and create a project.
2. Enable the Google Drive API for it.
3. Configure the OAuth consent screen. User type "External" is fine.
4. Set the publishing status to **In production**. In "Testing" Google expires the login after 7 days and sync stops until you connect again. The app only asks for the `drive.file` scope, which reaches only files the app created. Google's device login rejects the hidden-folder scope `drive.appdata` ("Invalid device flow scope"), so the files are visible in My Drive. I expect Google not to require verification for `drive.file`, but that was not checked.
5. Create an OAuth client ID of the type **TVs and limited-input devices**. Copy the client ID and the client secret.

## Connect a device

1. Open "Sync" in the app.
2. Enter client ID, client secret and a passphrase. Use the same three values on every device.
3. Press "Connect Google Drive".
4. Open the address shown (google.com/device) on any device, enter the code and approve.
5. The first sync runs by itself. From then on it runs at app start, when you return to the app (at most once a minute), on "Sync now" and 2 seconds after the last change you make on this device. Other devices fetch the change at their next start, return or "Sync now"; Drive does not push.

## How it works

- The data is compared record by record with a local ledger (`kakeibo.sync.ledger` in `localStorage`). Each changed record gets a time stamp; a deleted record leaves a marker that is kept for 60 days. The newer change wins. `kakeibo.json` and the export format do not change.
- The file in Drive is encrypted with AES-256-GCM. The key comes from the passphrase (PBKDF2-SHA256, 600,000 rounds, stored in the file; files from older versions use 250,000 and still open). A new file needs a passphrase of at least 12 characters; an existing file keeps opening with the passphrase it was written with. Google only sees ciphertext.
- Receipt photos are separate encrypted files named by their SHA-256 hash and are fetched when a transaction with a receipt arrives.
- Client ID, client secret, passphrase and the login token are stored in the Android Keystore (phone) or with Electron `safeStorage` (desktop). The desktop sync calls Google through the main process, which only talks to `oauth2.googleapis.com` and `www.googleapis.com`.
- A new device that meets an existing file for the first time lets the file win on conflicts, so the defaults of a fresh install do not overwrite synced data.

## Limits

- Not synced: theme and language, the comdirect login and the comdirect session.
- If two devices edit the same record, the later edit wins as a whole; fields are not merged.
- "Later" is measured by each device's own clock (`Date.now()`), not by a shared one. The time stamp is the time of the sync that detects a change. A device whose clock runs ahead overwrites newer edits and deletions from the other device. This is inherent to last-writer-wins. Keep date and time on automatic (network time) on every device. Each device writes the time of its last sync into the file, and the sync page lists them. The page also warns when the clock of the device that wrote the file last differs from this one by more than 5 minutes (measured against the upload time Drive records), and counts the local edits that a newer change from another device replaced. A device from an older version of the app rewrites the file without the device list, so the list starts over at the next sync of a new version. Deletions that lose to a newer edit are not counted. If a clock was ahead, its time stamps stay in the future: an edit on a correct device wins only once real time passes the wrong stamp, which can take as long as the clock was off. If a clock was behind, set it right and edit the affected records again.
- The order of rules and categories is kept per device. Records from another device are appended at the end.
- After 60 days the deletion marker is dropped. A device that was offline for longer removes its unchanged copy of such a record; if it changed the record meanwhile, the record stays and is sent again.
- If the sync file is deleted from Drive, the next sync uploads everything on each device again; nothing is removed locally.
- A lost passphrase makes the file unreadable. Delete the folder "FinancialTool Sync" from Drive and connect again; the data on each device stays.
- Receipt files that no transaction refers to any more stay in Drive.
- If a receipt file is missing or unreadable in Drive, the transaction arrives without it, and the next sync on that device removes the receipt reference on the other devices too.
- "Disconnect" removes the settings from this device only. "Reset all data" also removes the sync settings and the ledger. Before that it uploads the reset state, so the file in Drive is reset too and other devices follow on their next sync; the reset asks whether the budgets stay.
