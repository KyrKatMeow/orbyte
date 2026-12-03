# Orbyte shared React Native app

This Expo project is the shared React Native client for iOS, Android, and web. Screens, navigation, API calls, and product behavior live in TypeScript under `src/`; the web client is React Native Web, not a WebView or a separately implemented HTML app. Native iOS uses system glass where available; the web and Android render the same screen structure with platform-appropriate controls.

## Run on both simulators

Install dependencies once:

```sh
npm ci
npx expo prebuild
```

Start Metro in one terminal:

```sh
npx expo start --dev-client
```

Build and launch the native app from another terminal:

```sh
npx expo run:ios
npx expo run:android
```

## Open the iOS project in Xcode

The checked-in native project is `ios/Orbyte.xcodeproj`. Install the CocoaPods dependencies once, then open the generated workspace:

```sh
cd ios
pod install
open Orbyte.xcworkspace
```

Select the `Orbyte` scheme and an iPhone or iPad simulator. To regenerate the native project after changing Expo config or native modules, run `npx expo prebuild --platform ios` from this directory, then run `pod install` again. Device builds require your own Apple Developer signing team and provisioning profile.

## Web build

The web export uses the shared screens and is staged at `/rn/` so it can be reviewed on the beta Pages site without replacing the current release client:

```sh
npm run export:web
```

The export writes to `../pages/rn`. The Pages worker serves that route and sends unknown `/rn/*` paths to the Expo Router single-page entry point. Production routing stays on the current client until shared feature coverage is complete and the beta has been reviewed.

The simulator or emulator must have the matching development build installed. Rebuild after adding or changing a native module or app config plugin. For JavaScript-only changes, Metro Fast Refresh is sufficient.

## Current implementation

The native client has API-backed authentication and MFA, friends and message requests, DMs and messaging, servers and channel navigation, profiles, feed posts and stories, nearby-place search and community suggestions, server management, account security and sessions, Plus/diamonds, settings, and leaderboards. Feature coverage remains partial; this client is not yet at complete Orbyte API parity. Voice/video calling, a shared interactive map canvas, and several deeper administration and moderation workflows still need implementation and verification.

Android Google Maps requires an application-restricted Maps SDK key configured at build time. The current shared Map tab therefore uses Orbyte's location and place APIs in a native discovery interface without embedding a web map. iOS and Android system map renderers also use their respective platform map providers.

## Checks

```sh
npx expo lint
npx tsc --noEmit
npx expo export --platform android --output-dir /tmp/orbyte-android-export
```

## Design note

Shared client direction: conversational, quick, quietly distinctive. Keep the graphite interface restrained; let real conversations, community art, and the Orbyte orbit mark carry color. Use the existing orbit mark as the recurring signature and preserve clear information hierarchy across touch and pointer layouts.

The visual audit and craft principles are adapted from [Unslop](https://github.com/heydamir/unslop), by Damir Sokolovsky, licensed CC BY 4.0.
