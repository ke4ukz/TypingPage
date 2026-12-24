# Typing Page

A looping typewriter/terminal animation for digital signage. Text appears one
character at a time at a human-feeling pace, then the page is transported out
and the next one begins.

## Entry points

| File | Purpose | Loads |
| --- | --- | --- |
| `index.html` | **What ships to the sign.** No UI, no controls, no presets. | `typing-page.css`, `typing-page.js`, `config.js`, and the player modules (`app.js`, `usb.js`, `log.js`, `notice.js`, `network-info.js`), which do nothing in a browser |
| `demo.html` | Exploration: preset picker, speed toggle, live config viewer. | the above, plus `presets.js` and its own inline chrome |
| `tune.html` | A tuner for the typing feel: live controls for cadence, bursts, pauses, the speed curve and page timing, and your own text. | the above, plus `usb.js` (for its text parser) |

All of them drive the same engine, so what you see in the demo or the tuner
is exactly what the sign plays.

### Tuning for a customer

Open `tune.html`, paste the customer's text under **Your text**, and adjust.
Typing, pacing, timing and color controls change the running page straight
away. The colors are the background's centre and edge, the page's top and
bottom, and the text. Text-size and cursor controls restart the page. The panel shows the
measured characters and words per minute and how long the last page took.

**Settings: typingpage-config.js** saves only the settings that differ from
`config.js`. **Text: typingpage.txt** saves the text under **Your text**.
They're separate files, so put both in the top folder of a USB drive and plug
it into the player. Your settings are
kept in the browser between visits, and **Reset all** goes back to
`config.js`. `H` hides the panel and `R` restarts the page.

### Workflow

1. Open `demo.html`, pick a look, tune the pacing.
2. Press **Config** → **Copy**.
3. Paste over the contents of `config.js`.
4. Point the sign at `index.html`.

Everything is plain CSS and JavaScript with no build step, no modules and no
network requests, so `file://` works and a kiosk browser needs nothing special.

## Demo controls

The toolbar fades out after ~2.6s of no input and returns on any mouse move.

- `1`–`7` — presets (`1` and `2` are the same paper look, ejecting and fading,
  so the two transitions can be compared with one keypress; `7` fills the
  display instead of holding a page shape)
- `S` — demo speed vs. real speed
- `R` — restart the current page
- `C` — show/hide the config panel (`Esc` closes)

## How the typing works

The whole document is built up front: one `<span>` per character, all
`visibility: hidden`. Typing only adds a class to reveal each one. Because
`visibility` preserves layout, line breaks and glyph positions are computed once
for the complete text — nothing already typed ever shifts to make room, the way
a real typewriter behaves.

Per-keystroke delay is `typing.baseDelay` ± `jitter`, modified by random fast
bursts, occasional small hesitations, and extra pauses after punctuation and at
paragraph ends.

`speedCurve` maps progress through a page (0 → 1) onto a multiplier over all of
that, smoothstep-interpolated. It is **off** in the shipped `config.js`, so the
sign types at a uniform, lifelike pace. Switched on, its profile types the
opening lines at normal speed, accelerates hard through the middle of the page,
and eases back to normal for the last lines: about 20s per page instead of 68s.
That exists for demos, so you reach the page transition quickly, and the
demo's **Demo speed** button turns it on there.

## Parameters

`config.js` is commented in full and is the reference. In brief:

- `transition` — how a finished page hands over to the next: `"eject"` (rolls
  up and out as though pulled from the platen, a fresh one feeds in from
  below), `"fade"` (page and text fade away together, the next fades up),
  `"clear"` (text disappears in place, the page never moves), or the
  experimental `"tear"` (torn in two along a jagged line, one half curling
  away and the other towards you as they fall; a fresh page feeds in).
  **Tear is too heavy for the BrightSign XT1144**: there it stalls and barely
  shows. So the tuner doesn't offer it. Set it by hand in a config file to try
  it on a newer player. The tear is CSS 3D
  transforms only: each half is a chain of hinged strips, which is what lets
  it curl rather than tilt flat. Every strip is a full copy of the page, so
  `tear.strips` (default 5, down to 1 for flat halves) trades the curl for
  less work on a modest player. Each tear writes its frame rate to the
  player's log. The paper look
  can use either `eject` or `fade`; screen looks generally want `clear`.
  Durations for all three live in `timing`.
