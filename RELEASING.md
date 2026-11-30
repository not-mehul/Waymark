# Releasing Waymark

Waymark ships as an APK you sideload — there is no Play listing. Publishing is a tag push.

---

## The signing key

Waymark has been signed with one key since its first release, and version 2.0
(the Svelte app) is signed with the same one: that is what lets it install as
an update over the Kotlin versions, and keep a phone's trips. **Use the key you
already have; do not make a new one.** The four repository secrets below
already hold it if earlier releases came out of CI.

### Only for a brand-new install base: make a key

An Android APK must be signed to install, and every later version must be
signed by **the same key** or the phone will refuse the upgrade. Losing this
key means every install has to be uninstalled and reinstalled from scratch, so
put it somewhere you will still have it in five years.

This makes the key with OpenSSL, as a PKCS#12 file that Gradle and Android's
signing tools read directly (no Java needed). It works the same in Termux on
Android (`pkg install openssl`) as on a computer:

```bash
openssl req -x509 -newkey rsa:4096 -sha256 -days 10000 -noenc \
  -keyout waymark.key -out waymark.crt -subj "/CN=Waymark"
openssl pkcs12 -export -inkey waymark.key -in waymark.crt -name waymark -out waymark.p12
rm waymark.key waymark.crt
```

The second command asks for a password twice. Keep it: in a PKCS#12 file it is
both the keystore password and the key password. `-name waymark` is the key alias.
`*.p12`, `*.jks`, `*.keystore` and `keystore.properties` are in `.gitignore`; do
not take them out.

(`keytool -genkeypair -keystore waymark.jks -alias waymark -keyalg RSA -keysize 4096
-validity 10000` makes an equivalent key if you have a JDK.)

---

## Building on your own machine

Put a `keystore.properties` in the repository root, beside `package.json`,
never committed:

```properties
storeFile=waymark.jks
storePassword=…
keyAlias=waymark
keyPassword=…
```

`storeFile` is resolved relative to the repository root, so an absolute path
works too. Then:

```bash
npm ci
npm run check                                # the web app's checks and unit suite
npm run sync                                 # build the page into android/
cd android
./gradlew :app:testDebugUnitTest             # the plugin's unit tests
./gradlew -PwaymarkVersion=2.0.0 assembleRelease
# app/build/outputs/apk/release/app-release.apk
```

For the page to show the same version as the APK, set it before `npm run
sync` with `npm version --no-git-tag-version 2.0.0` (and leave that change
uncommitted); the release workflow does this from the tag.

Without a `keystore.properties` the release build still runs and prints a
warning, but produces an **unsigned** APK that no phone will install. That is
useful for looking at a build, and useless for shipping one.

### "keystore password was incorrect"

Nine times out of ten the keystore is fine and the properties file is not.
`Properties.load` is not a shell:

- **A trailing space survives.** `storePassword=hunter2·` is a different
  password from `hunter2`, and nothing on screen shows the difference. Values
  are trimmed for you now, but check the file if this recurs.
- **Quotes become part of the value.** `storePassword="hunter2"` used to mean a
  password with quotes in it. Also handled now — write it bare anyway.
