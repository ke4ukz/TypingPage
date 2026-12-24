/* =============================================================================
   usb.js — text and settings from a USB drive (BrightSign players).

   Two files are looked for in the root of any USB drive:

     typingpage.txt          the text to type (usb.fileName)
     typingpage-config.js    settings (usb.configFileName)

   Either one is copied to the player's SD card (usb.storeDir) and used from
   there, so the drive can be removed straight away and the new text or
   settings survive a restart. Saving is atomic: a power cut mid-copy leaves
   the previous copy intact.

   Every step shows a notice, so whoever is standing at the sign can see what
   happened: drive connected (and, if neither file is on it, what is),
   text or settings loaded / unchanged / rejected, drive removed. With no one
   touching the player there are no messages.

   Needs Node.js in the page (roHtmlWidget nodejs_enabled: true). In an
   ordinary browser this module is inert.

   TEXT FILE
     Each line is a paragraph; blank lines are ignored, so text pasted from a
     word processor (one line per paragraph) and text typed with blank lines
     between paragraphs both come out right. A line of three or more dashes
     (---) starts a new document. UTF-8, UTF-16 ("Unicode") and ANSI
     (Windows-1252) are all understood.

   CONFIG FILE
     Either a copy of config.js (`const CONFIG = { ... };`, which is what the
     demo's Copy button gives), or a bare { ... } object. It only needs the
     settings that should change: it is laid over the SD card's config.js.
     A file with a mistake in it is reported and ignored.

   API
     TypingPageUsb.scan(opts, handlers, atStart)
       Looks at the drives once. handlers.onText(documents) and
       handlers.onConfig(configObject) are called with anything new.
     TypingPageUsb.storedText(opts)    -> documents from the SD copy, or null
     TypingPageUsb.storedConfig(opts)  -> config object from the SD copy, or null
     TypingPageUsb.parse(text)         -> documents
     TypingPageUsb.evalConfig(text)    -> config object (throws on a mistake)
     TypingPageUsb.available
   ============================================================================= */

