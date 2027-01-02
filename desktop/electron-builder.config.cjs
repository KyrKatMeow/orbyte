// ORBYTE_BETA=1 makes "Orbyte Beta", which opens the beta site and sits next to the normal app.
const beta = process.env.ORBYTE_BETA === '1';
const name = beta ? 'Orbyte-Beta' : 'Orbyte';
// Set by the workflow when the Apple signing secrets exist. Without them the app is signed ad hoc.
const signed = Boolean(process.env.CSC_LINK);

module.exports = {
  appId: beta ? 'fun.orbyte.desktop.beta' : 'fun.orbyte.desktop',
  productName: beta ? 'Orbyte Beta' : 'Orbyte',
  copyright: 'Copyright © 2026 Orbyte',
  extraMetadata: { orbyteBeta: beta },
  directories: { output: 'dist', buildResources: 'build' },
  files: ['src/**/*', 'package.json'],
  asar: true,
  electronLanguages: ['en', 'en-US', 'da', 'fr', 'uk'],
  protocols: [{ name: 'Orbyte', schemes: ['orbyte'] }],
  publish: beta ? null : [{ provider: 'generic', url: 'https://github.com/KyrKatMeow/orbyte/releases/download/desktop', channel: 'latest' }],
  mac: {
    category: 'public.app-category.social-networking',
    icon: 'build/icon-mac.png',
    target: ['dmg', 'zip'],
    artifactName: `${name}-mac-\${arch}.\${ext}`,
    identity: signed ? undefined : '-',
    hardenedRuntime: signed,
    notarize: signed && Boolean(process.env.APPLE_ID),
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    extendInfo: {
      NSMicrophoneUsageDescription: 'Orbyte uses the microphone for voice messages and calls.',
      NSCameraUsageDescription: 'Orbyte uses the camera for video calls.',
      NSLocationUsageDescription: 'Orbyte uses your location when you share it on the map.'
    }
  },
  dmg: {
    title: beta ? 'Orbyte Beta' : 'Orbyte',
    background: 'build/dmg.png',
    window: { width: 600, height: 380 },
    iconSize: 104,
    contents: [{ x: 160, y: 180, type: 'file' }, { x: 440, y: 180, type: 'link', path: '/Applications' }]
  },
  win: { icon: 'build/icon-win.png', target: [{ target: 'nsis', arch: ['x64'] }] },
  nsis: {
    oneClick: true,
    perMachine: false,
    artifactName: `${name}-Setup.\${ext}`,
    runAfterFinish: true,
    createDesktopShortcut: true
  }
};
