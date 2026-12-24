/* =============================================================================
   network-info.js — show the player's network address on screen whenever it
   changes, so a technician can plug in a laptop and find the player.

   Needs Node.js in the page (roHtmlWidget nodejs_enabled: true); inert in an
   ordinary browser.

   A laptop cabled straight to the player usually runs no DHCP server, so the
   player gets no IPv4 address at all. The link still comes up, though, and
   the player still has an IPv6 link-local address (fe80::...) and a .local
   name, which most laptops can reach directly. Those are shown whenever a
   cable has a link but no IPv4 address.

   SETTINGS
     options.ethernet sets the Ethernet port's addressing through BrightSign's
     @brightsign/networkconfiguration module:
       null                                   leave the player's settings alone
       { mode: "dhcp" }
       { mode: "static", address, netmask, gateway, dns: [...] }
     The player keeps these settings itself, across reboots, so they are only
     applied when they differ from what it already has. Removing the block
     afterwards does NOT undo a static address: set mode "dhcp" for that.

     options.hostName sets the player's host name (and so its .local name)
     through @brightsign/hostconfiguration, on the same terms: null leaves it
     alone, and it is only applied when it differs.

   API
     TypingPageNetwork.watch(options)     options, or a function returning the
                                          current options (read on every poll)
     TypingPageNetwork.configure(ethernet) -> Promise of a result message
     TypingPageNetwork.configureHost(name) -> Promise of a result message
     TypingPageNetwork.snapshot()   -> [{ iface, label, link, ipv4: [], linkLocal: [] }]
   ============================================================================= */

