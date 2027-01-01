#!/usr/bin/env bash
# Runs the SparkyFitness Android app on an emulator in a Linux container with
# no KVM (a cloud session). See ../SKILL.md. Never run it on a developer's own
# computer: there, use the simulator-testing skill.
# This script deletes nothing.
set -euo pipefail

ROOT=${SPARKY_REPO:-$(git rev-parse --show-toplevel)}
WORK=${SPARKY_EMU_DIR:-/tmp/sparky-emulator}
# Outside WORK: Postgres runs as its own user, and session temp folders are
# private to root (losing access to its data stops the database mid-session).
PGDATA_DIR=/var/lib/postgresql/sparky-emulator
PG_PORT=5455
TLS_PORT=8443
APP=org.SparkyApps.SparkyFitnessMobile1.dev
EMAIL=demo@example.com
PASSWORD=Demo-Pass-12345 # throwaway account in a throwaway database
IMAGE='system-images;android-30;default;x86_64'

export ANDROID_HOME=$WORK/sdk ANDROID_AVD_HOME=$WORK/avd
ADB=$ANDROID_HOME/platform-tools/adb
APK=$ROOT/SparkyFitnessMobile/android/app/build/outputs/apk/release/app-release.apk
mkdir -p "$WORK"

die() {
  echo "error: $*" >&2
  exit 1
}
adb_() { timeout "${T:-20}" "$ADB" -s emulator-5554 "$@"; }

running() { [ -s "$WORK/$1.pid" ] && kill -0 "$(cat "$WORK/$1.pid")" 2>/dev/null; }

# Starts a command in its own process group, so stop_bg ends all of it.
start_bg() {
  local name=$1
  shift
  running "$name" && return 0
  setsid nohup "$@" >"$WORK/$name.log" 2>&1 </dev/null &
  echo $! >"$WORK/$name.pid"
}
stop_bg() {
  if running "$1"; then kill -- "-$(cat "$WORK/$1.pid")" 2>/dev/null || true; fi
  : >"$WORK/$1.pid"
}

# The React Native Gradle plugin asks for Java 17. Gradle cannot download it
# here (its toolchain service is refused), so it has to be installed.
ensure_jdk17() {
  compgen -G '/usr/lib/jvm/*17*/bin/javac' >/dev/null && return 0
  local pkg=openjdk-17-jdk-headless
  { apt-get install -y $pkg || { apt-get update && apt-get install -y $pkg; }; } >"$WORK/jdk.log" 2>&1 ||
    die "could not install $pkg, see $WORK/jdk.log"
}

cmd_sdk() {
  ensure_jdk17
  if [ ! -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ]; then
    local zip tmp
    zip=$(curl -fsS https://dl.google.com/android/repository/repository2-3.xml |
      grep -o 'commandlinetools-linux-[0-9]*_latest.zip' | sort -t- -k3 -V | tail -1)
    tmp=$(mktemp -d "$WORK/clt.XXXXXX")
    curl -fsS -o "$tmp/clt.zip" "https://dl.google.com/android/repository/$zip"
    unzip -q "$tmp/clt.zip" -d "$tmp"
    mkdir -p "$ANDROID_HOME/cmdline-tools"
    mv "$tmp/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  fi
  local bin=$ANDROID_HOME/cmdline-tools/latest/bin
  (yes 2>/dev/null || true) | "$bin/sdkmanager" --licenses >/dev/null 2>&1 || true
  "$bin/sdkmanager" platform-tools emulator "$IMAGE" >"$WORK/sdk.log" 2>&1 ||
    die "SDK download failed, see $WORK/sdk.log"
  if [ ! -d "$ANDROID_AVD_HOME/sparky.avd" ]; then
    mkdir -p "$ANDROID_AVD_HOME"
    echo no | "$bin/avdmanager" create avd -n sparky -k "$IMAGE" -d pixel_5 >/dev/null 2>&1
    printf 'disk.dataPartition.size=4G\nhw.gpu.enabled=yes\nhw.gpu.mode=swiftshader_indirect\n' \
      >>"$ANDROID_AVD_HOME/sparky.avd/config.ini"
  fi
  echo "sdk ready"
}

