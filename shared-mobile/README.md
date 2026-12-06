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

The client has API-backed authentication and MFA, friends and message requests, DMs and messaging, servers and channel navigation, profiles, feed posts and stories, nearby-place search and Echoes, server management, account security and sessions, Plus/diamonds, settings, Wrapped, and leaderboards. Direct audio calls and server voice rooms use the Orbyte call signaling API with native WebRTC media. Broader administration and moderation coverage still needs comparison against the full Orbyte API.

## Native voice calls

Voice calls require `react-native-webrtc`, the included Expo config plugin, and a custom native build. Expo Go does not include WebRTC. After changing its version or plugin settings, regenerate the native project and install pods before opening Xcode:

```sh
npx expo prebuild --platform ios
npx pod-install
open ios/Orbyte.xcworkspace
```

Run `npx expo run:ios` or `npx expo run:android` to make and install a development build. Calls currently support audio, in-app incoming call prompts, mute/deafen controls, and a local start-muted preference. They do not add end-to-end encryption for stored chat messages.

Android Google Maps requires an application-restricted Maps SDK key configured at build time. The current shared Map tab therefore uses Orbyte's location and place APIs in a native discovery interface without embedding a web map. iOS and Android system map renderers also use their respective platform map providers.

## Checks

```sh
npx expo lint
npx tsc --noEmit
npx expo export --platform ios --output-dir /tmp/orbyte-ios-export
npx expo export --platform android --output-dir /tmp/orbyte-android-export
npx expo export --platform web --output-dir /tmp/orbyte-web-export
```

## Design note

Shared client direction: conversational, quick, quietly distinctive. Keep the graphite interface restrained; let real conversations, community art, and the Orbyte orbit mark carry color. Use the existing orbit mark as the recurring signature and preserve clear information hierarchy across touch and pointer layouts.

The visual audit and craft principles are adapted from [Unslop](https://github.com/heydamir/unslop), by Damir Sokolovsky, licensed CC BY 4.0.