const TypingPageUsb = (function () {
  "use strict";

  let fs = null;
  try { if (typeof require === "function") fs = require("fs"); } catch (e) { fs = null; }

  // Where the player mounts its drives. Only overridden by tests.
  let STORAGE = "/storage";

  /* ---------- feedback ---------- */

  function say(opts, key, message, level, seconds) {
    const s = seconds || opts.noticeSeconds;
    if (opts.notice && typeof TypingPageNotice !== "undefined") {
      TypingPageNotice.show(message, s, key, level);
    } else if (typeof TypingPageLog !== "undefined") {
      TypingPageLog[level === "error" || level === "warn" ? level : "info"]("[usb] " + message);
    } else {
      console.log("[usb] " + message);
    }
  }

  const describeError = e => (e && (e.code || e.message)) || String(e);

  /* ---------- text ---------- */

  function decode(bytes) {
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);   // strips a UTF-8 BOM
    } catch (e) {
      return new TextDecoder("windows-1252").decode(bytes);
    }
  }

  const normalize = text => String(text).replace(/^﻿/, "").replace(/\r\n?/g, "\n");

  function parse(text) {
    return normalize(text)
      .split(/^[ \t]*-{3,}[ \t]*$/m)
      .map(block => block.split("\n").map(line => line.trim()).filter(Boolean))
      .filter(paragraphs => paragraphs.length);
  }

  function evalConfig(text) {
    const src = normalize(text);
    const body = /^\s*\{/.test(src)
      ? "return (" + src + "\n);"
      : src + "\n;return typeof CONFIG === 'undefined' ? undefined : CONFIG;";
    const value = new Function(body)();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("it does not define CONFIG");
    }
    return value;
  }

  /* ---------- files ---------- */

  function drives() {
    try {
      return fs.readdirSync(STORAGE).filter(n => /^usb\d*$/i.test(n)).sort().map(n => STORAGE + "/" + n);
    } catch (e) {
      return [];
    }
  }

  // Case ignored. Also accepts name.txt / name.js doubled, which is what
  // Windows makes when extensions are hidden and someone types one anyway.
  // Matching exactly skips macOS "._name" metadata files.
  function match(names, fileName) {
    const want = fileName.toLowerCase();
    const ext = (want.match(/\.[^.]+$/) || [""])[0];
    return names.find(n => n.toLowerCase() === want) ||
           names.find(n => n.toLowerCase() === want + ext) || null;
  }

  // What is on a drive, for the "nothing found" message.
  function visible(names) {
    return names.filter(n => !/^\./.test(n) && !/^(System Volume Information|\$RECYCLE\.BIN)$/i.test(n));
  }

  const readText = file => decode(fs.readFileSync(file));

  function writeAtomic(file, text) {
    const tmp = file + ".tmp";
    const fd = fs.openSync(tmp, "w");
    try {
      fs.writeSync(fd, text);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  }

  const storeText = opts => opts.storeDir + "/" + opts.fileName;
  const storeConfig = opts => opts.storeDir + "/" + opts.configFileName;

  function readOr(file, fallback) {
    try { return normalize(readText(file)); } catch (e) { return fallback; }
  }

  /* ---------- handling one file ---------- */

  // `immediate`: nothing is mid-page (power-up, or settings that restart the
  // page arrived in the same scan), so the text starts straight away.
  function takeText(opts, file, handlers, immediate) {
    const name = file.split("/").pop();
    let text;
    try { text = normalize(readText(file)); }
    catch (e) { say(opts, "usb-text", "Could not read " + name + " (" + describeError(e) + ").", "error"); return; }

    const docs = parse(text);
    if (!docs.length) {
      say(opts, "usb-text", name + " is empty. Keeping the current text.", "warn");
      return;
    }
    if (readOr(storeText(opts), null) === text) {
      say(opts, "usb-text", "The text on the drive is already playing.");
      return;
    }
    const pages = docs.length === 1 ? "1 document" : docs.length + " documents";
    try {
      writeAtomic(storeText(opts), text);
      say(opts, "usb-text", "New text loaded (" + pages + ")" +
          (immediate ? "." : ". It starts after the current page."));
    } catch (e) {
      say(opts, "usb-text", "New text loaded (" + pages + "), but it could not be saved to the SD card (" +
          describeError(e) + "). It will be lost on restart.", "error");
    }
    handlers.onText(docs);
  }

  // Returns true when new settings were handed over.
  function takeConfig(opts, file, handlers) {
    const name = file.split("/").pop();
    let text, cfg;
    try { text = normalize(readText(file)); }
    catch (e) { say(opts, "usb-config", "Could not read " + name + " (" + describeError(e) + ").", "error"); return false; }

    try { cfg = evalConfig(text); }
    catch (e) {
      say(opts, "usb-config", name + " has a mistake in it, so it was not used:\n" + e.message, "error", 30);
      return false;
    }
    if (readOr(storeConfig(opts), null) === text) {
      say(opts, "usb-config", "The settings on the drive are already in use.");
      return false;
    }
    try {
      writeAtomic(storeConfig(opts), text);
      say(opts, "usb-config", "New settings loaded from " + name + ".");
    } catch (e) {
      say(opts, "usb-config", "New settings loaded, but they could not be saved to the SD card (" +
          describeError(e) + "). They will be lost on restart.", "error");
    }
    handlers.onConfig(cfg);
    return true;
  }

  /* ---------- the scan ---------- */

  // drive path -> { text: stamp, config: stamp }. A file is handled again
  // only when its size or time changes, and everything is forgotten when the
  // drive goes away, so plugging the same drive back in is reported again.
  const known = new Map();

  // How long a new drive gets to show its files before "nothing found".
  // Tests set opts.settleSeconds to 0.
  const settleMs = opts => (opts.settleSeconds === undefined ? 4 : opts.settleSeconds) * 1000;

  function stampOf(file) {
    try { const s = fs.statSync(file); return s.size + "|" + s.mtimeMs; } catch (e) { return null; }
  }

  function scan(opts, handlers, atStart) {
    if (!fs || !opts.enabled) return;
    const now = drives();

    for (const d of Array.from(known.keys())) {
      if (now.indexOf(d) < 0) {
        known.delete(d);
        say(opts, "usb-drive", "USB drive removed.", "info", Math.min(opts.noticeSeconds, 5));
      }
    }

    for (const d of now) {
      let names;
      try { names = fs.readdirSync(d); }
      catch (e) { continue; }                 // still mounting: next poll

      const isNew = !known.has(d);
      const seen = known.get(d) || { since: Date.now(), warned: false };
      known.set(d, seen);

      const textName = match(names, opts.fileName);
      const cfgName = match(names, opts.configFileName);

      // A freshly mounted drive can list its files incompletely for a
      // moment, so "nothing here" waits until the drive has been in for
      // SETTLE_MS, and is taken back if a file turns up after all.
      if (isNew) say(opts, "usb-drive", "USB drive connected.");
      if (textName || cfgName) {
        if (seen.warned) {
          seen.warned = false;
          say(opts, "usb-drive", "USB drive connected.");
        }
      } else if (!seen.warned && Date.now() - seen.since >= settleMs(opts)) {
        seen.warned = true;
        const files = visible(names);
        say(opts, "usb-drive", "USB drive connected, but it has no " + opts.fileName + " or " +
            opts.configFileName + " in its top folder.\n" +
            (files.length ? "Found: " + files.slice(0, 8).join(", ") + (files.length > 8 ? ", …" : "")
                          : "The drive is empty."),
            "warn", Math.max(opts.noticeSeconds, 15));
      }

      // Settings first, so new text lands on the new layout.
      let restarted = false;
      if (cfgName) {
        const file = d + "/" + cfgName, st = stampOf(file);
        if (st && st !== seen.config) { seen.config = st; restarted = takeConfig(opts, file, handlers); }
      }
      if (textName) {
        const file = d + "/" + textName, st = stampOf(file);
        if (st && st !== seen.text) { seen.text = st; takeText(opts, file, handlers, atStart || restarted); }
      }
    }
  }

  /* ---------- the copies on the SD card ---------- */

  function storedText(opts) {
    if (!fs || !opts.enabled) return null;
    const text = readOr(storeText(opts), null);
    const docs = text === null ? [] : parse(text);
    return docs.length ? docs : null;
  }

  function storedConfig(opts) {
    if (!fs || !opts.enabled) return null;
    const text = readOr(storeConfig(opts), null);
    if (text === null) return null;
    try { return evalConfig(text); }
    catch (e) {
      say(opts, "usb-config", "The saved settings (" + storeConfig(opts) + ") have a mistake in them " +
          "and were ignored:\n" + e.message, "error", 30);
      return null;
    }
  }

  return {
    scan, storedText, storedConfig, parse, evalConfig,
    available: !!fs,
    _setStorageRoot: dir => { STORAGE = dir; }
  };
})();
