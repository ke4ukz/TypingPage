/* =============================================================================
   config.js — the configuration the signage page (index.html) runs.

   This is the ONLY file you need to edit to change what plays. Any key you
   leave out falls back to TypingPage.DEFAULTS in typing-page.js.

   To change the look: open demo.html, pick a preset, press "Config", and paste
   the result over everything below.
   ============================================================================= */

const CONFIG = {

  /* --------------------------------------------------------------------------
     TRANSITION between finished documents

       "eject" — the page rolls up and out of frame as though pulled from
                 the platen, and a fresh one feeds in from below
       "fade"  — page and text fade away together, the next one fades up
       "clear" — the text simply disappears in place, the page never moves
       "tear"  — experimental: the page is torn in two along a jagged line,
                 the halves curling apart and falling away. Too heavy for
                 the BrightSign XT1144, so the tuner doesn't offer it; set it
                 here by hand to try it on a newer player.

     "eject" and "fade" are the two ways a paper-style look can hand over;
     screen-style looks (terminals, editors) generally want "clear".
     Durations for each live in TIMING near the bottom of this file.
  -------------------------------------------------------------------------- */
  transition: "eject",

  /* --------------------------------------------------------------------------
     SELF-RELOAD (signage)

     A display left running for weeks never reloads, so it keeps showing the
     copy it started with no matter what you publish. This reloads it — but
     only at a document boundary, so the reload is invisible, and only once it
     is satisfied the reload will land somewhere real.

     SERVED FROM A LOCAL FILE (SD card, USB stick, player's own storage):
     leave this alone. The mechanism disables itself on file:// — there is
     nothing to re-fetch, and changing the card means restarting the player
     anyway. You can also just set afterHours: 0 and forget it exists.

     SERVED FROM A HOST: the defaults below suit a plain static host that sends
     ETag or Last-Modified. If yours behaves differently, see the table in the
     README under "Hosts that behave differently" — the short version is that
     every assumption this makes about your web server is a knob here.
  -------------------------------------------------------------------------- */
  reload: {
    afterHours: 12,        // 0 disables. Uptime since load, NOT a clock time:
                           // the timer restarts on every reload, so a change
                           // lands somewhere within this many hours, not at a
                           // predictable moment of the day.

    onlyIfChanged: true,   // Compare ETag/Last-Modified against what this page
                           // loaded with, and skip the reload if the site has
                           // not actually changed. Lets you set afterHours low
                           // for prompt updates without reloading all day.

    probe: true,           // Check the origin answers before navigating away.
                           // With this off, an outage at the wrong moment
                           // replaces the sign with a browser error page.

    url: null,             // What to probe. Default: this page's own URL.
    method: "HEAD",        // "GET" if your server answers HEAD with 405.
    expectText: null,      // Text that must appear in the response, e.g.
                           // "<title>Typing Page" — defeats captive portals
                           // and SSO pages that cheerfully return 200.
                           // Forces a GET, since HEAD has no body to search.

    timeoutMs: 8000,       // Give up on a hung connection.
    retryMinutes: 5,       // Back-off after an unreachable probe.
    cacheBust: false       // true if your host serves the HTML itself with a
                           // long max-age, where a plain reload would be
                           // answered from cache with the same page.
  },

  /* --------------------------------------------------------------------------
     USB DRIVE (BrightSign players; ignored in a browser)

     Two files are looked for in the top folder of a USB drive:

       typingpage.txt        the text to type. Each line is a paragraph
                             (blank lines are ignored); a line of three or
                             more dashes (---) starts a new document.
       typingpage-config.js  settings: a copy of this file, or just the parts
                             of it to change. Laid over this file.

     Either is copied to the SD card and used from there, so the drive can
     come out straight away, and the change survives restarts. New text takes
     over at the next page boundary; new settings restart the page at once.
     The DOCUMENTS at the bottom of this file play until text has been loaded.

     To go back to this file's settings, delete typingpage-config.js from
     the SD card. Likewise typingpage.txt for the text.
  -------------------------------------------------------------------------- */
  usb: {
    enabled: true,
    fileName: "typingpage.txt",              // top folder of the drive; case ignored
    configFileName: "typingpage-config.js",
    pollSeconds: 2,             // how often to look for a drive
    storeDir: "/storage/sd",    // where the copies that outlive the drive are kept
    notice: true,               // on-screen feedback while a drive is in use
    noticeSeconds: 8
  },

  /* --------------------------------------------------------------------------
     LOG FILE (BrightSign players)
     Everything shown on screen, plus startup details and any script errors.
     Routine lines are written every flushSeconds; warnings and errors at once.
  -------------------------------------------------------------------------- */
  log: {
    enabled: true,
    file: "/storage/sd/typingpage.log",
    flushSeconds: 10,
    maxKB: 1024           // then renamed to typingpage.log.1 and started afresh
  },

  /* --------------------------------------------------------------------------
     NETWORK ADDRESS (BrightSign players; ignored in a browser)

     Whenever the player's address changes (a cable plugged in, DHCP handing
     out an address, a cable pulled) it is shown on screen for a while, so a
     technician can find the player without a keyboard or a console cable.

     A laptop cabled straight to the player usually has no DHCP server, so
     there is no IPv4 address to show. With linkLocal on, a port that has a
     link but no address shows its IPv6 link-local address instead, which
     the laptop can reach directly: http://[fe80::...%en0]/ on a Mac, where
     en0 is the laptop's own port. The .local name may be easier.
  -------------------------------------------------------------------------- */
  network: {
    show: true,
    seconds: 30,          // how long the address stays on screen
    pollSeconds: 3,
    linkLocal: true,
    showHostname: true,   // also show <hostname>.local

    // The player's host name, which is also its .local name. The factory
    // name is "brightsign-" and the serial number. null leaves it alone;
    // otherwise letters, digits and hyphens, e.g. "lobby-wall". Like the
    // Ethernet settings, the player remembers it, and it is only applied
    // when it differs.
    hostName: null,

    // Ethernet addressing. The player remembers whatever was last applied,
    // across reboots, and it is only re-applied when it differs, so:
    //   null                 leave the player's own settings alone
    //   { mode: "dhcp" }     the factory default; also how to undo static
    //   { mode: "static", address: "192.168.1.50", netmask: "255.255.255.0",
    //     gateway: "192.168.1.1", dns: ["192.168.1.1"] }
    //                        gateway and dns may be left out, e.g. for a
    //                        fixed address a laptop can always find.
    // Deleting this setting later does NOT put the player back on DHCP.
    ethernet: null
  },

  /* --------------------------------------------------------------------------
     SCENE — whatever sits behind the page.
     Any CSS `background` shorthand: colour, gradient, url(...) texture.
  -------------------------------------------------------------------------- */
  scene: {
    background:
      "radial-gradient(ellipse at 50% 0%, #4a3f35 0%, #2b2420 55%, #191512 100%)"
  },

  /* --------------------------------------------------------------------------
     UNITS — read this once and the rest of the file explains itself.

     A plain number is a PROPORTION, not pixels:
       page.maxHeight / page.maxWidth   percent of the viewport
       every other number               percent of the PAGE's own height

     The page is drawn as the largest box of `aspect` that fits inside both
     maxHeight and maxWidth, so it is never cut off — 16:9, 9:16 or a phone.
     And because type and spacing are fractions of the page rather than of the
     screen, a small page is a faithful scale model of a large one: text that
     fills the page on a 16:9 sign fills it identically in portrait.

     A string is passed straight through, so "2px", "3ch", "1.15em" still work.
     Any CSS here may use calc() against var(--tp-u) — 1% of the page height.
  -------------------------------------------------------------------------- */

  /* --------------------------------------------------------------------------
     PAGE — the sheet of paper / the screen.
  -------------------------------------------------------------------------- */
  page: {
    // "aspect" keeps the page at the shape below, as large as fits inside
    //          both maxima — a sheet of paper stays a sheet of paper, and
    //          the display letterboxes around it.
    // "fill"   ignores the shape and takes the whole display, less the
    //          margins maxHeight/maxWidth leave. For displays no page
    //          shape suits: video walls, door cards, tall thin columns.
    fit: "aspect",

    aspect: 8.5 / 11,        // width / height (US Letter). May also be
                             // { landscape: n, portrait: n } to change shape
                             // with the orientation of the display.
    maxHeight: 92,           // at most 92% of the viewport's height
    maxWidth: 94,            // ...and at most 94% of its width
    // What every proportional number below is a percentage OF:
    //   "height" | "width" | "min" (the shorter side) | "auto"
    // "auto" gives "height" when fit is "aspect" (how you would describe a
    // page) and "min" when fit is "fill" (the short side is what limits
    // legibility on a lopsided display). On a 9:48 column, sizing off the
    // height would give 173px type four characters wide; off the short
    // side it gives type you can set a paragraph in.
    scaleFrom: "auto",

    padding: [7.6, 6.5],     // margins of the printed area
    background:
      "linear-gradient(178deg, #fbf7ec 0%, #f6f0e1 60%, #efe7d5 100%)",
    radius: 0.2,
    shadow: "0 calc(2.4 * var(--tp-u)) calc(4.9 * var(--tp-u)) rgba(0,0,0,.55)," +
            " 0 0 0 1px rgba(0,0,0,.08)",

    // Optional chrome drawn behind the text — title bars, status lines,
    // vignettes, letterheads. CSS may target .tp-sheet / .tp-doc / .tp-frame.
    // See presets.js for worked examples.
    frame: null              // { html: "...", css: "..." }
  },

  /* --------------------------------------------------------------------------
     TEXT
  -------------------------------------------------------------------------- */
  text: {
    color: "#2e2a24",
    fontFamily: '"Courier New", Courier, monospace',
    fontSize: 1.85,
    fontWeight: "600",
    lineHeight: 1.75,
    letterSpacing: "0.02em",
    paragraphSpacing: 2.05,
    paragraphIndent: "3ch",
    textShadow: "none",

    // Typewriter strike imperfection: every struck glyph is nudged a fraction
    // of a pixel and inked slightly unevenly. Uses relative offsets, so text
    // that has already been typed never moves.
    inkJitter: { enabled: true, offset: 0.6, minOpacity: 0.82 }
  },

  /* --------------------------------------------------------------------------
     EFFECTS
  -------------------------------------------------------------------------- */
  effects: {
    scanlines: false,
    scanlineOpacity: 0.16,
    scanlineSize: 0.36
  },

  /* --------------------------------------------------------------------------
     CURSOR
     Solid while characters are flowing; starts blinking after blinkAfterIdle,
     so it blinks naturally during hesitations, paragraph breaks and the hold
     at the end of a page.
  -------------------------------------------------------------------------- */
  cursor: {
    show: false,
    style: "block",           // "block" | "bar" | "underline"
    color: "currentColor",
    barWidth: "0.12em",       // used by "bar"
    height: "1.15em",         // used by "block" and "bar"
    underlineHeight: "0.14em",
    opacity: 0.85,
    blinkPeriod: 1000,        // ms, full on/off cycle
    blinkAfterIdle: 380       // ms of no keystroke before it starts blinking
  },

  /* --------------------------------------------------------------------------
     TYPING FEEL — per-character delays, in milliseconds.
  -------------------------------------------------------------------------- */
  typing: {
    baseDelay: 58,            // average keystroke interval
    jitter: 0.45,             // +/-45% random wobble on every keystroke

    burstChance: 0.16,        // odds of dropping into a fast run
    burstLength: [4, 14],     // characters per burst
    burstSpeed: 0.45,         // delay multiplier during a burst

    hesitateChance: 0.045,    // odds of a small stumble
    hesitateRange: [1.7, 2.8],// delay multiplier when it happens

    spaceFactor: 0.85,        // spaces come a touch quicker
    commaPause: 90,           // extra ms after , ; :
    sentencePause: 260,       // extra ms after . ! ?
    paragraphPause: 620       // extra ms at the end of each paragraph
  },

  /* --------------------------------------------------------------------------
     SPEED CURVE — dynamic pacing across a page. OFF for the sign.
     Maps progress through the document (0 = first character, 1 = last) to a
     multiplier on every delay above. Below 1 is faster. Stops are interpolated
     with a smoothstep, so the speed ramps rather than snaps.

     Off, every character comes at the TYPING cadence: uniform, lifelike
     typing. On, the profile below types the opening lines at normal speed,
     accelerates hard through the body of the page, and eases back for the
     closing lines: ~20s per page instead of ~68s. That exists so a demo gets
     to the page transition quickly; demo.html switches it on by itself.
  -------------------------------------------------------------------------- */
  speedCurve: {
    enabled: false,
    stops: [
      [0.00, 1.00],   // open at normal speed
      [0.08, 1.00],   // ...hold it for the first couple of lines
      [0.17, 0.05],   // ramp up hard
      [0.83, 0.05],   // blast through the middle of the page
      [0.92, 1.00],   // ease back down
      [1.00, 1.00]    // finish at normal speed
    ],
    // Also shrink the punctuation/paragraph pauses during the fast section,
    // so it doesn't stall on every period. false keeps them at full length.
    scalePunctuation: true
  },

  /* --------------------------------------------------------------------------
     PAGE TIMING & TRANSPORT
  -------------------------------------------------------------------------- */
  timing: {
    startDelay: 500,          // before the very first page appears
    holdAfterComplete: 2200,  // admire the finished page
    ejectDuration: 1150,      // "eject": page rolls up and out
    ejectEasing: "cubic-bezier(.45,.02,.62,.25)",
    gapAfterEject: 180,       // empty platen between pages
    feedDuration: 950,        // "eject": fresh page rolls in from below
    feedEasing: "cubic-bezier(.18,.75,.30,1)",
    fadeOutDuration: 900,     // "fade": page and text fade away together
    fadeInDuration: 700,      // "fade": the next page fades up
    fadeEasing: "cubic-bezier(.4,0,.5,1)",
    gapAfterFade: 220,        // "fade": empty beat between pages

    clearPause: 700,          // "clear": blank interval before the next block

    tearDuration: 1800,       // "tear": rip, curl and fall away
                              // (its shape is TEAR, just below)
    tearEasing: "cubic-bezier(.4,.05,.65,1)",
    gapAfterTear: 260         // "tear": empty platen before the next page
  },

  /* --------------------------------------------------------------------------
     TEAR — the shape of the "tear" transition.
     Each half curls by being a chain of hinged strips, and every strip is a
     full copy of the page, so more strips cost more to draw. A player that
     struggles can use fewer: 1 tears the page into two flat halves with no
     curl. Each tear writes its frame rate to the player's log file.
  -------------------------------------------------------------------------- */
  tear: {
    strips: 5,           // per half, 1–8
    curl: 18             // degrees each strip turns past the one before
  },

  /* --------------------------------------------------------------------------
     DOCUMENTS
     Typed in sequence, then looped. Each document is an array of paragraph
     strings, or a single string with blank lines between paragraphs. A
     document too long for the page continues onto further pages; set
     paginate: false to clip it instead.
  -------------------------------------------------------------------------- */
  paginate: true,

  documents: [
    [
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
      "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
      "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.",
      "Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt, neque porro quisquam est qui dolorem ipsum quia dolor sit amet.",
      "At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint occaecati cupiditate non provident."
    ],
    [
      "Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
      "Quis autem vel eum iure reprehenderit qui in ea voluptate velit esse quam nihil molestiae consequatur, vel illum qui dolorem eum fugiat quo voluptas nulla pariatur. Et harum quidem rerum facilis est et expedita distinctio.",
      "Nam libero tempore, cum soluta nobis est eligendi optio cumque nihil impedit quo minus id quod maxime placeat facere possimus, omnis voluptas assumenda est, omnis dolor repellendus.",
      "Temporibus autem quibusdam et aut officiis debitis aut rerum necessitatibus saepe eveniet ut et voluptates repudiandae sint et molestiae non recusandae. Itaque earum rerum hic tenetur a sapiente delectus.",
      "Ut aut reiciendis voluptatibus maiores alias consequatur aut perferendis doloribus asperiores repellat, ut enim ad minima veniam quis nostrum exercitationem ullam corporis suscipit laboriosam."
    ]
  ]
};
