/* =============================================================================
   app.js — what index.html runs: the typing page plus, on a BrightSign
   player, the log file, USB drive text and settings, and the network notice.

   The settings in force are config.js (on the SD card) with any settings
   from a USB drive laid over it. The text is the text from a USB drive if
   one has ever been loaded, otherwise config.js's documents.

     new text      -> takes over at the next page boundary
     new settings  -> the page restarts with them at once, so whoever loaded
                      them sees the result straight away

   In an ordinary browser only the typing page runs.

   API
     TypingPageApp.start(CONFIG, mountElement)
   ============================================================================= */

const TypingPageApp = (function () {
  "use strict";

  const D = TypingPage.DEFAULTS;
  const merge = TypingPage.merge;
  const log = TypingPageLog;

  function start(baseConfig, mount) {
    let override = null;      // settings from a USB drive
    let text = null;          // documents from a USB drive
    let running = false;

    const effective = () => merge(baseConfig, override || undefined);
    const usbOpts = () => merge(D.usb, effective().usb);
    const netOpts = () => merge(D.network, effective().network);
    const logOpts = () => merge(D.log, effective().log);

    log.configure(logOpts());
    log.info("start: " + navigator.userAgent);
    log.info("viewport " + innerWidth + "x" + innerHeight + ", " + location.href);

    const handlers = {
      onText(docs) {
        text = docs;
        log.info("text: " + docs.length + " document(s) from USB");
        if (running) TypingPage.setDocuments(docs);
      },
      onConfig(cfg) {
        const before = JSON.stringify(netOpts().ethernet);
        const nameBefore = netOpts().hostName;
        override = cfg;
        log.info("settings from USB: " + Object.keys(cfg).join(", "));
        if (!running) return;
        restart();
        if (JSON.stringify(netOpts().ethernet) !== before) TypingPageNetwork.configure(netOpts().ethernet);
        if (netOpts().hostName !== nameBefore) TypingPageNetwork.configureHost(netOpts().hostName);
      }
    };

    function restart() {
      const cfg = effective();
      if (text) cfg.documents = text;
      log.configure(logOpts());
      TypingPage.start(cfg, mount);
      running = true;
    }

    // A drive already plugged in at power-up counts, then the SD copies.
    TypingPageUsb.scan(usbOpts(), handlers, true);
    override = override || TypingPageUsb.storedConfig(usbOpts());
    text = text || TypingPageUsb.storedText(usbOpts());
    if (override) log.info("using saved USB settings: " + Object.keys(override).join(", "));
    if (text) log.info("using saved USB text: " + text.length + " document(s)");

    restart();

    TypingPageNetwork.configure(netOpts().ethernet);
    TypingPageNetwork.configureHost(netOpts().hostName);
    TypingPageNetwork.watch(netOpts);

    if (TypingPageUsb.available) {
      const every = Math.max(0.5, usbOpts().pollSeconds) * 1000;
      setInterval(() => {
        try { TypingPageUsb.scan(usbOpts(), handlers, false); }
        catch (e) { log.error("usb scan failed: " + (e && e.stack ? e.stack : e)); }
      }, every);
    }
  }

  return { start };
})();