- **A backslash is an escape.** `pa\ss` reads as `pass`. Double it (`pa\\ss`)
  or pass the password through the environment instead. This one cannot be
  fixed for you without breaking passwords that legitimately contain `\`.
- **`storePassword` and `keyPassword` are two different things.** `keytool`
  asks for both; they are often but not always the same.

To check the key itself, independent of Gradle:

```bash
keytool -list -v -keystore waymark.jks -alias waymark
```

If that prints the certificate, the keystore and the store password are right
and the problem is in `keystore.properties`. `./gradlew signingReport`, run in
`android/`, shows what the build actually resolved.

---

## Building in CI (the usual path)

Add four repository secrets under **Settings → Secrets and variables →
Actions**:

| Secret | What goes in it |
| --- | --- |
| `KEYSTORE_BASE64` | `base64 -w0 waymark.p12` — the whole keystore, one line |
| `KEYSTORE_PASSWORD` | the keystore password |
| `KEY_ALIAS` | `waymark`, the `-name` (or `-alias`) you used |
| `KEY_PASSWORD` | the key password (for a `.p12`, the same as the keystore's) |

Then tag and push:

```bash
git tag v2.0.0
git push origin v2.0.0
```

`.github/workflows/release.yml` runs the web app's checks and the plugin's
unit tests, builds the page and the release APK around it, signs it, uploads it as a build artifact, and opens a **draft** GitHub release
with the APK attached. Write the notes and press publish.

You can also start on GitHub instead: **Releases → Draft a new release**, type a
new `vX.Y.Z` tag under *Choose a tag*, write the notes, and press **Publish
release**. Publishing creates the tag and runs the same workflow, which adds the
APK to that release a few minutes later and leaves your notes alone. Saving it as
a draft starts nothing (GitHub runs no workflows for drafts), so publish it. If the
signing secrets are missing, the run fails rather than attach an unsigned APK to a
published release.

If any of the four secrets is missing, the workflow still finishes — it warns,
naming the ones that are missing, and names the file
`waymark-<version>-unsigned.apk` so an unsigned build cannot be mistaken for a
shippable one. A keystore without its passwords used to be reported as signed;
it no longer is.

---

## Version numbers

Both come from the tag; there is nothing in the source to bump.

- `versionName` is what a person reads — it appears in the About sheet and at
  the foot of the trip shelf, where the page reads it from `package.json`,
  which the workflow sets from the tag. A `v2.0.0` tag builds `2.0.0`.
- `versionCode` is what Android compares, and it must **increase** with every
  release or the upgrade is refused. It is worked out from the name —
  major × 10 000 + minor × 100 + patch, so `1.4.2` is `10402` — which keeps it
    increasing as long as minor and patch stay under 100. The Svelte app keeps
  the Kotlin app's formula, so its codes carry on from where the Kotlin
  versions stopped.

**The first release of the Svelte app is `v2.0.0`.** Its code, 20000, is above
any 1.x the Kotlin app had, so it installs as an update over whichever one a
phone has. The Kotlin app's last versions keep the backup the new app moves
the trips from; a phone with an older Kotlin version than that should take the
last Kotlin release first, or restore a backup after updating.

Tags must be `vMAJOR.MINOR.PATCH`. Anything else builds as `0.0.0` with a
warning, and so does a build with no tag at all — a local build, or CI on a
branch. To build a numbered release by hand:

```bash
cd android && ./gradlew -PwaymarkVersion=2.0.0 assembleRelease
```

---

## What to check before tagging

The unit suite covers the parts of the app that can be tested without a device
— all the date arithmetic, the timeline builder, the country table, the label
placer, the exports and parsers, the airport and coastline assets, the
repository over IndexedDB, and what the page sends the Android shell. The
Device checks workflow (run by hand) covers the upgrade from the Kotlin app and a cold start. Nothing
automated covers layout, notifications firing or the widget drawing. Before a release, on a
real phone:

- **A first launch is empty.** The shelf offers "New itinerary" and, quieter,
  "Load the worked example". Nothing is written until you choose.
- **The worked example loads** and its timeline, map and numbers all have
  something in them.
- **Adding a flight** resolves both airport codes, computes block time, and
  asks for notification permission once when you save. Then open the booking
  and check its record locator and ticket numbers read back.
- **Reminders** — the trip menu shows the lead times, each category can be
  changed or switched off, and the sheet says so when Android is blocking them.
  Set a booking a few minutes ahead with a short lead and check the
  notification arrives on time with the screen off, and that tapping it opens
  the booking.
- **The widget** shows the next booking and opens it; resized small and tall
  it changes shape, and the widget picker shows it drawn.
- **The journey under way** — make a flight that left an hour ago and lands in
  two: an ongoing notification shows the bar part-filled and the time to
  landing. On Android 16 and later it is a Live Update, with a status-bar chip.
- **Predictive back** — start a back swipe on a sheet and on a screen and let
  go: both follow the finger and come back.

- **Sharing** — share a confirmation email to Waymark and check the flights,
  stays and trains it offers; open a calendar file and a wallet pass from
  another app; share a trip file to another phone and open it, once fresh and
  once over the copy already there (it should merge); show a trip's code and
  scan it with the other phone's camera.
- **A boarding pass** — pick a screenshot of one in Add flight.
- **Hand-offs** — a booking's directions, phone number and website open the
  maps app, the dialer and the browser, and a flight's status opens
  FlightAware.
- **Back up and restore** — back up every trip, delete one, open the backup.
- **Editing a booking** reaches every field — for a flight, the number, the
  airports, gates, aircraft, cabin, seats and ticket numbers — and keeps them
  after Save.
- **Destination notes** name the place the trip actually spends its days, not
  the last airport it touched.
- **Both themes**, checked on one screen with a chart on it.
- **Delete a trip**, and confirm nothing of it is left on the shelf.
- **An upgrade over an older install** still opens and keeps the itinerary.
  For 2.0, install it over the Kotlin version on the phone and check every trip
  is on the shelf, with its bookings, people, ideas and costs, and that a
  reminder set before the update still arrives after the app has been opened
  once. Device checks run the same move with the worked example; a real phone is the
  check with real trips.
