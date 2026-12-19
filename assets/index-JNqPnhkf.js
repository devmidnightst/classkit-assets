
    (function () {
        var id = new URLSearchParams(location.search).get("id");
        var hasId = !!id && /^\d+$/.test(id);
        document.getElementById("bname").textContent = hasId ? "box #" + id : "No box selected";
        var dot = document.getElementById("dot");
        if (typeof Terminal !== "function" || typeof FitAddon === "undefined") {
            dot.className = "dot off";
            document.getElementById("reconnect").disabled = true;
            document.getElementById("term").innerHTML = '<div style="padding:24px;color:var(--text-2);font:13px/1.5 var(--font)">The terminal library did not load. Check that nothing is blocking it, then reload.</div>';
            return;
        }
        var term = new Terminal({ cursorBlink: true, fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: 13, scrollback: 5000, theme: (function () { var c = getComputedStyle(document.documentElement), v = function (n, d) { return (c.getPropertyValue(n) || "").trim() || d; }; return { background: v("--bg-2", "#0a0a0a"), foreground: v("--text", "#e0e0e0"), cursor: v("--accent", "#a855f7"), cursorAccent: v("--bg-2", "#0a0a0a"), selectionBackground: "rgba(" + v("--glow", "168, 85, 247") + ", 0.28)" }; })() });
        var fit = new FitAddon.FitAddon(); term.loadAddon(fit);
        term.open(document.getElementById("term")); try { fit.fit(); } catch (e) {}
        var ws = null, canResize = false, enc = new TextEncoder();
        // the server announces {t:"hello",resize:true} when it understands size messages;
        // until then nothing but keystrokes is sent, so an older server never sees JSON as input
        function sendSize() {
            if (canResize && ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "resize", cols: term.cols, rows: term.rows }));
        }
        function connect() {
            dot.className = "dot";
            canResize = false;
            var proto = location.protocol === "https:" ? "wss:" : "ws:";
            var sock = ws = new WebSocket(proto + "//" + location.host + "/api/boxes/term?id=" + encodeURIComponent(id));
            var opened = false;
            sock.binaryType = "arraybuffer";
            sock.onopen = function () { if (sock !== ws) return; opened = true; dot.className = "dot on"; term.focus(); };
            sock.onmessage = function (e) {
                if (sock !== ws) return;
                if (typeof e.data === "string" && e.data.charAt(0) === "{") {
                    var m = null;
                    try { m = JSON.parse(e.data); } catch (x) {}
                    if (m && m.t === "hello") { canResize = !!m.resize; sendSize(); return; }
                }
                term.write(typeof e.data === "string" ? e.data : new Uint8Array(e.data));
            };
            sock.onclose = function (e) {
                if (sock !== ws) return;
                dot.className = "dot off";
                var why = e && e.code === 4401 ? "sign in to use this box"
                    : e && e.code === 4404 ? "this box does not exist or is not yours"
                    : !opened ? "could not connect. Sign in, or check that the box still exists"
                    : "disconnected";
                term.write("\r\n\x1b[2m· " + why + ". Hit Reconnect ·\x1b[0m\r\n");
            };
            sock.onerror = function () { if (sock === ws) dot.className = "dot off"; };
        }
        term.onData(function (d) { if (ws && ws.readyState === 1) ws.send(enc.encode(d)); });
        term.onResize(sendSize);
        document.getElementById("reconnect").addEventListener("click", function () { if (!hasId) return; var old = ws; ws = null; try { old && old.close(); } catch (e) {} term.clear(); connect(); });
        window.addEventListener("resize", function () { try { fit.fit(); } catch (e) {} });
        if (hasId) connect();
        else {
            dot.className = "dot off";
            document.getElementById("reconnect").disabled = true;
            term.write("\x1b[2m· No box selected. The link is missing a box id ·\x1b[0m\r\n");
        }
    })();
    
;
document.write("<script src=\"/src/js/gd4170.js?v=271336997329\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script><script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script>");