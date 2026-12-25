# Update signing keys

`mygo-update.pub` is the public key embedded in release builds. It may be committed.

`mygo-update.key` is the private key used only while signing releases. It is gitignored and must be backed up in a password manager and the `MYGO_UPDATER_PRIVATE_KEY` CI secret. Losing it prevents existing installations from accepting future updates.

Generate a new pair only for a new application or when intentionally rotating the update identity:

```sh
npx mygo-cli keygen -o update
```

