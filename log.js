/* =============================================================================
   log.js — a log file on the player's SD card.

   Lines are buffered and written out every `flushSeconds`, and at once for a
   warning or an error, so a crash or a pulled power cord loses at most a few
   seconds of routine messages and never the error that explains it. When the
   file passes `maxKB` it is renamed to <file>.1 (replacing any older one) and
   a new file is started, so the card can never fill up.

   Every line also goes to the console, so the remote inspector shows the same
   thing. In an ordinary browser there is no file, only the console.

   API
     TypingPageLog.configure({ enabled, file, flushSeconds, maxKB })
     TypingPageLog.info(msg) / .warn(msg) / .error(msg)
     TypingPageLog.flush()
   ============================================================================= */

const TypingPageLog = (function () {
  "use strict";

  let fs = null;
  try { if (typeof require === "function") fs = require("fs"); } catch (e) { fs = null; }

  const opts = { enabled: true, file: "/storage/sd/typingpage.log", flushSeconds: 10, maxKB: 1024 };
  let buffer = [];
  let timer = null;

  const pad = (n, w) => String(n).padStart(w || 2, "0");
  function stamp() {
    const d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " +
           pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) + "." +
           pad(d.getMilliseconds(), 3);
  }

  function rotate() {
    let size = 0;
    try { size = fs.statSync(opts.file).size; } catch (e) { return; }
    if (size < opts.maxKB * 1024) return;
    try { fs.unlinkSync(opts.file + ".1"); } catch (e) { /* none yet */ }
    fs.renameSync(opts.file, opts.file + ".1");
  }

  function flush() {
    if (!buffer.length || !fs || !opts.enabled) return;
    const data = buffer.join("\n") + "\n";
    buffer = [];
    try {
      rotate();
      const fd = fs.openSync(opts.file, "a");
      try {
        fs.writeSync(fd, data);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch (e) {
      console.error("[log] could not write " + opts.file + ": " + (e.code || e.message));
    }
  }

  function write(level, msg) {
    const line = stamp() + " " + level.toUpperCase().padEnd(5) + " " + String(msg).replace(/\n/g, " | ");
    (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
    if (!fs || !opts.enabled) return;
    buffer.push(line);
    if (buffer.length > 2000) buffer.splice(0, buffer.length - 2000);   // writes failing: cap memory
    if (level !== "info") flush();
  }

  function configure(o) {
    Object.assign(opts, o || {});
    clearInterval(timer);
    timer = null;
    if (fs && opts.enabled) timer = setInterval(flush, Math.max(1, opts.flushSeconds) * 1000);
  }

  // Script errors anywhere in the page end up in the file too.
  if (typeof window !== "undefined") {
    window.addEventListener("error", e => {
      write("error", "script error: " + e.message + " at " + (e.filename || "?") + ":" + (e.lineno || "?"));
    });
    window.addEventListener("unhandledrejection", e => {
      const r = e.reason;
      write("error", "unhandled rejection: " + (r && r.stack ? r.stack : r));
    });
    window.addEventListener("pagehide", flush);
  }

  configure();

  return {
    configure,
    flush,
    info: m => write("info", m),
    warn: m => write("warn", m),
    error: m => write("error", m)
  };
})();