- `reload` — how (and whether) an unattended display refreshes itself to pick
  up published changes. Inert on `file://`. See "Keeping a sign up to date".
- `scene.background` — anything behind the page; any CSS `background`.
- `page` — `fit`, `aspect`, `maxHeight`, `maxWidth`, `scaleFrom`, `padding`,
  `background`, `radius`, `shadow`, and an optional `frame`. See "Displays no
  page shape suits".
- `page.frame` — `{ html, css }` injected behind the text, for window chrome,
  status lines, letterheads or CRT vignettes. CSS may target `.tp-sheet`,
  `.tp-doc` and `.tp-frame`. See the Windows 3.1 and DOS presets.
- `text` — colour, font, size, line height, paragraph spacing/indent, plus
  `inkJitter` for per-glyph typewriter strike imperfection.
- `effects` — scanlines and their opacity/pitch.
- `cursor` — `show`, `style` (`block` / `bar` / `underline`), colour, size,
  blink period, and how long a pause must be before it starts blinking.
- `typing`, `speedCurve`, `timing` — pacing and transport, described above.
- `documents` — an array of documents typed in sequence and looped; each is an
  array of paragraph strings, or one string with blank lines between paragraphs.
- `paginate` — continue an over-long document onto further pages rather than
  clipping it.
- `usb` — where a BrightSign player looks for text and settings on a USB
  drive. See "BrightSign players".
- `log` — the player's log file on the SD card.
- `network` — the on-screen network address on a BrightSign player.

Anything omitted from `config.js` falls back to `TypingPage.DEFAULTS` in
`typing-page.js`.

## Units, and why the layout survives any screen

A plain number in the config is a **proportion**, not pixels:

| Where | Means |
| --- | --- |
| `page.maxHeight`, `page.maxWidth` | percent of the viewport |
| every other number | percent of the **page's own height** |

The page is drawn as the largest box of `page.aspect` that fits inside *both*
`maxHeight` and `maxWidth`. That is what stops it being cut off — in landscape,
in portrait, or on a phone.

The second row is the part that matters. Because type size, padding and
paragraph spacing are fractions of the page rather than of the screen, a page
rendered small is a faithful scale model of the same page rendered large. The
line breaks fall in the same places and the copy fills the page the same way at
every size, so text tuned once is tuned everywhere:

```
                       page size    type     layout
16:9  1920x1080        768 x 994    18.4px   57 col x 26 row
9:16  1080x1920       1015 x 1314   24.3px   57 col x 26 row
4:3   1024x768         546 x 707    13.1px   57 col x 26 row
phone  390x844         367 x 474     8.8px   57 col x 26 row
```

Strings are passed through untouched, so `"2px"`, `"3ch"` and `"1.15em"` still
work where they read better. Any CSS — including `page.frame.css` — can use
`calc()` against `var(--tp-u)`, which is 1% of the page's height.

## Displays no page shape suits

`page.fit` decides whether the display is fitted to the page or the page to the
display:

- **`"aspect"`** (default) — the page keeps `page.aspect`, drawn as large as
  fits inside both maxima. A sheet of paper stays a sheet of paper and the
  display letterboxes around it. Right for anything near a page's proportions.
- **`"fill"`** — `aspect` is ignored and the page takes the whole display, less
  the margins `maxHeight`/`maxWidth` describe. Right for video walls, door
  cards and tall thin columns, where no page shape is flattering.

