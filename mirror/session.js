// Attach the saved login to every same-origin API call. The cookie is httpOnly
// and is not sent from a framed page, so chat, AI, admin, music, films, code,
// VMs, and the rest would otherwise treat a signed-in user as logged out.
(function () {
    "use strict";
    if (window.__nocSessionShim) return;
    window.__nocSessionShim = true;
    function tellAdblock() {
        try {
            var on = localStorage.getItem("nocturne-adblock") !== "0";
            var sw = navigator.serviceWorker;
            if (!sw) return;
            if (sw.controller) sw.controller.postMessage({ type: "nocturne-adblock", on: on });
        } catch (e) {}
    }
    tellAdblock();
    try {
        navigator.serviceWorker && navigator.serviceWorker.addEventListener("controllerchange", tellAdblock);
    } catch (e) {}
    var KEY = "noc-session";
    var SKIP = ["/api/sync/", "/api/v1/sync/", "/api/v2/connect/", "/api/realtime/", "/api/notifications/", "/api/feed/", "/api/channel/", "/api/stream/"];

    function tok() {
        try {
            var t = localStorage.getItem(KEY) || "";
            return /^[a-f0-9]{64}$/i.test(t) ? t : "";
        } catch (e) { return ""; }
    }
    function save(t) {
        if (t && /^[a-f0-9]{64}$/i.test(t)) { try { localStorage.setItem(KEY, t); } catch (e) {} }
    }
    // Url tickets: short-lived stand-ins for the login in urls (img src, css
    // backgrounds, EventSource, websockets), so the session token itself stays
    // out of urls and logs. Minted by POST /api/auth/ticket, cached per session.
    var TKEY = "noc-url-ticket";
    var ticketBusy = false, ticketAsked = false;
    function ticket() {
        try {
            var t = tok();
            var c = JSON.parse(localStorage.getItem(TKEY) || "null");
            if (!t || !c || c.s !== t.slice(0, 12) || !/^nt_[A-Za-z0-9_-]+$/.test(c.t || "")) return "";
            return c.exp - Date.now() > 5 * 60 * 1000 ? c.t : "";
        } catch (e) { return ""; }
    }
    function ticketFresh() {
        try {
            var c = JSON.parse(localStorage.getItem(TKEY) || "null");
            return !!ticket() && c.exp - Date.now() > 30 * 60 * 1000;
        } catch (e) { return false; }
    }
    function refreshTicket() {
        var t = tok();
        if (!t || ticketBusy || !window.fetch || ticketFresh()) return;
        ticketBusy = true; ticketAsked = true;
        // window.fetch at call time: on bucket links boot.js has pointed it at the api by then
        window.fetch("/api/auth/ticket", { method: "POST", headers: { "X-Noc-Session": t }, credentials: "same-origin" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (b) {
                if (b && b.ticket && b.expiresAt) {
                    try { localStorage.setItem(TKEY, JSON.stringify({ t: b.ticket, exp: b.expiresAt, s: t.slice(0, 12) })); } catch (e) {}
                    restamp();
                }
            })
            .catch(function () {})
            .then(function () { ticketBusy = false; });
    }
    // For sockets and streams, which open right away: a ticket if there is one,
    // else the token (only before the first ticket of a fresh login arrives).
    function urlCred() { return ticket() || tok(); }
    function apiUrl(raw) {
        try {
            var u = new URL(raw, location.href);
            if (u.host !== location.host) return null;
            var p = u.protocol;
            if (p !== "https:" && p !== "http:" && p !== "wss:" && p !== "ws:") return null;
            if (u.pathname.indexOf("/api/") !== 0 && u.pathname.indexOf("/vm/") !== 0) return null;
            for (var i = 0; i < SKIP.length; i++) if (u.pathname.indexOf(SKIP[i]) === 0) return null;
            return u;
        } catch (e) { return null; }
    }
    function stampAsset(value) {
        if (typeof value !== "string" || value.indexOf("/api/") === -1 && value.indexOf("/vm/") === -1) return value;
        var t = ticket();   // no ticket yet: leave it, restamp() fixes it up when one arrives
        if (!t) return value;
        function one(raw) {
            var u = apiUrl(raw);
            if (!u || u.searchParams.has("_noc_session") || u.searchParams.has("sid")) return raw;
            u.searchParams.set("_noc_session", t);
            return /^https?:|^wss?:/i.test(raw) ? u.href : (u.pathname + u.search + u.hash);
        }
        if (/url\(/i.test(value)) {
            return value.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (_m, q, inner) {
                var n = one(inner.trim());
                var quote = q || '"';
                return "url(" + quote + n + quote + ")";
            });
        }
        return one(value);
    }
    function withToken(url, absolute) {
        var u = apiUrl(url);
        var t = urlCred();
        if (!u || !t || u.searchParams.has("_noc_session") || u.searchParams.has("sid")) return url;
        u.searchParams.set("_noc_session", t);
        return absolute ? u.href : (u.pathname + u.search + u.hash);
    }

    // The top document already sends the httpOnly cookie. Wrapping fetch and
    // XHR there is only needed inside framed app pages, which do not.
    var framed = false;
    try { framed = window.top !== window; } catch (e) { framed = true; }

    if (framed && window.fetch) {
        var origFetch = window.fetch.bind(window);
        window.fetch = function (input, init) {
            var raw = typeof input === "string" ? input : (input && input.url) || "";
            var u = apiUrl(raw);
            var next = init;
            var t = u ? tok() : "";
            if (u && t) {
                next = Object.assign({}, init || {});
                var h = new Headers((init && init.headers) || (typeof input !== "string" && input && input.headers) || {});
                if (!h.has("X-Noc-Session")) h.set("X-Noc-Session", t);
                next.headers = h;
            }
            return origFetch(input, next).then(function (res) {
                if (!u) return res;
                if (u.pathname === "/api/auth/login" || u.pathname === "/api/auth/signup") {
                    res.clone().json().then(function (b) { if (b && b.sessionToken) save(b.sessionToken); }).catch(function () {});
                } else if (u.pathname === "/api/auth/logout") {
                    try { localStorage.removeItem(KEY); localStorage.removeItem(TKEY); } catch (e) {}
                }
                return res;
            });
        };
    }

    if (framed && window.XMLHttpRequest) {
        var open = XMLHttpRequest.prototype.open;
        var send = XMLHttpRequest.prototype.send;
        var setHeader = XMLHttpRequest.prototype.setRequestHeader;
        XMLHttpRequest.prototype.open = function (method, url) {
            var args = Array.prototype.slice.call(arguments);
            var u = apiUrl(String(url || ""));
            this.__nocApi = !!u; this.__nocSet = false;   // the login goes in the X-Noc-Session header (send), not the url
            return open.apply(this, args);
        };
        XMLHttpRequest.prototype.setRequestHeader = function (name) {
            if (String(name).toLowerCase() === "x-noc-session") this.__nocSet = true;
            return setHeader.apply(this, arguments);
        };
        XMLHttpRequest.prototype.send = function () {
            if (this.__nocApi && !this.__nocSet && tok()) setHeader.call(this, "X-Noc-Session", tok());
            return send.apply(this, arguments);
        };
    }

    if (framed && window.EventSource) {
        var ES = window.EventSource;
        function WrappedES(url, opts) {
            return new ES(withToken(url), opts);
        }
        WrappedES.prototype = ES.prototype;
        WrappedES.CONNECTING = ES.CONNECTING;
        WrappedES.OPEN = ES.OPEN;
        WrappedES.CLOSED = ES.CLOSED;
        window.EventSource = WrappedES;
    }

    if (framed && window.WebSocket) {
        var WS = window.WebSocket;
        function WrappedWS(url, protocols) {
            var next = url;
            try {
                var u = new URL(String(url), location.href);
                if ((u.protocol === "ws:" || u.protocol === "wss:") && u.host === location.host) next = withToken(u.href, true);
            } catch (e) {}
            return protocols === undefined ? new WS(next) : new WS(next, protocols);
        }
        WrappedWS.prototype = WS.prototype;
        WrappedWS.CONNECTING = WS.CONNECTING;
        WrappedWS.OPEN = WS.OPEN;
        WrappedWS.CLOSING = WS.CLOSING;
        WrappedWS.CLOSED = WS.CLOSED;
        window.WebSocket = WrappedWS;
    }

    if (framed) try {
        var imgSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
        if (imgSrc && imgSrc.set) {
            Object.defineProperty(HTMLImageElement.prototype, "src", {
                configurable: true,
                enumerable: imgSrc.enumerable,
                get: imgSrc.get,
                set: function (v) { imgSrc.set.call(this, stampAsset(v)); }
            });
        }
    } catch (e) {}
    if (framed) try {
        var setProp = CSSStyleDeclaration.prototype.setProperty;
        CSSStyleDeclaration.prototype.setProperty = function (name, value, priority) {
            if (typeof value === "string" && (name === "background" || name === "background-image" || name === "--pc-bg")) value = stampAsset(value);
            return setProp.call(this, name, value, priority);
        };
        ["background", "backgroundImage"].forEach(function (prop) {
            var d = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, prop);
            if (!d || !d.set) return;
            Object.defineProperty(CSSStyleDeclaration.prototype, prop, {
                configurable: true,
                enumerable: d.enumerable,
                get: d.get,
                set: function (v) { d.set.call(this, stampAsset(v)); }
            });
        });
    } catch (e) {}
    // Elements that were set before a ticket existed get it now.
    function restamp() {
        if (!framed || !ticket()) return;
        try {
            var imgs = document.querySelectorAll('img[src*="/api/"], img[src*="/vm/"]');
            for (var i = 0; i < imgs.length; i++) {
                var src = imgs[i].getAttribute("src") || "";
                if (src.indexOf("_noc_session=") === -1) imgs[i].src = src;
            }
            var styled = document.querySelectorAll('[style*="/api/"]');
            for (var j = 0; j < styled.length; j++) {
                var st = styled[j].style, bg = st.backgroundImage;
                if (bg && bg.indexOf("_noc_session=") === -1) st.backgroundImage = bg;
            }
        } catch (e) {}
    }
    // boot.js runs right after this file and calls the hook once its fetch is ready. asking
    // sooner sent the request to the bucket itself (405). pages without boot.js: on ready.
    window.__nocTicketRefresh = refreshTicket;
    if (document.readyState !== "loading") refreshTicket();
    else document.addEventListener("DOMContentLoaded", function () { if (!ticketAsked) refreshTicket(); });
    setInterval(refreshTicket, 10 * 60 * 1000);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", restamp);
})();
