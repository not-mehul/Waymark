# Waymark — Android shell (Capacitor)

The Android app the Svelte rewrite ships as. It is a [Capacitor 8](https://capacitorjs.com)
project set up the same way as BookShelf's and Ledger's: Capacitor's
`BridgeActivity` hosts the web build in a `WebView`, and everything that has to
run with the app closed lives in one plugin,
[`WaymarkPlugin.kt`](app/src/main/java/com/waymark/WaymarkPlugin.kt), whose web
side is `src/platform/native.ts` and `src/state/shell.svelte.ts`.

It has Waymark's id (`com.waymark`), release key and version numbering, the
ones the Kotlin app had before it, so it installed over the Kotlin app as an
update. The Kotlin app itself was removed from the repository at the
switch-over; CI still builds its last commit (`KOTLIN_APP_COMMIT` in
`.github/workflows/device-checks.yml`, run by hand) to check that upgrade on an emulator.

## What the shell does

| | Where |
|---|---|
| Moves the Kotlin app's trips across on the first launch: hands the page the backup the Kotlin app kept (its `HandoverSnapshot.kt`), and removes it once the page has read every trip back | `Handover.kt` |
| Posts reminders on time and draws the journey under way (a Live Update on Android 16+). The page works both out and sends them whenever a trip or a reminder setting changes; the shell keeps one alarm for the next, with a 15-minute WorkManager check underneath | `alerts/` |
| The Next up widget, from the next dozen bookings the page sends | `widget/` |
| Reads a boarding pass or a trip code from a picture, with ZXing | `share/Barcodes.kt` |
| Shares files out through the share sheet, and prints the page's itinerary through Android's print dialog (which also saves a PDF) | `share/Exports.kt` |
| Brings in an email, a trip file, a backup, a calendar file, a wallet pass or a trip code's link shared from another app, and a tapped reminder or widget. A wallet pass is a zip, so it reaches the page as base64 | `WaymarkPlugin.kt` |
| Opens a place in the maps app, a number in the dialer and a site in the browser, saying when no app can | `WaymarkPlugin.kt` (`canOpenUrl`, `openUrl`) |

The receiver, worker, widget and notification channel names are the Kotlin
app's, so an alarm it set, the check it enqueued, a widget already on the home
screen and the traveler's notification settings all carry over the upgrade.

## Open & run

From the repository root, build the web app and copy it into this project:

```bash
npm ci
npm run sync            # vite build, then cap sync android
```

Then open this folder (`android/`) in Android Studio, or from the command line
(JDK 21):

```bash
./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:testDebugUnitTest # JVM unit tests
./gradlew :app:lintDebug         # Android Lint, of the app module
./gradlew assembleRelease        # R8-minified release APK
```

A release is signed with Waymark's release key, read from
`keystore.properties` at the repository root, or the `WAYMARK_KEYSTORE…`
environment variables (see `RELEASING.md`). Without them the release APK is
unsigned.

> **App crashes on launch with `ClassNotFoundException: …MainActivity`?** The
> APK was built without the app's Kotlin code, which happens when
> `gradle.properties` sets `android.builtInKotlin=false` (Android Studio's AGP
> Upgrade Assistant adds it). The build stops with an explanation instead;
> remove the line and don't run the Upgrade Assistant's "built-in Kotlin" step.
