# InoInk for CrossPoint

This experimental plugin browses a companion's Inoreader catalog and downloads individual articles as EPUBs. It is read-only: reading or downloading an article does not mark it read. No browser needs to remain open.

On a trusted computer, build the InoInk CrossPoint companion and start `inoink-crosspoint setup --data DIR` with a separate private data directory. Inoreader's **Preferences → Developer API** needs the exact redirect URI `https://justmytwospence.github.io/InoInk/callback.html`. Open the InoInk settings card in CrossPoint's web UI and select **Sign in with Inoreader**, or open `http://127.0.0.1:8788/setup` on the computer running setup. Enter `confirm CODE` with the displayed code in the setup terminal, enter your App ID and App key on the local setup page, and approve read access. To reauthorize the same account later, stop the companion, run setup again and enter `reauthorize CODE` instead. You may close the browser after success. Setup is loopback-only, not a LAN service.

Start the companion and pair this reader using its `pair` command and reachable origin. If the static plugin is already installed, copy only the generated `config.json` into its existing folder; otherwise copy the generated `inoink` folder into a supported SD plugin directory. Remove the staged copy from the computer and reboot the reader. Open **Home → Plugins → InoInk** to browse, search and download; downloaded books remain available offline in Library. Delete books from the reader when no longer wanted. Full build, setup and pairing instructions are in `doc/INOINK-CROSSPOINT.md` in the InoInk repository.

`config.json` contains a reader-specific bearer token. Treat it as a password: transfer it privately, do not share or commit it, and protect the SD card. Use only a trusted network; CrossPoint does not verify HTTPS certificates. Revoke a lost reader with the companion's `revoke --device ID` command. Re-pairing creates a new ID and token; remove the old plugin folder before installing its replacement. Revocation does not delete books already downloaded.

This plugin is licensed under AGPL-3.0-or-later; see `LICENSE`.
