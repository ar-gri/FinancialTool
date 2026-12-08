# comdirect secrets

What the app stores for the comdirect connection, how it is protected, and what the optional "remember Zugangsnummer and PIN" changes.

## Desktop vault (`electron/secrets.js`, `electron/vault.js`)

- Entries: client id and secret, session tokens, and only on request the remembered Zugangsnummer and PIN (`comdirect.login`).
- Each entry is sealed twice. First AES-256-GCM with a key from the master password (scrypt N=2^17, r=8, p=1, 128 MB, 16-byte salt, NFKC-normalised, at least 12 characters, random 12-byte nonce per write). Then Electron `safeStorage`, whose key is in the OS keychain. Writes fail when no real keychain exists (`basic_text` is refused).
- Format v3 (#107) binds each ciphertext to its entry name through GCM additional data, so entries cannot be swapped inside the file. A v2 file is upgraded once on the next unlock; if the write fails the old file stays and the vault stays locked.
- The file is flushed (`fsync`) before the atomic rename and has mode 0600.
- A v3 file cannot be read by an older app version, which treats it as no vault. Downgrading is not supported.
- The vault never locks while the app runs. That is deliberate: the 30-day keep-alive needs the key in memory. A restart locks it.

### Audit, 2026-12-08

Accepted: scrypt at these settings meets the OWASP minimum; Argon2id would be preferred and is a possible later change (the parameters are stored in the file). The master password has a length check only, no strength estimator. Not audited: `safeStorage` and the Capacitor secure-storage plugin themselves.

## Remembered Zugangsnummer and PIN

Off by default. A checkbox at sign-in turns it on; the login is stored only after the bank accepted it. Reconnect then needs a re-check of the user: the master password on the desktop, the fingerprint on Android when it is enabled for the app lock, else the app lock password. The TAN is still required.

Risk: whoever has the unlocked device and the master password (or fingerprint) can start a sign-in; the TAN still protects the session. Zugangsnummer and PIN also work on the comdirect website, so a leak reaches beyond this app. Unticking the box at the next sign-in, "Forget stored login" and "Remove login" delete the stored values. The renderer never receives the PIN: status carries only `hasStoredLogin`.

## Android

Client id, secret, tokens and the remembered login are in the Keystore through the secure-storage plugin, under the `comdirect.` prefix; there is no master password. The app lock password or fingerprint gates Reconnect in the WebView, which is a safeguard against casual use and not a boundary against code running in the WebView: `bridge.reconnect()` itself checks nothing there.

## Known limits

- Android: the Keystore plugin (`capacitor-secure-storage-plugin`) encrypts values with an RSA key (PKCS#1 v1.5 padding) that needs no user authentication and is hardware-backed only where the phone supports it. On a rooted phone or with root malware the client secret, tokens and the remembered PIN can be read. Decision 2026-12-08: kept as is; a password layer for the PIN and no PIN on Android were considered.
- Unticking "remember" takes effect when the bank accepts the next sign-in; "Forget stored login" deletes at once, also while the vault is locked.
- A `forgetLogin` issued in the instant between the bank accepting a reconnect and the login being written back is overwritten. Not fixed: closing it needs a generation bump that would also abort a running sync.
- The vault directory is not fsynced after the rename (durability only; the rename stays atomic).
