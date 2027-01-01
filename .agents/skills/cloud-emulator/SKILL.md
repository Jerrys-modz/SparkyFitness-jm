---
name: cloud-emulator
description: Use when a cloud session or other Linux container without KVM needs the mobile app running - Android screenshots for a PR, checking a mobile change on a real screen, "run the app", "use the emulator", "get me a mobile screenshot" - and no phone, simulator or developer computer is attached. One script installs the Android SDK, builds the app, starts a throwaway server with demo data, boots a software-only emulator, signs in, taps, types and takes screenshots. On a developer's own computer use simulator-testing instead.
---

# Android Emulator in a Cloud Session

Canonical copy. `.claude/skills/cloud-emulator/SKILL.md` is a stub pointing here.

Everything goes through `scripts/cloud-emulator.sh` in this folder. It works around problems that each cost a failed attempt when this was first done, so use it rather than running the steps by hand.

## 1. Before you start

- **It is slow.** Plan for about 40 minutes the first time on 4 cores and 16 GB: build 15 to 20, boot about 7, install about 7, sign-in about 5. For web screenshots use `playwright-testing`, which takes a minute or two.
- **Ask first** unless the user has already asked for the emulator: it downloads several GB into the container (SDK, NDK, system image), and `sdk` installs Java 17 with `apt-get` if it is missing.
- **Containers only.** It runs as root, creates a Postgres cluster and uses fixed ports (3010, 5455, 8443). Never run it on a developer's computer.
- **Demo data only.** The account is `demo@example.com` in a throwaway database. Never sign in to a real server.
- **Not a real device.** It shows what a screen looks like and that a flow works. It says nothing about speed, Health Connect, sensors, notifications or iOS.

## 2. Build and boot

```bash
E=.agents/skills/cloud-emulator/scripts/cloud-emulator.sh
export SPARKY_EMU_DIR=<your scratch folder>/emulator   # default /tmp/sparky-emulator
pnpm install --frozen-lockfile

$E sdk        # under a minute
$E build      # 15 to 20 minutes: run in the background
$E server     # can run while the build does
$E seed       # demo account with six weekly check-ins
$E boot       # about 7 minutes: run in the background, only after the build ends
$E install    # about 7 minutes: run in the background
$E launch
$E signin     # about 5 minutes: run in the background
```

- It builds the checkout it is run from. To build another branch, add a `git worktree` for it, run `pnpm install` there, and set `SPARKY_REPO=<that path>`. Exported variables may not carry over between commands, so set both each time.
- Run `build`, `boot` and `install` in the background, and check on them with `$E status` (what is running, last build line, free memory, processes killed for memory).
- **Changed only TypeScript?** Run `stop-emulator`, `build`, `boot`, `install` again. Expect little saving: a rebuild after a one-line change took 12 minutes against 15. Batch your changes. There is no Metro and no hot reload: this is a release build.
- Shells may not keep a variable like `E` between commands. Set it again, or write the path out.

## 3. Drive the app

```bash
$E dump                      # x y | text | description | id, one line per element
$E tap "Add"                 # exact text, description or testID
$E tap 910 710               # or coordinates
$E wait "Measurements" 60    # until it is on the screen
$E type "84"                 # into the focused field
$E back
$E shot /path/shot.png       # 1080 x 2340
$E api GET /measurements/check-in/2026-01-31    # check what was saved, as the demo account
```

- For about five minutes after a boot everything is much slower, and the dashboard can sit on "Loading summary...". Use long waits then, such as `wait "Add" 400`.
- Give the app 5 to 15 seconds after each tap, or use `wait`. A tap sent while the screen is still changing is lost: look, then tap again.
- `dump` also lists the screen **behind** a sheet or dialog. `tap` takes the last exact match, which is normally the one in front. Do not search the dump loosely: "measure" also matched "Each score is measured against…" behind the menu.
- Look at a screenshot before trusting a step, and look at every picture you hand over.
- For more demo data, use `api POST` with the same body the app sends.

**Example: Calculate on the measurements screen.** `tap "Add"`, `wait "Measure"`, `tap "Measure"`, `wait "field-waist"`, `tap "field-waist"`, `type 84`, `tap "Calculate"`, `shot …`.

## 4. When something fails

| What you see                                                       | Cause and fix                                                                                                                                                                                                     |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status` shows a killed process, or the build or emulator vanished | Out of memory. The build and the emulator must not run together; stop web dev servers too. Then run the step again.                                                                                               |
| Build stops with `429` or `Could not get resource`                 | Maven Central limits shared cloud addresses. The script uses Google's mirror and retries; if it still fails, wait and run `build` again.                                                                          |
| Build stops with `Cannot find a Java installation`                 | Java 17 is missing. Run `sdk` again: it installs it.                                                                                                                                                              |
| `Software CPU emulation is not supported`                          | The emulator was started by hand without `ANDROID_I_WANT_MY_TCG=yes`. Use `boot`.                                                                                                                                 |
| "System UI isn't responding"                                       | Normal at this speed. `wait` and `tap` dismiss it for you; with coordinates, `tap "Wait"` first.                                                                                                                  |
| "Could not reach server" at sign-in                                | The app allows 10 seconds and the first connection can take longer. `tap "Next"` again. If `$SPARKY_EMU_DIR/proxy.log` shows no request, run `server` again.                                                      |
| Sign-in answers 503                                                | The database is down. Run `server` again.                                                                                                                                                                         |
| Sign-in answers 403 `Invalid origin`                               | The server's `SPARKY_FITNESS_FRONTEND_URL` must be the address the app uses, `https://localhost:8443`.                                                                                                            |
| Sign-in answers 429                                                | Four sign-ins a minute are allowed. Wait a minute.                                                                                                                                                                |
| A download is refused                                              | The network policy must allow `dl.google.com`, `maven.google.com`, `services.gradle.org`, `plugins.gradle.org`, `maven-central.storage-download.googleapis.com` and `www.jitpack.io`. Ask the user to allow them. |

Logs are in `$SPARKY_EMU_DIR`: `build.log`, `emulator.log`, `server.log`, `proxy.log`.

**Why the certificate:** release builds only sign in over HTTPS. The script makes a private test CA, puts a TLS proxy in front of the server, and trusts that CA in the generated `android/` project, which git ignores. The app's own code is not changed. An APK built this way is for this emulator only: never share or publish it.

## 5. Finish

```bash
$E stop       # emulator, server, proxy and database
```

- `git status` must show nothing from the build. `SparkyFitnessMobile/android/` is ignored; do not commit it.
- Tell the user what was shown and what was not tested (iOS, real hardware, other flows).
