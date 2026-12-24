/* =============================================================================
   typing-page.js — the typing/transport engine. Shared by index.html and
   demo.html so both render identically. You should not need to edit this file;
   everything it does is driven by the config object handed to TypingPage.start.

   API
     TypingPage.start(config, mountElement)  -> effective config (defaults merged).
                                                Its typing, speedCurve and timing
                                                are read on every keystroke, so
                                                changing them on the returned
                                                object takes effect at once.
     TypingPage.setDocuments(documents)      -> replace what plays, from the next
                                                page boundary (or at once, if
                                                nothing is playing yet)
     TypingPage.stop()
     TypingPage.merge(base, patch)           -> deep-merged copy (used by presets)
     TypingPage.DEFAULTS
   ============================================================================= */

const TypingPage = (function () {
  "use strict";

  /* ---------- defaults: the complete parameter surface -------------------- */

  const DEFAULTS = {

    // How a finished page gives way to the next one.
    //   "eject" — rolls up and out of frame, a fresh one feeds in from below
    //   "fade"  — page and text fade out together, the next one fades in
    //   "clear" — the text simply disappears in place (screens, editors)
    //   "tear"  — torn in two along a jagged line, the halves curling and
    //             falling away; a fresh one feeds in from below
    transition: "eject",

    // Unattended displays never reload, so a hosted page keeps serving the copy
    // it started with. This reloads it — but only at a document boundary, and
    // only once it is satisfied the reload will land somewhere real.
    //
    // Automatically inert on file:// — there is nothing to re-fetch from an SD
    // card, and swapping the card means restarting the player anyway.
    //
    // Defaults suit a static host that sends ETag/Last-Modified and sane cache
    // headers. See README "Hosts that behave differently" for the knobs that
    // matter elsewhere.
    reload: {
      afterHours: 0,        // 0 disables. Uptime since load, not a clock time.
      onlyIfChanged: true,  // compare validators; skip a reload that changes nothing
      probe: true,          // check the origin answers before navigating away
      url: null,            // default: this page's own URL
      method: "HEAD",       // "GET" for servers that reject HEAD with 405
      expectText: null,     // response must contain this string (forces GET)
      timeoutMs: 8000,      // give up on a hung connection
      retryMinutes: 5,      // back-off after an unreachable probe
      cacheBust: false      // for hosts serving HTML with a long max-age
    },

    // Whatever sits behind the page. Any CSS `background` shorthand.
    scene: { background: "#1b1b1b" },

    page: {
      // "aspect" — keep the page at `aspect`, as large as fits inside both
      //            maxHeight and maxWidth. A sheet of paper stays a sheet of
      //            paper, letterboxed by whatever the display's shape is.
      // "fill"   — ignore `aspect` and take the whole viewport in, less the
      //            margins maxHeight/maxWidth describe. For displays no page
      //            shape suits: video walls, door cards, tall thin columns.
      fit: "aspect",

      aspect: 8.5 / 11,      // width / height, when fit is "aspect". May also
                             // be { landscape: n, portrait: n } to change
                             // shape with the display's orientation.

      maxHeight: 92,         // percent of viewport height
      maxWidth: 94,          // percent of viewport width

      // What the proportional units below are a percentage OF — see "units".
      //   "height" | "width" | "min" (the shorter side) | "auto"
      // "auto" means "height" when fit is "aspect", because that is how you
      // would describe a page; and "min" when fit is "fill", because the
      // short side is what limits legibility on a lopsided display. Sizing a
      // 9:48 column off its height would give you 98px type ten characters
      // wide; off its width, type you can actually set a paragraph in.
      scaleFrom: "auto",

      padding: 6,            // see "units" below
      background: "#ffffff",
      radius: "0",
      shadow: "none",
      // Optional chrome (title bars, status lines, vignettes). Rendered behind
      // the text inside the page. CSS may target .tp-sheet / .tp-doc / .tp-frame.
      frame: null            // { html: "...", css: "..." }
    },

    text: {
      color: "#222222",
      fontFamily: '"Courier New", Courier, monospace',
      fontSize: 1.85,
      fontWeight: "400",
      lineHeight: 1.7,
      letterSpacing: "0",
      paragraphSpacing: 2,
      paragraphIndent: "0",
      textShadow: "none",
      // Typewriter strike imperfection: each glyph is nudged a fraction of a
      // pixel and inked unevenly. Uses relative offsets, so nothing reflows.
      inkJitter: { enabled: false, offset: 0.6, minOpacity: 0.85 }
    },

    effects: {
      scanlines: false,
      scanlineOpacity: 0.15,
      scanlineSize: 0.36
    },

    cursor: {
      show: false,
      style: "block",          // "block" | "bar" | "underline"
      color: "currentColor",
      barWidth: "0.12em",      // used by "bar"
      height: "1.15em",        // used by "block" and "bar"
      underlineHeight: "0.14em",
      opacity: 0.85,
      blinkPeriod: 1000,       // ms, full on/off cycle
      blinkAfterIdle: 380      // ms of no keystroke before blinking starts
    },

    typing: {
      baseDelay: 58,           // average keystroke interval, ms
      jitter: 0.45,            // +/- wobble on every keystroke
      burstChance: 0.16,       // odds of dropping into a fast run
      burstLength: [4, 14],    // characters per burst
      burstSpeed: 0.45,        // delay multiplier during a burst
      hesitateChance: 0.045,   // odds of a small stumble
      hesitateRange: [1.7, 2.8],
      spaceFactor: 0.85,       // spaces come a touch quicker
      commaPause: 90,          // extra ms after , ; :
      sentencePause: 260,      // extra ms after . ! ?
      paragraphPause: 620      // extra ms at the end of each paragraph
    },

    // Maps progress through a page (0 -> 1) to a delay multiplier, smoothly
    // interpolated. Values below 1 are faster. Off = uniform, lifelike pacing.
    speedCurve: {
      enabled: false,
      stops: [[0, 1], [0.08, 1], [0.17, 0.05], [0.83, 0.05], [0.92, 1], [1, 1]],
      scalePunctuation: true   // also shrink punctuation/paragraph pauses
    },

    timing: {
      startDelay: 500,         // before the very first page appears
      holdAfterComplete: 2200, // admire the finished page
      ejectDuration: 1150,
      ejectEasing: "cubic-bezier(.45,.02,.62,.25)",
      gapAfterEject: 180,      // empty platen between pages
      feedDuration: 950,
      feedEasing: "cubic-bezier(.18,.75,.30,1)",
      fadeOutDuration: 900,    // "fade": page and text fade away together
      fadeInDuration: 700,     // "fade": the next page fades up
      fadeEasing: "cubic-bezier(.4,0,.5,1)",
      gapAfterFade: 220,       // empty beat between faded pages
      clearPause: 700,         // blank interval when transition is "clear"
      tearDuration: 1800,      // "tear": rip, curl and fall away
      tearEasing: "cubic-bezier(.4,.05,.65,1)",
      gapAfterTear: 260
    },

    // The "tear" transition's shape. Each half is a chain of `strips`
    // hinged strips, each turned `curl` degrees further than the last,
    // which is what bends it into a curl. Every strip is a full copy of the
    // page, so fewer strips cost less to draw: 1 tears the page into two
    // flat halves with no curl at all, for players with little to spare.
    tear: { strips: 5, curl: 18 },

    // A document too long for the page continues on further pages instead
    // of being cut off. Split at a word boundary; a paragraph carried over
    // onto the next page is not indented again.
    paginate: true,

    // Text and settings from a USB drive (usb.js; BrightSign only, inert in
    // a browser). The engine itself ignores this block.
    usb: {
      enabled: true,
      fileName: "typingpage.txt",  // in the root of the drive; case ignored
      configFileName: "typingpage-config.js",
      pollSeconds: 2,              // how often to look for a drive
      storeDir: "/storage/sd",     // where the copy that survives unplugging lives
      notice: true,                // on-screen feedback while a drive is in use
      noticeSeconds: 8
    },

    // Log file (log.js; BrightSign only). The engine itself ignores this.
    log: {
      enabled: true,
      file: "/storage/sd/typingpage.log",
      flushSeconds: 10,            // warnings and errors are written at once
      maxKB: 1024                  // then renamed to .log.1 and started afresh
    },

    // On-screen network address whenever it changes (network-info.js;
    // BrightSign only). The engine itself ignores this block.
    network: {
      show: true,
      seconds: 30,                 // how long the address stays up
      pollSeconds: 3,
      linkLocal: true,             // with a link but no DHCP, show fe80:: address
      showHostname: true,          // also show <hostname>.local
      hostName: null,              // null: leave the player's host name alone
      ethernet: null               // null: leave the player's settings alone;
                                   // { mode: "dhcp" } or { mode: "static", ... }
    },

    // Array of documents, typed in sequence then looped. Each is an array of
    // paragraph strings, or one string with blank lines between paragraphs.
    documents: []
  };

  /* ---------- units --------------------------------------------------------

     A plain number in the config is a PROPORTIONAL unit, not pixels:

       page.maxHeight / page.maxWidth   percent of the viewport
       everything else                  percent of the page's own height

     That second one is the whole trick. Because every interior measurement --
     type size, padding, paragraph spacing -- is a fraction of the page rather
     than a fraction of the screen, a page rendered small (a phone, a portrait
     sign) is a faithful scale model of the same page rendered large. Nothing
     reflows differently, so copy tuned to fill the page fills it everywhere.

     An array becomes a space-separated list, for shorthands like padding.
     A string is passed through untouched, so px / em / ch / vh all still work,
     and CSS anywhere -- including page.frame.css -- can use calc() against
     var(--tp-u), which is 1% of the page's height.
  -------------------------------------------------------------------------- */

  function unit(value, u) {
    if (Array.isArray(value)) return value.map(v => unit(v, u)).join(" ");
    if (typeof value === "number") return `calc(${value} * ${u})`;
    return value;
  }

  const onPage = value => unit(value, "var(--tp-u)");

  /* ---------- deep merge -------------------------------------------------- */

  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v === "object") {
      const o = {};
      for (const k of Object.keys(v)) o[k] = clone(v[k]);
      return o;
    }
    return v;
  }

  function merge(base, patch) {
    if (patch === undefined) return clone(base);
    if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return clone(patch);
    const out = (base && typeof base === "object" && !Array.isArray(base)) ? clone(base) : {};
    for (const k of Object.keys(patch)) out[k] = merge(out[k], patch[k]);
    return out;
  }

  /* ---------- module state ------------------------------------------------ */

  let token = 0;              // bumped on every start/stop; cancels stale loops
  let mount = null;
  let sizeStyle = null;
  let skinStyle = null;
  let onResize = null;
  let blinkTimer = null;
  let pendingDocs = null;     // set by setDocuments, taken at a page boundary
  let wakeLoop = null;        // resolves a loop that is waiting for documents

  const CANCELLED = { cancelled: true };

  function setDocuments(documents) {
    pendingDocs = Array.isArray(documents) ? documents : [];
    if (wakeLoop) wakeLoop();
  }

  function stop() {
    token++;
    clearTimeout(blinkTimer);
    blinkTimer = null;
    if (onResize) { window.removeEventListener("resize", onResize); onResize = null; }
    if (sizeStyle) { sizeStyle.remove(); sizeStyle = null; }
    if (skinStyle) { skinStyle.remove(); skinStyle = null; }
    if (mount) { mount.textContent = ""; mount = null; }
  }

  /* ---------- start ------------------------------------------------------- */

  function start(userConfig, mountElement) {
    stop();
    pendingDocs = null;         // the config's documents are authoritative at start

    const cfg = merge(DEFAULTS, userConfig);
    const run = ++token;

    // Back-compat: a flat reloadAfterHours predates the reload block.
    if (cfg.reloadAfterHours !== undefined && !(userConfig && userConfig.reload)) {
      cfg.reload.afterHours = cfg.reloadAfterHours;
    }

    mount = mountElement || document.querySelector(".tp-stage");
    if (!mount) throw new Error("TypingPage: no mount element");
    mount.classList.add("tp-stage");

    /* --- config -> CSS custom properties --- */

    const root = document.documentElement;
    const set = (name, value) => {
      if (value !== undefined && value !== null) root.style.setProperty(name, String(value));
    };

    set("--tp-scene-bg", cfg.scene.background);

    /* --- page size: the largest box of `aspect` fitting both viewport axes ---

       Emitted as a stylesheet rather than inline properties so that an
       orientation-dependent aspect ratio is handled by a media query, with no
       JavaScript on resize. A rotated sign just re-lays out. */

    // Legacy `page.height` is still accepted as an alias for maxHeight.
    const maxH = cfg.page.maxHeight !== undefined ? cfg.page.maxHeight : cfg.page.height;
    set("--tp-max-h", unit(maxH, "var(--tp-vh)"));
    set("--tp-max-w", unit(cfg.page.maxWidth, "var(--tp-vw)"));

    const fill = cfg.page.fit === "fill";

    let scaleFrom = cfg.page.scaleFrom;
    if (!scaleFrom || scaleFrom === "auto") scaleFrom = fill ? "min" : "height";

    const sizeRules = aspect => {
      const w = fill ? "var(--tp-max-w)"
                     : `min(calc(var(--tp-max-h) * ${aspect}), var(--tp-max-w))`;
      const h = fill ? "var(--tp-max-h)"
                     : `calc(min(calc(var(--tp-max-h) * ${aspect}), var(--tp-max-w)) / ${aspect})`;
      const basis = scaleFrom === "width" ? w
                  : scaleFrom === "min"   ? `min(${w}, ${h})`
                  : h;
      return `--tp-page-w:${w};--tp-page-h:${h};--tp-u:calc(${basis} / 100);`;
    };

    const asp = cfg.page.aspect;
    const wide = (asp && typeof asp === "object") ? asp.landscape : asp;
    const tall = (asp && typeof asp === "object") ? asp.portrait : asp;

    sizeStyle = document.createElement("style");
    sizeStyle.textContent =
      `:root{${sizeRules(wide)}}` +
      (!fill && tall !== wide
        ? `@media (orientation:portrait){:root{${sizeRules(tall)}}}` : "");
    document.head.appendChild(sizeStyle);

    set("--tp-page-pad", onPage(cfg.page.padding));
    set("--tp-page-bg", cfg.page.background);
    set("--tp-page-radius", onPage(cfg.page.radius));
    set("--tp-page-shadow", cfg.page.shadow);

    set("--tp-text-color", cfg.text.color);
    set("--tp-text-font", cfg.text.fontFamily);
    set("--tp-text-size", onPage(cfg.text.fontSize));
    set("--tp-text-weight", cfg.text.fontWeight);
    set("--tp-text-line", cfg.text.lineHeight);
    set("--tp-text-spacing", cfg.text.letterSpacing);
    set("--tp-text-shadow", cfg.text.textShadow);
    set("--tp-para-space", onPage(cfg.text.paragraphSpacing));
    set("--tp-para-indent", cfg.text.paragraphIndent);

    set("--tp-cursor-color", cfg.cursor.color);
    set("--tp-cursor-opacity", cfg.cursor.opacity);
    set("--tp-cursor-blink", cfg.cursor.blinkPeriod + "ms");
    set("--tp-scan-opacity", cfg.effects.scanlineOpacity);
    set("--tp-scan-size", onPage(cfg.effects.scanlineSize));

    /* --- DOM --- */

    const sheet = document.createElement("div");
    sheet.className = "tp-sheet" + (cfg.effects.scanlines ? " tp-scanlines" : "");

    if (cfg.page.frame) {
      if (cfg.page.frame.css) {
        skinStyle = document.createElement("style");
        skinStyle.textContent = cfg.page.frame.css;
        document.head.appendChild(skinStyle);
      }
      if (cfg.page.frame.html) {
        const frame = document.createElement("div");
        frame.className = "tp-frame";
        frame.innerHTML = cfg.page.frame.html;
        sheet.appendChild(frame);
      }
    }

    const doc = document.createElement("div");
    doc.className = "tp-doc";
    const ink = cfg.text.inkJitter && cfg.text.inkJitter.enabled;
    if (ink) doc.classList.add("tp-ink");
    sheet.appendChild(doc);
    mount.appendChild(sheet);

    /* --- cursor --- */

    const CUR = cfg.cursor;
    const cursor = document.createElement("div");
    cursor.className = "tp-cursor" + (CUR.show ? "" : " tp-hidden");
    set("--tp-cursor-h", onPage(CUR.style === "underline" ? CUR.underlineHeight : CUR.height));
    if (CUR.style === "bar") set("--tp-cursor-w", onPage(CUR.barWidth));

    // "block" and "underline" span a whole character cell, so measure one.
    function measureCharWidth() {
      const probe = document.createElement("span");
      probe.textContent = "M";
      probe.style.cssText = "visibility:hidden;position:absolute";
      doc.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    }
    if (CUR.style !== "bar") set("--tp-cursor-w", measureCharWidth() + "px");

    function pokeCursor() {
      cursor.classList.remove("tp-blink");
      clearTimeout(blinkTimer);
      blinkTimer = setTimeout(() => cursor.classList.add("tp-blink"), CUR.blinkAfterIdle);
    }

    let chars = [];
    let cursorIndex = 0;

    function placeCursor(i) {
      if (!CUR.show) return;
      cursorIndex = i;
      const curH = cursor.offsetHeight;
      const at = chars[i];
      const last = chars[chars.length - 1];
      let left, top, boxH;

      if (at) {
        left = at.el.offsetLeft;
        top = at.el.offsetTop;
        boxH = at.el.offsetHeight;
      } else if (last) {
        left = last.el.offsetLeft + last.el.offsetWidth;
        top = last.el.offsetTop;
        boxH = last.el.offsetHeight;
      } else {
        return;
      }

      cursor.style.left = left + "px";
      cursor.style.top = (CUR.style === "underline"
        ? top + boxH - curH
        : top + (boxH - curH) / 2) + "px";
    }

    /* --- document building --- */

    function toParagraphs(entry) {
      if (Array.isArray(entry)) return entry;
      return String(entry).split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
    }

    // Builds a page from `paragraphs`. With pagination on, whatever does not
    // fit is removed again and returned as { paragraphs, continued } for the
    // next page; null means it all fitted. `continued` says the first
    // paragraph began on an earlier page, so it is not indented again.
    function buildDocument(paragraphs, continued) {
      doc.textContent = "";
      chars = [];

      paragraphs.forEach((text, n) => {
        const p = document.createElement("p");
        if (n === 0 && continued) p.className = "tp-cont";
        for (const c of text) {
          const span = document.createElement("span");
          span.className = "tp-ch";
          span.textContent = c;
          p.appendChild(span);
          chars.push({ el: span, c: c, endOfParagraph: false });
        }
        if (chars.length) chars[chars.length - 1].endOfParagraph = true;
        doc.appendChild(p);
      });

      const rest = cfg.paginate ? overflow(paragraphs) : null;

      doc.appendChild(cursor);
      placeCursor(0);
      pokeCursor();
      return rest;
    }

    // Layout is final before anything is typed (that is the point of building
    // the page up front), so what fits can be measured exactly. Overflow is
    // always whole lines, and a wrapped line starts at a word, so the first
    // character that ends below the page is where the next page begins.
    function overflow(paragraphs) {
      const limit = doc.clientHeight;
      const ps = Array.from(doc.children);
      const pi = ps.findIndex(p => p.offsetTop + p.offsetHeight > limit);
      if (pi < 0) return null;

      const spans = Array.from(ps[pi].children);
      let cut = 0;
      while (cut < spans.length && spans[cut].offsetTop + spans[cut].offsetHeight <= limit) cut++;
      // Belt and braces: never split inside a word.
      while (cut > 0 && cut < spans.length && spans[cut - 1].textContent !== " ") cut--;

      // Nothing at all fits (a page too small for one line): keep it all
      // here, clipped, rather than paginating forever.
      if (pi === 0 && cut === 0) return null;

      const after = Array.from(paragraphs[pi]).slice(cut).join("").replace(/^\s+/, "");

      // Take the overflow off the page. Spaces left at the break would be
      // typed into thin air, so they go too.
      ps.slice(cut === 0 ? pi : pi + 1).forEach(p => p.remove());
      spans.slice(cut).forEach(el => el.remove());
      for (let i = cut - 1; i >= 0 && spans[i].textContent === " "; i--) spans[i].remove();
      chars = chars.filter(e => e.el.isConnected);
      if (chars.length) chars[chars.length - 1].endOfParagraph = true;

      const next = (cut > 0 ? [after] : []).concat(paragraphs.slice(cut > 0 ? pi + 1 : pi)).filter(Boolean);
      return next.length ? { paragraphs: next, continued: cut > 0 } : null;
    }

    function reveal(entry) {
      entry.el.classList.add("tp-on");
      if (ink && entry.c !== " ") {
        const j = cfg.text.inkJitter;
        entry.el.style.top = (Math.random() * 2 - 1) * j.offset + "px";
        entry.el.style.left = (Math.random() * 2 - 1) * j.offset * 0.5 + "px";
        entry.el.style.opacity = j.minOpacity + Math.random() * (1 - j.minOpacity);
      }
    }

    function clearDocument() {
      for (const entry of chars) {
        entry.el.classList.remove("tp-on");
        entry.el.removeAttribute("style");
      }
      placeCursor(0);
      pokeCursor();
    }

    /* --- cadence --- */

    const T = cfg.typing;
    const SC = cfg.speedCurve;
    const rand = (lo, hi) => lo + Math.random() * (hi - lo);
    const randInt = (lo, hi) => Math.floor(rand(lo, hi + 1));

    // Piecewise linear with a smoothstep between stops, so speed changes ramp
    // instead of snapping.
    function curveAt(progress) {
      if (!SC.enabled || !SC.stops || !SC.stops.length) return 1;
      const stops = SC.stops;
      if (progress <= stops[0][0]) return stops[0][1];
      for (let i = 1; i < stops.length; i++) {
        const [x0, y0] = stops[i - 1];
        const [x1, y1] = stops[i];
        if (progress <= x1) {
          const t = x1 === x0 ? 1 : (progress - x0) / (x1 - x0);
          return y0 + (y1 - y0) * (t * t * (3 - 2 * t));
        }
      }
      return stops[stops.length - 1][1];
    }

    // A function, not a constant, so a tuner can flip it on a running page.
    const scalePauses = () => SC.enabled && SC.scalePunctuation !== false;
    const burst = { left: 0 };

    function delayFor(c, speed) {
      let d = T.baseDelay * (1 + (Math.random() * 2 - 1) * T.jitter);

      if (burst.left > 0) {
        burst.left--;
        d *= T.burstSpeed;
      } else if (Math.random() < T.burstChance) {
        burst.left = randInt(T.burstLength[0], T.burstLength[1]);
        d *= T.burstSpeed;
      } else if (Math.random() < T.hesitateChance) {
        d *= rand(T.hesitateRange[0], T.hesitateRange[1]);
      }

      if (c === " ") d *= T.spaceFactor;

      let extra = 0;
      if (c === "," || c === ";" || c === ":") extra = T.commaPause;
      else if (c === "." || c === "!" || c === "?") extra = T.sentencePause;

      return d * speed + extra * (scalePauses() ? speed : 1);
    }

    /* --- async plumbing, all cancellable via the run token --- */

    const alive = () => { if (run !== token) throw CANCELLED; };
    const wait = ms => new Promise(r => setTimeout(r, Math.max(0, ms))).then(alive);
    const nextFrame = () => new Promise(r => requestAnimationFrame(() => r())).then(alive);

    function snapTo(prop, value) {
      sheet.style.transition = "none";
      sheet.style[prop] = value;
      void sheet.offsetHeight;              // force the snap to land this frame
    }

    function animateTo(prop, value, duration, easing) {
      return new Promise(resolve => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          sheet.removeEventListener("transitionend", onEnd);
          clearTimeout(guard);
          resolve();
        };
        const onEnd = e => { if (e.propertyName === prop) finish(); };
        sheet.addEventListener("transitionend", onEnd);
        const guard = setTimeout(finish, duration + 400);   // survives a background tab
        sheet.style.transition = `${prop} ${duration}ms ${easing}`;
        requestAnimationFrame(() => { sheet.style[prop] = value; });
      }).then(alive);
    }

    /* --- reload preflight ---------------------------------------------------

       Navigating away is irreversible from the page's point of view. If the
       reload lands on a dead network, a captive portal or a half-finished
       deploy, the browser throws away a working display and the sign stays
       wrong until somebody walks over to it. So the reload has to earn its
       trust first, and every assumption it makes is a config knob, because
       they are all assumptions about someone else's web server.

       file:// short-circuits the whole mechanism: fetch() is blocked there, so
       an unguarded probe would fail forever, and there is nothing to re-fetch
       from local storage in any case. */

    const RL = cfg.reload;
    const isFile = location.protocol === "file:";
    const reloadAfter = (!isFile && RL.afterHours > 0) ? RL.afterHours * 3600e3 : 0;

    // expectText needs a body to search, which a HEAD response does not have.
    const probeMethod = RL.expectText ? "GET" : (RL.method || "HEAD");

    async function probe() {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), RL.timeoutMs);
      try {
        const res = await fetch(RL.url || location.href, {
          method: probeMethod,
          cache: "no-store",        // must reach the network, not the disk cache
          redirect: "follow",
          signal: ctl.signal
        });
        // A resolved fetch is not enough: a 404 part-way through a deploy, or a
        // captive portal's login page, both resolve perfectly happily.
        if (!res.ok) return null;
        if (RL.expectText && !(await res.text()).includes(RL.expectText)) return null;
        return res;
      } catch (e) {
        return null;                // offline, DNS failure, timeout, blocked
      } finally {
        clearTimeout(timer);
      }
    }

    // Whatever the host gives us to tell two versions apart. A host that sends
    // neither leaves this null, and onlyIfChanged then falls back to reloading
    // on the interval, which is the behaviour you would have had regardless.
    const versionOf = res =>
      res.headers.get("etag") || res.headers.get("last-modified") || null;

    let loadedVersion = null;
    if (reloadAfter && RL.probe && RL.onlyIfChanged) {
      probe().then(res => { if (res) loadedVersion = versionOf(res); });
    }

    function doReload() {
      if (!RL.cacheBust) return location.reload();
      // For hosts that serve the HTML itself with a long max-age, where a plain
      // reload would be answered from cache with the very page we are replacing.
      const url = new URL(location.href);
      url.searchParams.set("_", Date.now());
      location.replace(url.toString());
    }

    // Far enough that the page clears the viewport whatever its size.
    const OFF_TOP = "translateY(calc(-50vh - 50% - 4vh))";
    const OFF_BOTTOM = "translateY(calc(50vh + 50% + 4vh))";
    const HOME = "translateY(0)";

    /* --- the loop --- */

    async function typeDocument() {
      const total = chars.length;
      for (let i = 0; i < total; i++) {
        const entry = chars[i];
        const speed = curveAt(total > 1 ? i / (total - 1) : 1);

        placeCursor(i);
        await wait(delayFor(entry.c, speed));
        reveal(entry);
        pokeCursor();

        if (entry.endOfParagraph && i < total - 1) {
          placeCursor(i + 1);
          await wait(T.paragraphPause * (scalePauses() ? speed : 1));
        }
      }
      placeCursor(total);
    }

    /* --- how one page gives way to the next ---

       enter() reveals a freshly built (still blank) page; exit() takes the
       finished one away. Both are no-ops for "clear", where the text simply
       stops being visible and the page itself never moves. */

    const MODE = cfg.transition;
    const TM = cfg.timing;

    /* --- "tear" ---

       Two copies of the finished page, each clipped to one side of a jagged
       line, take its place. Each half is a chain of strips hinged edge to
       edge, each turned a little further than the one before, so the half
       bends into a curl rather than tilting flat. The outermost strip is
       where a hand would hold the page and stays flat; the curl is greatest
       at the rip. Under 90 degrees in total, so no strip shows its back. */

    // Read at every tear, so a tuner can change it on a running page.
    function tearShape() {
      const strips = Math.max(1, Math.min(8, Math.round(cfg.tear.strips) || 1));
      // Kept under 90 degrees in total, so no strip ever shows its back.
      const curl = strips > 1 ? Math.min(cfg.tear.curl, 85 / (strips - 1)) : 0;
      return { strips, curl };
    }

    function tearSheet() {
      const { strips: TEAR_STRIPS, curl: TEAR_CURL } = tearShape();
      const stageBox = mount.getBoundingClientRect();
      const box = sheet.getBoundingClientRect();
      const w = box.width, h = box.height;

      // The rip: wanders a little either side of the middle, with a short
      // zigzag on top of the wander for torn fibres.
      const n = 30, pts = [];
      let drift = (Math.random() - 0.5) * 0.04;
      for (let i = 0; i <= n; i++) {
        drift = Math.max(-0.04, Math.min(0.04, drift + (Math.random() - 0.5) * 0.022));
        const zig = (i % 2 ? 1 : -1) * (0.002 + Math.random() * 0.008);
        pts.push([w * (0.5 + drift + zig), h * i / n]);
      }
      const xs = pts.map(p => p[0]);
      const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
      const poly = list => "polygon(" + list.map(p => p[0].toFixed(1) + "px " + p[1].toFixed(1) + "px").join(",") + ")";
      const clip = {
        left: poly([[0, 0]].concat(pts, [[0, h]])),
        right: poly([[w, 0], [w, h]].concat(pts.slice().reverse()))
      };
      const footX = pts[n][0];

      const template = sheet.cloneNode(true);
      template.removeAttribute("style");
      template.querySelectorAll(".tp-cursor").forEach(c => c.remove());

      const root = document.createElement("div");
      root.className = "tp-tear";
      root.style.cssText =
        "left:" + (box.left - stageBox.left) + "px;top:" + (box.top - stageBox.top) + "px;" +
        "width:" + w + "px;height:" + h + "px;perspective:" + Math.round(h * 2.4) + "px;" +
        "--tp-tear-dur:" + TM.tearDuration + "ms;--tp-tear-ease:" + TM.tearEasing;

      for (const side of ["left", "right"]) {
        const sign = side === "left" ? -1 : 1;
        const extent = side === "left" ? maxX : w - minX;
        const sw = extent / TEAR_STRIPS;

        const half = document.createElement("div");
        half.className = "tp-tear-half";
        half.style.cssText =
          "transform-origin:" + footX + "px " + h + "px;" +
          "--tp-dx:" + (sign * w * 0.14) + "px;--tp-rz:" + (sign * 10) + "deg;--tp-fall:" + (h * 0.5) + "px";

        let parent = half;
        for (let k = 0; k < TEAR_STRIPS; k++) {
          const x0 = side === "left" ? k * sw : w - (k + 1) * sw;    // page x of this strip
          const strip = document.createElement("div");
          strip.className = "tp-tear-strip";
          strip.style.cssText =
            "left:" + (k === 0 ? x0 : (side === "left" ? sw : -sw)) + "px;width:" + sw + "px;" +
            "transform-origin:" + side + " center;" +
            // Left curls away from the viewer, right towards.
            "--tp-curl:" + (k === 0 ? 0 : -sign * TEAR_CURL) + "deg";

          const face = document.createElement("div");
          face.className = "tp-tear-face";
          // Reach a pixel under the next strip, so no hairline shows at
          // the hinge.
          face.style[side === "left" ? "right" : "left"] = "-1px";
          const copy = template.cloneNode(true);
          copy.style.left = -x0 + "px";
          copy.style.clipPath = clip[side];
          // Shading lives inside the copy, so the rip clips it too. A
          // gradient into the next strip's shade keeps the curl smooth
          // rather than faceted.
          const shade = document.createElement("div");
          shade.className = "tp-tear-shade";
          const tone = side === "left" ? [0, 0, 0, 0.075] : [255, 255, 255, 0.04];
          const rgba = j => "rgba(" + tone.slice(0, 3).join(",") + "," + (j * tone[3]).toFixed(3) + ")";
          // Covering the pixel of overlap at the hinge too.
          shade.style.left = (side === "left" ? x0 : x0 - 1) + "px";
          shade.style.width = (sw + 1) + "px";
          shade.style.setProperty("--tp-shade",
            "linear-gradient(to " + (side === "left" ? "right" : "left") + "," + rgba(k) + "," + rgba(k + 1) + ")");
          copy.appendChild(shade);
          face.appendChild(copy);
          strip.appendChild(face);
          parent.appendChild(strip);
          parent = strip;
        }
        root.appendChild(half);
      }

      root.dataset.strips = TEAR_STRIPS;
      mount.appendChild(root);
      return root;
    }

    // Frame rate from now until the returned function is called.
    function watchFrames() {
      const start = performance.now();
      let n = 0, last = start, worst = 0, on = true;
      const tick = t => {
        if (!on) return;
        n++;
        worst = Math.max(worst, t - last);
        last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return () => {
        on = false;
        const ms = performance.now() - start;
        return { fps: n / (ms / 1000), worst: worst };
      };
    }

    // To the player's log file when there is one (log.js), else the console.
    function report(line) {
      if (typeof TypingPageLog !== "undefined") TypingPageLog.info(line);
      else console.log("[typing-page] " + line);
    }

    async function enter() {
      if (MODE === "eject" || MODE === "tear") {
        snapTo("transform", OFF_BOTTOM);
        sheet.style.opacity = "";             // hidden while its halves fell away
        await nextFrame();
        await animateTo("transform", HOME, TM.feedDuration, TM.feedEasing);
      } else if (MODE === "fade") {
        snapTo("opacity", "0");
        await nextFrame();
        await animateTo("opacity", "1", TM.fadeInDuration, TM.fadeEasing);
      }
    }

    async function exit() {
      if (MODE === "tear") {
        // Built paused, and started only once it has been drawn. Building
        // the copies can take a slow player a good part of a second, and an
        // animation's clock starts when it is created: started at once, it
        // would be nearly over by the time the first frame reached the
        // screen.
        const t0 = performance.now();
        const torn = tearSheet();
        // Not visibility: typed characters set their own visibility, and
        // would show through.
        snapTo("opacity", "0");
        try {
          await nextFrame();
          await nextFrame();
          const ready = performance.now() - t0;
          const frames = watchFrames();
          torn.classList.add("tp-tear-run");
          await wait(TM.tearDuration);
          const f = frames(), n = Number(torn.dataset.strips);
          report("tear: drawn " + Math.round(ready) + " ms after the page finished; " +
                 f.fps.toFixed(1) + " fps, worst frame " + Math.round(f.worst) + " ms (" +
                 n + " strip" + (n === 1 ? "" : "s") + " per half)");
        } finally {
          torn.remove();
        }
        await wait(TM.gapAfterTear);
      } else if (MODE === "eject") {
        await animateTo("transform", OFF_TOP, TM.ejectDuration, TM.ejectEasing);
        await wait(TM.gapAfterEject);
      } else if (MODE === "fade") {
        await animateTo("opacity", "0", TM.fadeOutDuration, TM.fadeEasing);
        await wait(TM.gapAfterFade);
      } else {
        clearDocument();
        await wait(TM.clearPause);
      }
    }

    async function loop() {
      let docs = cfg.documents || [];
      let sinceReload = Date.now();
      let probeAgainAt = 0;
      let index = 0;
      let carry = null;           // the rest of a document that overflowed

      // New documents from setDocuments() start from the top, at the next
      // page boundary, even part-way through a multi-page document.
      const takePending = () => {
        if (!pendingDocs) return;
        docs = pendingDocs;
        pendingDocs = null;
        index = 0;
        carry = null;
      };

      // Start the first page off-stage, so it arrives the same way every
      // later page does instead of flashing into view fully formed.
      if (MODE === "eject" || MODE === "tear") snapTo("transform", OFF_BOTTOM);
      else if (MODE === "fade") snapTo("opacity", "0");
      await wait(TM.startDelay);

      // Pagination measures the text, so the font has to be the real one.
      if (document.fonts && document.fonts.ready) { await document.fonts.ready; alive(); }

      for (;;) {
        takePending();
        while (!docs.length) {
          await new Promise(r => { wakeLoop = r; });
          wakeLoop = null;
          alive();
          takePending();
        }

        carry = carry
          ? buildDocument(carry.paragraphs, carry.continued)
          : buildDocument(toParagraphs(docs[index % docs.length]), false);

        await enter();
        await typeDocument();
        await wait(TM.holdAfterComplete);
        await exit();

        if (carry) continue;      // same document, next page

        // Document boundary: the only safe moment to reload.
        if (reloadAfter && Date.now() - sinceReload >= reloadAfter && Date.now() >= probeAgainAt) {
          if (!RL.probe) {
            doReload();
            return;
          }
          const res = await probe();
          alive();                        // a stop() during the probe wins

          if (!res) {
            // Unreachable. A stale page beats a dead one: keep typing, and back
            // off rather than probing at every page boundary through an outage.
            probeAgainAt = Date.now() + RL.retryMinutes * 60e3;
          } else if (RL.onlyIfChanged && loadedVersion && versionOf(res) === loadedVersion) {
            // Reachable but byte-identical. Reloading would only risk a blank
            // frame for nothing, so wait out another interval.
            sinceReload = Date.now();
          } else {
            doReload();
            return;
          }
        }

        index++;
      }
    }

    // Wrapping and the vh-based metrics change on resize.
    onResize = () => {
      if (CUR.style !== "bar") set("--tp-cursor-w", measureCharWidth() + "px");
      placeCursor(cursorIndex);
    };
    window.addEventListener("resize", onResize);

    loop().catch(err => { if (err !== CANCELLED) throw err; });

    return cfg;
  }

  return { start, stop, setDocuments, merge, DEFAULTS };
})();
