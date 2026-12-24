/* =============================================================================
   notice.js — brief on-screen messages over the typing page, for the people
   looking after a sign (a USB drive was read, the network address changed).

   API
     TypingPageNotice.show(message, seconds, key, level)
       Shows message for `seconds`. Messages stack upwards from the bottom of
       the screen. A message with the same `key` as one still showing replaces
       it instead of stacking (so a flapping network shows one line, not ten).
       Every message is also written to the log (log.js) at `level`: "info"
       (default), "warn" or "error".
   ============================================================================= */

const TypingPageNotice = (function () {
  "use strict";

  let box = null;
  const live = new Map();     // key -> { el, timer }

  function ensureBox() {
    if (box) return box;
    const style = document.createElement("style");
    style.textContent =
      ".tp-notices{position:fixed;left:50%;bottom:4vmin;transform:translateX(-50%);z-index:10;" +
      "display:flex;flex-direction:column;align-items:center;gap:1vmin;max-width:86vw;pointer-events:none}" +
      ".tp-notice{position:relative;overflow:hidden;padding:1.2vmin 2.4vmin 1.5vmin;border-radius:1vmin;" +
      "background:rgba(0,0,0,.8);color:#fff;" +
      "font:600 2.2vmin/1.35 system-ui,sans-serif;text-align:center;white-space:pre-line;" +
      "opacity:0;transition:opacity .5s}" +
      ".tp-notice.tp-on{opacity:1}" +
      // Time left on screen: a hairline along the bottom edge that drains
      // from right to left.
      ".tp-notice-bar{position:absolute;left:0;right:0;bottom:0;height:.35vmin;" +
      "background:rgba(255,255,255,.35);transform-origin:left center}";
    document.head.appendChild(style);
    box = document.createElement("div");
    box.className = "tp-notices";
    document.body.appendChild(box);
    return box;
  }

  function show(message, seconds, key, level) {
    const line = "[notice] " + message;
    if (typeof TypingPageLog !== "undefined") TypingPageLog[level === "error" || level === "warn" ? level : "info"](line);
    else console.log(line);
    if (typeof document === "undefined" || !document.body) return;
    ensureBox();
    key = key || Symbol();

    let entry = live.get(key);
    if (entry) {
      clearTimeout(entry.timer);
    } else {
      const el = document.createElement("div");
      el.className = "tp-notice";
      const text = document.createElement("div");
      const bar = document.createElement("div");
      bar.className = "tp-notice-bar";
      el.appendChild(text);
      el.appendChild(bar);
      box.appendChild(el);
      entry = { el: el, text: text, bar: bar, timer: 0 };
      live.set(key, entry);
      void el.offsetHeight;               // let the fade-in transition run
    }
    entry.text.textContent = message;
    entry.el.classList.add("tp-on");

    // (Re)start the countdown: snap full, then drain linearly to empty.
    const ms = Math.max(1, seconds) * 1000;
    entry.bar.style.transition = "none";
    entry.bar.style.transform = "scaleX(1)";
    void entry.bar.offsetWidth;
    entry.bar.style.transition = "transform " + ms + "ms linear";
    entry.bar.style.transform = "scaleX(0)";

    entry.timer = setTimeout(() => {
      entry.el.classList.remove("tp-on");
      entry.timer = setTimeout(() => {
        entry.el.remove();
        if (live.get(key) === entry) live.delete(key);
      }, 600);
    }, ms);
  }

  return { show };
})();