The example that forced this: a 9:48 column, three 16:9 panels stacked in
portrait. Under `"aspect"` a letter sheet uses 94% of the width but **23% of
the height** — marooned in 4446px of empty column.

`page.scaleFrom` is the companion knob, and skipping it is the trap. It sets
what the proportional numbers are a percentage *of* — `"height"`, `"width"`,
`"min"` (the shorter side), or `"auto"`. Filling the column is only half the
job; sizing its type off the page **height** gives 173px type four characters
wide. Off the short side it gives a readable measure:

```
                        page          fills      type    layout
fit:"aspect"          1015 x 1314    94% x 23%    24px   57 col x  26 row
fit:"fill", auto       972 x 5414    90% x 94%    31px   46 col x 107 row
fit:"fill", height     972 x 5414    90% x 94%   173px    4 col x  17 row
```

`"auto"` picks `"height"` for `fit: "aspect"` — that is how you would describe
a page — and `"min"` for `fit: "fill"`, because the short side is what limits
legibility on a lopsided display.

**Budget the copy for the shape.** That 46 x 107 column holds roughly four
times what a letter sheet does, so text tuned for paper fills about a quarter
of it and then sits waiting. Either lengthen the documents or raise
`text.fontSize` — and remember a fuller page is a longer page: ~3800 characters
is about 3.7 minutes at the default cadence.

The demo's **Fill Screen** preset (key 7) uses `fit: "fill"`, so resizing the
window shows the behaviour at any proportion.

## Orientation

A portrait sign needs no configuration: US Letter is a portrait shape, so it
gets *bigger* on a 9:16 display than on a 16:9 one, as the table above shows.

For a look that should change shape with the display — a "screen" that wants to
fill a portrait sign rather than letterbox into it — `page.aspect` also accepts
a pair, applied by media query with no JavaScript, so a display rotated after
boot re-lays out on its own:

```js
aspect: { landscape: 16 / 9, portrait: 9 / 16 }
```

On a phone the whole page is shown at once, so the type is genuinely small —
it is a scale model of a full sheet, the same way a document page fits-to-width
in any reader. The CRT and editor presets read more comfortably there than the
paper one, because their type is proportionally larger to begin with.

`demo.html` additionally reflows its own toolbar: it wraps to multiple rows,
drops its label and separators under 760px, turns the config panel into a
bottom sheet under 460px, enlarges hit targets on touch, and waits 5s rather
than 2.6s before auto-hiding when there is no pointer to move.

## BrightSign players

Tested on an XT1144 running BrightSign OS 9.1, which has Chromium 120 and Node.js 18.

1. Run `./publish.sh`. It rebuilds `Publish/` from the repo root and from
   `brightsign/`. Don't edit anything inside `Publish/`, because the script
   overwrites it.
2. Copy the contents of `Publish/` to the root of the SD card, insert the card
   and reset the player.

`brightsign/autorun.brs` creates a full-screen `roHtmlWidget` with Node.js
enabled and loads `index.html`. Its settings are at the top of the file:

- **`ContentTransform()`** turns the content for portrait: `rot90` or
  `rot270`.
- **`PageUrl()`** chooses the page. Point it at `test.html` for a diagnostic
  page showing the video mode, the viewport size, the frame rate and what is
  mounted under `/storage`.
- **`InspectorEnabled()`** turns on Chrome remote debugging on port 2999. It
  reboots the player once to set the registry key it needs. Turn it off for
  production.
- **`DwsSettings()`** controls the Diagnostic Web Server, the player's own
  status page at `http://<player-ip>/` (user name `admin`):
  - `invalid`, the default, leaves the DWS as it is.
  - `{ port: 0 }` turns it off.
  - `{ port: "default", open: "password" }` turns it on with that password.

  The player stores these settings itself. They are applied only when they
  differ from what the script last applied, and the player may reboot once
  to take them up.

### USB drive: text and settings

Two files are looked for in the top folder of a USB drive (FAT32 or exFAT):

