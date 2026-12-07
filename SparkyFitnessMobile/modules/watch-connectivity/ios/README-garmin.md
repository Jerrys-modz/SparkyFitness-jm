# Garmin (Connect IQ) on iOS

`GarminLink.swift` is the iOS transport for the Garmin watch app, the second
thin layer beside Android's `GarminLink.kt`. It is written against Garmin's
Connect IQ iOS SDK (Garmin's public `connectiq-companion-app-sdk-ios` repo). It
builds against the real `ConnectIQ.xcframework` and has been run on a real
watch: the Settings row, the watch picker in Garmin Connect and the Goals page
all work. The SDK is not vendored because of Garmin's licence terms.

Until `ConnectIQ.xcframework` is added the whole file compiles to a stub
(`#if canImport(ConnectIQ)`), `isGarminAvailable()` is false and the app builds
as before.

To try it:

1. Download the Connect IQ Mobile SDK for iOS from Garmin (developer account;
   check its licence before committing the framework to a public repo) and
   add `ConnectIQ.xcframework` to this pod's folder and to
   `WatchConnectivityModule.podspec`: `s.vendored_frameworks =
   'ConnectIQ.xcframework'`, and also `s.exclude_files =
   'ConnectIQ.xcframework/**/*'`. Without the exclusion the pod's `**/*.h`
   source glob picks up the SDK's own headers and its umbrella header fails with
   "`ConnectIQ.h` file not found".
2. `npx expo prebuild --clean` (the `withGarminIos` plugin adds `gcm-ciq` to
   `LSApplicationQueriesSchemes`, the `sparkyfitness-ciq` return scheme and the
   two Bluetooth usage strings the SDK needs: it starts CoreBluetooth, and iOS
   ends an app that does so without them).
3. Build to a real iPhone with Garmin Connect installed and a paired watch,
   open Settings > Garmin, tap **Choose watches in Garmin Connect**.

Notes from building it against the real SDK: the framework is dynamic and
CocoaPods embeds it; `-ObjC` comes from the Expo project default; Swift imports
`ConnectIQ.sharedInstance()` as an optional when it is assigned to a `let`; and
the SDK is only called on the main thread (it creates CoreBluetooth with no
queue). A release build also needs `GARMIN_WATCH_APP_RELEASED` set to `true`
(`src/constants/garmin.ts`) until the watch app is on the Connect IQ Store.

Known iOS limits: messages from the watch reach the phone only while the app is
alive (iOS suspends it), so the watch's glance refreshes when the app is open
or running in the background, not otherwise. Protocol: `agent-docs/garmin.md`.