# A private CA and a server certificate: release builds only sign in over HTTPS.
make_tls() {
  local t=$WORK/tls
  [ -f "$t/s.pem" ] && return 0
  mkdir -p "$t"
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=Sparky emulator test CA' \
    -addext 'basicConstraints=critical,CA:TRUE' -keyout "$t/ca.key" -out "$t/ca.pem" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -subj '/CN=localhost' -keyout "$t/s.key" -out "$t/s.csr" 2>/dev/null
  printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' >"$t/ext"
  openssl x509 -req -in "$t/s.csr" -CA "$t/ca.pem" -CAkey "$t/ca.key" -CAcreateserial \
    -days 30 -extfile "$t/ext" -out "$t/s.pem" 2>/dev/null
}

cmd_build() {
  [ -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ] || die "run 'sdk' first"
  running emulator && die "stop the emulator first ('stop-emulator'): both together run out of memory"
  [ -d "$ROOT/SparkyFitnessMobile/node_modules" ] || die "run 'pnpm install --frozen-lockfile' in $ROOT first"
  make_tls
  cd "$ROOT/SparkyFitnessMobile"
  export APP_VARIANT=development CI=1
  npx expo prebuild --platform android --no-install
  cd android
  echo "sdk.dir=$ANDROID_HOME" >local.properties
  sed -i 's/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1024m/' gradle.properties
  # Generated project only (git-ignored): trust the test CA.
  mkdir -p app/src/main/res/raw
  cp "$WORK/tls/ca.pem" app/src/main/res/raw/testca.pem
  cat >app/src/main/res/xml/network_security_config.xml <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system"/><certificates src="@raw/testca"/></trust-anchors>
  </base-config>
</network-security-config>
XML
  # Maven Central answers 429 to shared cloud addresses, and the Gradle plugin
  # portal redirects to it, so Google's public mirror is asked first.
  cat >"$WORK/mirror.init.gradle" <<'GRADLE'
def M = 'https://maven-central.storage-download.googleapis.com/maven2/'
def fix = { repos -> repos.withType(org.gradle.api.artifacts.repositories.MavenArtifactRepository).configureEach { r ->
  if (r.url.toString().contains('repo.maven.apache.org') || r.url.toString().contains('repo1.maven.org')) r.url = uri(M) } }
def first = { repos -> repos.maven { name = 'centralMirror'; url = uri(M) } }
beforeSettings { s ->
  [s.pluginManagement.repositories, s.buildscript.repositories].each { first(it); fix(it) }
  s.pluginManagement.repositories.google(); s.pluginManagement.repositories.gradlePluginPortal()
  s.buildscript.repositories.gradlePluginPortal()
  fix(s.dependencyResolutionManagement.repositories) }
beforeProject { p -> first(p.buildscript.repositories); fix(p.buildscript.repositories); fix(p.repositories) }
GRADLE
  local n
  for n in 1 2 3 4 5; do
    # One task on three cores: the C++ compilers take over 2 GB each.
    if taskset -c 0-2 ./gradlew :app:assembleRelease -I "$WORK/mirror.init.gradle" \
      -PreactNativeArchitectures=x86_64 --max-workers=1 --no-parallel \
      -x lintVitalRelease --console=plain >"$WORK/build.log" 2>&1; then
      ./gradlew --stop >/dev/null 2>&1 || true
      ls -la "$APK"
      return 0
    fi
    grep -qE '429|Too Many Requests|Could not (GET|HEAD|get resource)' "$WORK/build.log" || break
    echo "download refused, attempt $n; retrying in 45 s"
    sleep 45
  done
  ./gradlew --stop >/dev/null 2>&1 || true
  grep -A12 'went wrong' "$WORK/build.log" | cut -c1-250 || true
  die "build failed, see $WORK/build.log"
}

pg() { (cd / && su postgres -c "$(ls -d /usr/lib/postgresql/*/bin | tail -1)/$1"); }

