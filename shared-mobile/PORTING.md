# Shared mobile client

`shared-mobile` is the React Native/Expo project for iOS and Android. It uses
one screen implementation for both platforms, with native Liquid Glass on
iOS 26+ and native Apple Maps on iOS. Android uses the same screen layouts and
native Google Maps when a Maps SDK key is supplied at build time.

For Android Maps, set `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` to a key restricted to
`com.kyrylo89.orbyte` and the signing certificate, then rebuild the native
app. Without a configured key, the Map screen keeps its working nearby place
list and search controls.

Native changes such as `expo-maps` require a new development or release build;
Metro reload alone cannot add the native module to an existing binary.

The existing SwiftUI and Capacitor apps remain the reference for screen
behavior while the shared client is ported. This project does not yet contain
every screen and action from the SwiftUI app, so it is not ready to replace the
released iOS app or the Android package.
