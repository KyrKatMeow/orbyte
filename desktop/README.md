# Orbyte for macOS and Windows

An Electron app that shows the live web client (`https://orbyte.fun/`) in its own window. Web changes reach it without a new app version.

What the app adds to the website:

- a title bar that takes the colour of the current theme
- notifications that open the right chat, an unread badge, and a tray or menu bar icon
- a window picker for screen sharing
- `orbyte://` links: `orbyte://dm/ID`, `channel/ID`, `user/ID`, `post/ID`, `invite/CODE`
- "Playing …" on a profile, from the list of open apps
- updates

## Work on it

```sh
cd desktop
npm install
npm start                                     # opens the live site
ORBYTE_URL=http://localhost:8788/ npm start   # opens a local copy
npm test
```

`src/main.js` is the app, `src/preload.js` is everything the page may ask it for, `src/page.js` runs inside the page.

## Release it

1. Raise `version` in `package.json`. Installed copies only update to a higher number.
2. Push to `beta`. GitHub builds **Orbyte Beta** for both systems, starts each one to check it, and attaches the files to the run under Actions.
3. Merge `beta` into `main`. GitHub builds the real app and puts it in the release with the tag `desktop`. The download page and the updater always read that release, so there is nothing else to change.

To build on your own computer, run `npm run dist:mac` on a Mac or `npm run dist:win` on Windows. Files land in `desktop/dist`.

## Signing

Without certificates the apps work, but macOS and Windows warn people the first time, and the Mac app cannot install updates itself. It shows a button to the download page instead.

To sign the Mac app, join the Apple Developer Program, export a "Developer ID Application" certificate as a `.p12` file, and add these repository secrets on GitHub: `MAC_CERTIFICATE` (the file as base64), `MAC_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. The next build is signed and notarized.