cmd_server() {
  [ -d "$ROOT/SparkyFitnessServer/node_modules" ] || die "run 'pnpm install --frozen-lockfile' in $ROOT first"
  make_tls
  if [ ! -d "$PGDATA_DIR" ]; then
    pg "initdb -D $PGDATA_DIR -A trust" >/dev/null
  fi
  pg "pg_ctl -D $PGDATA_DIR status" >/dev/null 2>&1 ||
    pg "pg_ctl -D $PGDATA_DIR -o '-p $PG_PORT -k /tmp' -l $PGDATA_DIR/log.txt -w start" >/dev/null
  if ! psql -h 127.0.0.1 -p $PG_PORT -U postgres -tAc "select 1 from pg_database where datname='sparky'" | grep -q 1; then
    psql -q -h 127.0.0.1 -p $PG_PORT -U postgres \
      -c "create role sparky superuser login password 'sparky'" -c 'create database sparky owner sparky'
  fi
  [ -f "$WORK/env.sh" ] || cat >"$WORK/env.sh" <<ENV
export SPARKY_FITNESS_DB_HOST=127.0.0.1 SPARKY_FITNESS_DB_PORT=$PG_PORT SPARKY_FITNESS_DB_NAME=sparky
export SPARKY_FITNESS_DB_USER=sparky SPARKY_FITNESS_DB_PASSWORD=sparky
export SPARKY_FITNESS_APP_DB_USER=sparkyapp SPARKY_FITNESS_APP_DB_PASSWORD=sparkyapp
export SPARKY_FITNESS_API_ENCRYPTION_KEY=$(openssl rand -hex 32) BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export SPARKY_FITNESS_FRONTEND_URL=https://localhost:$TLS_PORT
export NODE_ENV=development SPARKY_FITNESS_LOG_LEVEL=INFO TZ=Etc/UTC SPARKY_FITNESS_DISABLE_SIGNUP=false
ENV
  running server || ! curl -sf localhost:3010/api/health >/dev/null || die "something else already uses port 3010"
  # index.ts, not SparkyFitnessServer.ts: index.ts is what pnpm start runs.
  (. "$WORK/env.sh" && cd "$ROOT/SparkyFitnessServer" && start_bg server node_modules/.bin/tsx index.ts)
  cat >"$WORK/proxy.mjs" <<'JS'
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
const [dir, port] = process.argv.slice(2);
const tls = { key: fs.readFileSync(`${dir}/s.key`), cert: fs.readFileSync(`${dir}/s.pem`) };
https.createServer(tls, (req, res) => {
  const up = http.request(
    { host: '127.0.0.1', port: 3010, path: req.url, method: req.method, headers: req.headers },
    (r) => { console.log(req.method, req.url, r.statusCode); res.writeHead(r.statusCode, r.headers); r.pipe(res); }
  );
  up.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(Number(port), '127.0.0.1');
JS
  start_bg proxy node "$WORK/proxy.mjs" "$WORK/tls" $TLS_PORT
  local i
  for i in $(seq 90); do
    curl -sf --cacert "$WORK/tls/ca.pem" "https://localhost:$TLS_PORT/api/health" >/dev/null && break
    sleep 1
  done
  curl -sf --cacert "$WORK/tls/ca.pem" "https://localhost:$TLS_PORT/api/health" ||
    die "server not up, see $WORK/server.log"
  echo
}

# Calls the API as the demo account: api GET /measurements/check-in/2026-01-31
cmd_api() {
  local method=$1 path=$2 body=${3:-}
  curl -sS --cacert "$WORK/tls/ca.pem" -b "$WORK/cookies" -c "$WORK/cookies" -X "$method" \
    -H "origin: https://localhost:$TLS_PORT" -H 'content-type: application/json' \
    ${body:+-d "$body"} -w '\n[%{http_code}]\n' "https://localhost:$TLS_PORT/api$path"
}

# Like cmd_api, but quiet, and stops on anything other than a 2xx answer.
api_ok() {
  local out
  out=$(cmd_api "$@")
  [[ $out =~ \[2[0-9][0-9]\]$ ]] || die "$1 $2: $(printf %s "$out" | tail -c 300)"
}

cmd_seed() {
  local login="{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"name\":\"Demo User\"}"
  (api_ok POST /auth/sign-up/email "$login") 2>/dev/null || api_ok POST /auth/sign-in/email "$login"
  api_ok POST /onboarding/skip '{}'
  api_ok PUT /identity/profiles '{"full_name":"Demo User","gender":"male","date_of_birth":"1990-05-15"}'
  api_ok PUT /user-preferences '{"default_weight_unit":"kg","default_measurement_unit":"cm","timezone":"UTC"}'
  local w day
  for w in 6 5 4 3 2 1; do
    day=$(date -u -d "-$((w * 7)) days" +%F)
    api_ok POST /measurements/check-in \
      "{\"entry_date\":\"$day\",\"weight\":$((82 + w)),\"height\":180,\"waist\":$((88 + w)),\"neck\":39,\"hips\":$((100 + w))}"
  done
  echo "demo account ready: $EMAIL, six weekly check-ins"
}

cmd_boot() {
  [ -d "$ANDROID_AVD_HOME/sparky.avd" ] || die "run 'sdk' first"
  if ! running emulator; then
    # The emulator refuses to run without KVM unless this is set.
    export ANDROID_I_WANT_MY_TCG=yes
    start_bg emulator "$ANDROID_HOME/emulator/emulator" -avd sparky -port 5554 -accel off -no-window \
      -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swiftshader_indirect -memory 3072 -cores 4
  fi
  local i
  for i in $(seq 240); do
    running emulator || die "emulator stopped, see $WORK/emulator.log"
    [ "$(T=8 adb_ shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
    sleep 5
  done
  [ "$(adb_ shell getprop sys.boot_completed | tr -d '\r')" = 1 ] || die "not booted after 20 minutes"
  local s
  for s in window_animation_scale transition_animation_scale animator_duration_scale; do
    T=60 adb_ shell settings put global $s 0
  done
  T=60 adb_ shell settings put global hide_error_dialogs 1
  T=60 adb_ shell settings put secure show_ime_with_hard_keyboard 0
  adb_ reverse tcp:$TLS_PORT tcp:$TLS_PORT
  echo "emulator booted"
}

cmd_install() {
  [ -f "$APK" ] || die "no APK, run 'build' first"
  T=1500 adb_ install -r -g "$APK"
}

cmd_launch() {
  adb_ shell am force-stop $APP
  T=60 adb_ shell monkey -p $APP -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
}

# One line per element: x y | text | description | id
cmd_dump() {
  T=45 adb_ shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1 || return 1
  adb_ exec-out cat /sdcard/u.xml | python3 -c '
import re, sys
from html import unescape
for node in re.findall(r"<node [^>]*>", sys.stdin.read()):
    def get(key):
        m = re.search(" " + key + "=\"([^\"]*)\"", node)
        return unescape(m.group(1)).replace("\n", " ") if m else ""
    row = [get("text"), get("content-desc"), get("resource-id")]
    if not any(row):
        continue
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", get("bounds")))
    print((x1 + x2) // 2, (y1 + y2) // 2, "|", " | ".join(row))'
}

# Prints "x y" of an exact text, description or id. The last match wins: a sheet
# or dialog is listed after the screen behind it. Android's "isn't responding"
# dialog is common at this speed and hides everything else, so it is dismissed.
find_xy() {
  local screen xy
  screen=$(cmd_dump) || return 1
  xy=$(awk '/android:id\/aerr_wait/ {print $1, $2}' <<<"$screen")
  if [ -n "$xy" ]; then
    # shellcheck disable=SC2086
    press $xy
    sleep 3
    screen=$(cmd_dump) || return 1
  fi
  awk -F ' [|] ' -v want="$1" \
    '$2==want || $3==want || $4==want {xy=$1} END {if (xy) print xy; else exit 1}' <<<"$screen"
}

press() { adb_ shell input swipe "$1" "$2" "$1" "$2" 100; } # a plain tap is often dropped

cmd_wait() {
  local end=$((SECONDS + ${2:-60}))
  while [ $SECONDS -lt $end ]; do
    find_xy "$1" && return 0
    sleep 2
  done
  die "'$1' did not appear"
}

cmd_tap() {
  if [ $# -eq 2 ]; then
    press "$1" "$2"
    return
  fi
  local xy
  xy=$(find_xy "$1") || die "'$1' is not on the screen (try 'dump')"
  # shellcheck disable=SC2086
  press $xy
}

cmd_type() { T=60 adb_ shell input text "$(printf %s "$1" | sed 's/ /%s/g')"; }
cmd_back() { adb_ shell input keyevent 4; }
cmd_shot() {
  local i
  for i in 1 2 3; do
    # A busy emulator can send only part of the picture before the time limit.
    T=60 adb_ exec-out screencap -p >"$1" || true
    if file -b "$1" | grep -q '^PNG image' && [ "$(tail -c 8 "$1" | head -c 4)" = IEND ]; then
      ls -la "$1"
      return 0
    fi
    sleep 5
  done
  die "no complete screenshot after 3 tries"
}

cmd_signin() {
  local i
  cmd_wait 'Frontend URL' 180 >/dev/null
  cmd_tap 'https://your-sparky-app.com'
  sleep 2
  cmd_type "https://localhost:$TLS_PORT"
  sleep 2
  # The app gives up after 10 seconds and the first TLS connection can take longer.
  for i in 1 2 3 4; do
    (cmd_tap Next) || true
    (cmd_wait 'Connect to SparkyFitness' 25) >/dev/null 2>&1 && break
  done
  cmd_tap 'email@example.com'
  sleep 2
  cmd_type "$EMAIL"
  # The label and the empty field both read "Password"; the last match is the field.
  cmd_tap Password
  sleep 2
  cmd_type "$PASSWORD"
  sleep 1
  cmd_tap Connect
  # The first screen is the dashboard, sometimes under an announcement.
  for i in 1 2 3 4 5 6; do
    if (cmd_wait "Got it, don't show again" 12) >/dev/null 2>&1; then
      cmd_tap "Got it, don't show again"
      break
    fi
  done
  cmd_wait Dashboard 60 >/dev/null
  echo "signed in"
}

cmd_status() {
  local n
  for n in server proxy emulator; do
    if running $n; then echo "$n: running"; else echo "$n: stopped"; fi
  done
  if running emulator; then echo "booted: $(T=8 adb_ shell getprop sys.boot_completed 2>/dev/null || true)"; fi
  if [ -f "$APK" ]; then ls -la "$APK"; else echo 'apk: not built'; fi
  if [ -f "$WORK/build.log" ]; then echo "build log: $(tail -1 "$WORK/build.log")"; fi
  free -m | sed -n 2p
  dmesg 2>/dev/null | grep -i 'killed process' | tail -2 | cut -c1-120 || true
}

cmd_stop-emulator() { stop_bg emulator; }

cmd_stop() {
  stop_bg emulator
  stop_bg proxy
  stop_bg server
  if [ -x "$ADB" ]; then "$ADB" kill-server 2>/dev/null || true; fi
  if [ -d "$PGDATA_DIR" ]; then pg "pg_ctl -D $PGDATA_DIR -m fast stop" >/dev/null 2>&1 || true; fi
  echo "stopped (files kept in $WORK and $PGDATA_DIR)"
}

c=${1:-}
shift || true
case $c in
  sdk | build | server | api | seed | boot | install | launch | signin | dump | wait | tap | type | back | shot | status | stop-emulator | stop)
    "cmd_$c" "$@"
    ;;
  *) die "usage: $0 sdk|build|server|seed|boot|install|launch|signin|dump|wait|tap|type|back|shot|api|status|stop-emulator|stop" ;;
esac