const TypingPageNetwork = (function () {
  "use strict";

  let os = null, fs = null;
  try {
    if (typeof require === "function") { os = require("os"); fs = require("fs"); }
  } catch (e) { os = null; }

  function label(iface) {
    if (/^eth/i.test(iface)) return "Ethernet";
    if (/^wlan/i.test(iface)) return "Wi-Fi";
    return iface;
  }

  // Linux reports whether the port has a link: "1" in carrier, or "up" in
  // operstate. Unknown (not readable) counts as up, so addresses still show.
  function hasLink(iface) {
    try { return fs.readFileSync("/sys/class/net/" + iface + "/carrier", "utf8").trim() === "1"; }
    catch (e) { /* fall through */ }
    try { return fs.readFileSync("/sys/class/net/" + iface + "/operstate", "utf8").trim() !== "down"; }
    catch (e) { return true; }
  }

  function snapshot() {
    if (!os) return [];
    const out = [];
    const all = os.networkInterfaces();
    for (const iface of Object.keys(all).sort()) {
      const addrs = all[iface].filter(a => !a.internal);
      if (!addrs.length) continue;
      const v4 = addrs.filter(a => a.family === "IPv4" || a.family === 4).map(a => a.address);
      const ll = addrs.filter(a => (a.family === "IPv6" || a.family === 6) && /^fe80:/i.test(a.address))
                      .map(a => a.address.replace(/%.*$/, ""));
      out.push({ iface, label: label(iface), link: hasLink(iface), ipv4: v4, linkLocal: ll });
    }
    return out;
  }

  // What is worth showing: IPv4 addresses, or failing that a link-local
  // address on a port that actually has a cable with a link.
  function describe(snap, opts) {
    const lines = [];
    for (const n of snap) {
      if (!n.link) continue;
      if (n.ipv4.length) {
        lines.push(n.label + ": " + n.ipv4.join(", "));
      } else if (opts.linkLocal && n.linkLocal.length && /^(eth|wlan)/i.test(n.iface)) {
        // Physical ports only: tunnels and virtual interfaces have
        // link-local addresses too, and nobody can plug a laptop into those.
        lines.push(n.label + ": no DHCP address. Link-local " + n.linkLocal[0] + "%" + n.iface);
      }
    }
    if (lines.length && opts.showHostname) {
      try {
        const h = os.hostname();
        if (h) lines.push("Name: " + (h.indexOf(".") < 0 ? h + ".local" : h));
      } catch (e) { /* no name */ }
    }
    return lines;
  }

  /* ---------- settings ---------- */

  const QUAD = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  const isQuad = s => typeof s === "string" && QUAD.test(s) && s.split(".").every(n => +n <= 255);
  const toInt = s => s.split(".").reduce((a, n) => a * 256 + +n, 0);
  const fromInt = n => [24, 16, 8, 0].map(b => (n >>> b) & 255).join(".");

  // Checks the requested settings and turns them into the module's terms.
  // Returns { list, dns } or throws an Error that says what is wrong.
  function wanted(e) {
    const dns = e.dns === undefined || e.dns === null ? [] : [].concat(e.dns);
    dns.forEach(d => { if (!isQuad(d)) throw new Error("dns entry \"" + d + "\" is not an IPv4 address"); });
    if (dns.length > 3) throw new Error("at most three dns servers");

    if (e.mode === "dhcp") return { list: [], dns: dns };
    if (e.mode !== "static") throw new Error("mode must be \"dhcp\" or \"static\"");

    if (!isQuad(e.address)) throw new Error("address \"" + e.address + "\" is not an IPv4 address");
    if (!isQuad(e.netmask)) throw new Error("netmask \"" + e.netmask + "\" is not like 255.255.255.0");
    if (e.gateway && !isQuad(e.gateway)) throw new Error("gateway \"" + e.gateway + "\" is not an IPv4 address");

    const ip = {
      family: "IPv4",
      address: e.address,
      netmask: e.netmask,
      broadcast: fromInt((toInt(e.address) | ~toInt(e.netmask)) >>> 0)
    };
    if (e.gateway) ip.gateway = e.gateway;      // none for a bare laptop link
    return { list: [ip], dns: dns };
  }

  function sameIp(a, b) {
    return (a.address || "") === (b.address || "") && (a.netmask || "") === (b.netmask || "") &&
           (a.gateway || "") === (b.gateway || "");
  }

  function unchanged(cur, want) {
    const have = cur.ipAddressList || [];
    const dns = cur.dnsServerList || [];
    return have.length === want.list.length && have.every((ip, i) => sameIp(ip, want.list[i])) &&
           dns.length === want.dns.length && dns.every((d, i) => d === want.dns[i]);
  }

  function say(message, seconds, level) {
    if (typeof TypingPageNotice !== "undefined") TypingPageNotice.show(message, seconds, "network-settings", level);
    else console.log("[network] " + message);
  }

  async function configure(ethernet) {
    if (!ethernet || typeof require !== "function") return null;
    let want, NetworkConfig;
    try { want = wanted(ethernet); }
    catch (e) { say("Network settings not applied: " + e.message, 30, "error"); return e.message; }
    try { NetworkConfig = require("@brightsign/networkconfiguration"); }
    catch (e) { return null; }   // not a BrightSign player

    try {
      const nc = new NetworkConfig("eth0");
      const cur = await nc.getConfig();
      if (unchanged(cur, want)) return "unchanged";

      // applyConfig replaces the whole configuration, so start from what the
      // player has and change only addressing.
      cur.ipAddressList = want.list;
      cur.dnsServerList = want.dns;
      await nc.applyConfig(cur);

      const msg = want.list.length
        ? "Ethernet set to static " + want.list[0].address + " / " + want.list[0].netmask +
          (want.list[0].gateway ? ", gateway " + want.list[0].gateway : "")
        : "Ethernet set to DHCP";
      say(msg, 15);
      return msg;
    } catch (e) {
      say("Could not apply network settings: " + (e && e.message ? e.message : e), 30, "error");
      return String(e);
    }
  }

  // Letters, digits and hyphens, not starting or ending with a hyphen
  // (RFC 1123), at most 63 characters: a name every network will accept.
  const HOSTNAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i;

  async function configureHost(name) {
    if (name === null || name === undefined || typeof require !== "function") return null;
    if (typeof name !== "string" || !HOSTNAME.test(name)) {
      const why = "host name \"" + name + "\" may only use letters, digits and hyphens (not first or last), " +
                  "up to 63 characters";
      say("Network settings not applied: " + why, 30, "error");
      return why;
    }
    let HostConfig;
    try { HostConfig = require("@brightsign/hostconfiguration"); }
    catch (e) { return null; }   // not a BrightSign player

    try {
      const hc = new HostConfig();
      const cur = await hc.getConfig();
      if ((cur.hostName || "").toLowerCase() === name.toLowerCase()) return "unchanged";
      // applyConfig replaces the whole host configuration (proxy, time
      // server, ...), so change only the name in what the player has.
      cur.hostName = name;
      await hc.applyConfig(cur);
      const msg = "Host name set to " + name + " (" + name + ".local)";
      say(msg, 15);
      return msg;
    } catch (e) {
      say("Could not set the host name: " + (e && e.message ? e.message : JSON.stringify(e)), 30, "error");
      return String(e);
    }
  }

  /* ---------- watching ---------- */

  function watch(options) {
    if (!os) return;
    const current = typeof options === "function" ? options : () => options;
    let last = "";
    const poll = () => {
      const opts = current();
      if (!opts || !opts.show) { last = ""; return; }
      let lines;
      try { lines = describe(snapshot(), opts); } catch (e) { return; }
      const now = lines.join("\n");
      if (now === last) return;
      const had = last;
      last = now;
      if (typeof TypingPageNotice === "undefined") { console.log("[network] " + (now || "disconnected")); return; }
      if (now) TypingPageNotice.show("Network\n" + now, opts.seconds, "network");
      else if (had) TypingPageNotice.show("Network disconnected", Math.min(opts.seconds, 8), "network");
    };
    poll();
    const first = current();
    setInterval(poll, Math.max(1, (first && first.pollSeconds) || 3) * 1000);
  }

  return { watch, configure, configureHost, snapshot, available: !!os, _wanted: wanted };
})();