| File | What it does |
| --- | --- |
| `typingpage.txt` | The text to type. Takes over at the next page boundary. Example in `brightsign/typingpage.txt`. |
| `typingpage-config.js` | Settings: a copy of `config.js`, or only the parts to change. It's laid over the SD card's `config.js`, and the page restarts with it at once. |

- **Both are copied to the SD card,** saved in a way that a power cut can't
  leave half-written. The drive can come out straight away, and the change
  survives restarts.
- **To go back,** delete the copy from the SD card.
- **Text format:** each line is a paragraph, and blank lines are ignored. A
  line of `---` starts a new document. UTF-8, UTF-16 and ANSI all work.
- **The settings file** can be `const CONFIG = { ... };`, which is what the
  demo's Copy button gives, or a bare `{ ... }` object.

Every step shows a notice, for whoever is working at the sign:
- **drive connected.** If neither file is found, the notice also lists what is
  on the drive.
- **text or settings loaded, already in use, or rejected.** A settings file
  with a mistake is rejected and the error is shown.
- **drive removed.**

With no one touching the player there are no messages.

### Log file

`/storage/sd/typingpage.log` records every notice, startup details and any
script error. Routine lines are written every `log.flushSeconds`; warnings and
errors are written at once. Past `log.maxKB` the file is renamed to
`typingpage.log.1` and a new one is started.

### Network address on screen

Whenever the player's address changes, the new address is shown for
`network.seconds`. A change means a cable plugged in or pulled, or DHCP
handing out an address. Nothing is shown while no cable is connected, so a
standalone sign stays clean.

A laptop cabled straight to the player usually runs no DHCP server, so the
player has no IPv4 address. If a port has a link but no address, the notice
shows its IPv6 link-local address and `.local` name instead. A tech can reach
the player at `http://<name>.local/`, or at `http://[fe80::…%en0]/` on a Mac,
where `en0` is the laptop's own port.

A thin bar along the bottom of each notice drains to show how long it has
left on screen.

### Network settings

`network.ethernet` in `config.js` sets the Ethernet port's addressing. It uses
BrightSign's `@brightsign/networkconfiguration` module.

- **`null`** (the default) leaves the player's own settings alone.
- **`{ mode: "dhcp" }`** turns DHCP on. This is the factory default.
- **`{ mode: "static", address, netmask, gateway, dns }`** sets a fixed
  address. `gateway` and `dns` are optional, which is enough for a fixed
  address a tech's laptop can always reach.

`network.hostName` sets the player's host name, which is also its `.local`
name. The factory name is `brightsign-` plus the serial number. `null` leaves
it alone; otherwise use letters, digits and hyphens.

The player stores these settings itself, across reboots. They are applied only
when they differ from what it already has, and a notice confirms each change.
Removing the setting later does **not** put the player back on DHCP: set
`mode: "dhcp"` for that. Invalid values are reported on screen and not applied.

### Long text

When `paginate` is on (the default), a document that doesn't fit on the page
continues onto further pages. The break falls between words, and a paragraph
carried over isn't indented again. Because the whole page is laid out before
any typing starts, the split is measured exactly at whatever size the display
is.

## Deployment (GitHub Pages)

Live at **https://typingpage.ke4ukz.com** — `index.html` at the root, so the
sign points straight at the bare domain. The demo lives at
`https://typingpage.ke4ukz.com/demo.html`.

Already in the repo:

- `CNAME` — `typingpage.ke4ukz.com`. Pages reads this on every deploy; without
  it the custom domain gets dropped whenever the site rebuilds.
- `.nojekyll` — skips Jekyll processing. Nothing here needs it.
- `favicon.svg` — referenced by both pages, so no 404 in the access logs.

Every path in the HTML is relative and nothing loads from a CDN, so the site
works unchanged at the custom domain root, at
`ke4ukz.github.io/TypingPage/` before DNS resolves, and from `file://`.

### One-time setup

