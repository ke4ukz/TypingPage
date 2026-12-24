' autorun.brs — Typing Page bootstrap for BrightSign (XT1144, OS 8/9).
'
' Creates a full-screen roHtmlWidget and loads index.html from the SD card.
' Everything else lives in the page's JavaScript.
'
' Run ./publish.sh, then copy the contents of Publish/ to the root of the
' SD card. To show the diagnostic page instead, point PageUrl() at test.html.

' ---- Settings -------------------------------------------------------------

' Page to load. "file:/SD:/..." is the SD card root.
Function PageUrl() As String
    return "file:/SD:/index.html"
End Function

' Content orientation inside the widget:
'   "identity" landscape (no rotation)
'   "rot90"    portrait, rotated 90 degrees clockwise
'   "rot270"   portrait, rotated 90 degrees counter-clockwise
' Use identity if the wall controller (or the displays themselves) handle
' rotation; use rot90/rot270 if the player must rotate its own output.
Function ContentTransform() As String
    return "identity"
End Function

' Chromium remote inspector, for development only. When true, the page can
' be inspected from a desktop Chrome at chrome://inspect -> <player-ip>:2999.
' The first boot with this on writes a registry key and reboots once.
' Turn off for production: the console keeps logging into memory.
Function InspectorEnabled() As Boolean
    return true
End Function

' Diagnostic Web Server: the player's built-in status page at
' http://<player-ip>/, user name "admin". Factory default: on, port 80,
' password = the player's serial number.
'   invalid                              leave the player's DWS settings alone
'   { port: 0 }                          turn the DWS off
'   { port: "default", open: "secret" }  on, port 80, password "secret"
'   { port: "default", open: "" }        on, no password
' The player keeps these settings itself. They are applied only when they
' differ from what this script last applied, and the player may reboot
' once to take them up. Going back to invalid leaves the last settings in
' place; to undo { port: 0 }, set { port: "default", ... } explicitly.
Function DwsSettings() As Dynamic
    return invalid
End Function

' ---- Main -----------------------------------------------------------------

Sub Main()
    port = CreateObject("roMessagePort")

    if InspectorEnabled() then EnsureInspectorRegistry()
    EnsureDws()

    mode = CreateObject("roVideoMode")
    w = mode.GetResX()
    h = mode.GetResY()
    vmode = mode.GetMode()
    print "=== TP: graphics plane "; w; " x "; h; ", mode "; vmode

    rect = CreateObject("roRectangle", 0, 0, w, h)

    config = {
        ' The page shows the video mode it was given, for diagnostics.
        url: PageUrl() + "?videomode=" + vmode,
        port: port,
        transform: ContentTransform(),
        mouse_enabled: false,
        scrollbar_enabled: false,
        javascript_enabled: true,
        ' Node.js gives the page fs access to the SD card and USB drives.
        nodejs_enabled: true,
        brightsign_js_objects_enabled: true,
        ' Lets file:// pages read other local files (USB text, config).
        security_params: { websecurity: false }
    }
    if InspectorEnabled() then
        config.inspector_server = { port: 2999 }
    end if

    html = CreateObject("roHtmlWidget", rect, config)
    html.Show()

    ' The widget only lives as long as this script does, so stay in an
    ' event loop forever.
    while true
        ev = wait(0, port)
        if type(ev) = "roHtmlWidgetEvent" then
            data = ev.GetData()
            if type(data) = "roAssociativeArray" and data.reason <> invalid then
                if data.reason = "load-error" then
                    print "=== TP: load error: "; data.message; " ("; data.uri; ")"
                else
                    print "=== TP: "; data.reason
                end if
            end if
        else
            print "=== TP: event "; type(ev)
        end if
    end while
End Sub

' Applies DwsSettings() when they differ from what was applied last time,
' recorded in this script's own registry section. Without that record a
' setting that needs a reboot would reboot the player on every boot.
Sub EnsureDws()
    want = DwsSettings()
    if want = invalid then return

    wantJson = FormatJson(want, 0)
    reg = CreateObject("roRegistrySection", "typingpage")
    if reg.Read("dws") = wantJson then return

    nc = CreateObject("roNetworkConfiguration", 0)
    if nc = invalid then
        print "=== TP: DWS: no network configuration object"
        return
    end if

    rebootNeeded = nc.SetupDWS(want)
    failure = nc.GetFailureReason()
    if not rebootNeeded and failure <> "" then
        ' Not recorded, so it is tried again next boot.
        print "=== TP: DWS settings failed: "; failure
        return
    end if

    reg.Write("dws", wantJson)
    reg.Flush()
    print "=== TP: DWS settings applied"
    if rebootNeeded then
        print "=== TP: DWS change needs a restart, rebooting"
        RebootSystem()
    end if
End Sub

' Since OS 8.5.31 the inspector also needs html/enable_web_inspector=1,
' which takes effect only after a reboot.
Sub EnsureInspectorRegistry()
    reg = CreateObject("roRegistrySection", "html")
    if reg.Read("enable_web_inspector") <> "1" then
        print "=== TP: enabling web inspector, rebooting"
        reg.Write("enable_web_inspector", "1")
        reg.Flush()
        RebootSystem()
    end if
End Sub