1. Push `main`.
2. **Settings → Pages → Build and deployment**: Source `Deploy from a branch`,
   branch `main`, folder `/ (root)`. There is no build step, so a GitHub
   Actions workflow would only add moving parts.
3. Same page, **Custom domain**: enter `typingpage.ke4ukz.com` and save. It
   will already match the `CNAME` file. Wait for the DNS check to pass, then
   tick **Enforce HTTPS** once the certificate is issued (usually minutes, up
   to an hour).

Your DNS `CNAME` for `typingpage` → `ke4ukz.github.io` is the correct record
for a subdomain; nothing else is needed.

### Updating content

Edit `config.js`, commit, push. Pages redeploys in under a minute, and assets
are served with a ten-minute cache, so any reload fetches the new build.

## Keeping a sign up to date

A display left running for weeks never reloads, so it keeps showing the copy it
started with. The `reload` block handles that. It is off by default
(`afterHours: 0`); `config.js` ships with it set to 12 hours.

### Served from local storage

If the page lives on an SD card, a USB stick or the player's own disk, **ignore
this section**. The mechanism disables itself on `file://`: there is nothing to
re-fetch, `fetch()` is blocked there anyway, and changing the card means
restarting the player. Setting `afterHours: 0` makes that explicit if you'd
rather not rely on the detection.

### Served from a host

Two things to be clear about before trusting it:

**`afterHours` is uptime, not a schedule.** The timer starts when that browser
session loaded and restarts on every reload, so a change lands *within* that
many hours, not at a predictable time of day.

**A reload is a one-way door.** If it lands on a dead network, a captive portal
or a half-finished deploy, the browser discards a working display for its own
error page and the sign stays wrong until somebody attends to it. So the reload
only happens at a document boundary, and only after a preflight that must pass:

| Probe result | What happens |
| --- | --- |
| 200, and the version changed | Reload |
| 200, byte-identical (`onlyIfChanged`) | Nothing — wait out another interval |
| Any non-2xx, e.g. a deploy mid-flight | Keep typing, retry in `retryMinutes` |
| Offline, DNS failure, no answer in `timeoutMs` | Keep typing, retry in `retryMinutes` |
| 200 but `expectText` is missing | Keep typing, retry in `retryMinutes` |

`onlyIfChanged` compares the `ETag` (or `Last-Modified`) of the probe against
the one this page loaded with. Because an unchanged site costs nothing, you can
set `afterHours` low — 1, or 0.5 — for prompt updates without a display that
reloads all day for no reason.

### Hosts that behave differently

The defaults assume a plain static host that sends validators and sane cache
headers. Every other assumption is a knob, because they are all assumptions
about someone else's web server:

| Symptom | Cause | Fix |
| --- | --- | --- |
| Never reloads; probe always fails | Server answers `HEAD` with 405 | `method: "GET"` |
| Reloads on schedule but shows the old page | HTML served with a long `max-age`, so the reload is answered from cache | `cacheBust: true` |
| Reloads every interval even when nothing changed | Host sends no `ETag`/`Last-Modified`, or regenerates one per request | Harmless — that is the pre-`onlyIfChanged` behaviour. Raise `afterHours` |
| Sign shows a WiFi login or SSO page | Captive portal answering 200 for everything | `expectText: "<title>Typing Page"` |
| Probe passes but the app is broken | Health of `/` isn't what you care about | Point `url` at something more meaningful |
| Slow link, probes time out | 8s is too tight | Raise `timeoutMs` |

Set `probe: false` for the old unconditional behaviour, and `afterHours: 0` to
turn the whole thing off — worth doing if your signage player has its own
scheduled refresh, which is the better place for it when you have one.

## License

Copyright (C) 2026 Jonathan Dean

This project is licensed under the GNU Affero General Public License v3.0 — see
[LICENSE](LICENSE). If you run a modified version on a server that others use
over a network, you must make your modified source available to them.
