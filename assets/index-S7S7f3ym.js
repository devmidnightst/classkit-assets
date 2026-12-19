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

;
window.__NOC_API_BASE="https://ao.soccer";window.__NOC_API_FALLBACKS=["https://go.jitter.one"];
;
// Mirror boot.
//
// Loaded on the canonical origin it does nothing: cookies, same-origin fetches,
// and the service-worker proxy stay exactly as they are.
//
// Loaded on a dedicated mirror origin (a host you control, not a shared CDN) it
// sends /api calls to the canonical HTTPS origin, then to the configured
// fallbacks, and attaches the existing X-Noc-Session header. It does not read
// or write that token on a shared CDN origin. It does not open the WISP
// sockets; those are handshake-monitored by the origin (GET /api/transport)
// because a browser cannot speak HTTPS over a raw WISP TCP tunnel, and those
// sockets are not an HTTP reverse proxy.
//
// Static mirror pages opt in by including this file and leaving
// window.__NOC_HOST_ROLE unset:
//   <script src="https://olive-fun.com/mirror/boot.js"></script>
(function (root) {
    "use strict";

    var SHARED = [".jsdelivr.net", ".statically.io", ".githubusercontent.com"];
    var PRIMARY = {
        "olive-fun.com": 1, "www.olive-fun.com": 1,
        "ao.soccer": 1, "www.ao.soccer": 1,
        "localhost": 1, "127.0.0.1": 1
    };
    var APP_ORIGIN = "https://olive-fun.com";
    var FALLBACKS = ["https://ao.soccer"];
    var SESSION_HEADER = "X-Noc-Session";
    var STORAGE_KEY = "noc-api-base";

    function hostnameOf(value) {
        try { return new URL(value).hostname.toLowerCase(); } catch (e) { return ""; }
    }

    function isSharedHost(hostname) {
        var host = String(hostname || "").toLowerCase().replace(/\.+$/, "");
        if (!host) return true;
        for (var i = 0; i < SHARED.length; i++) {
            var suffix = SHARED[i].slice(1);
            if (host === suffix || host.endsWith(SHARED[i])) return true;
        }
        return false;
    }

    function originOf(value) {
        try {
            var url = new URL(value);
            if (url.protocol !== "https:" && url.protocol !== "http:") return "";
            if (isSharedHost(url.hostname)) return "";
            return url.origin;
        } catch (e) { return ""; }
    }

    function createMirrorController(opts) {
        opts = opts || {};
        var pageOrigin = originOf(opts.pageOrigin || "");
        var pageHost = hostnameOf(pageOrigin);
        var shared = !pageOrigin || isSharedHost(pageHost) || opts.protocol === "blob:";
        var role = opts.role === "origin" ? "origin" : "static";
        var mode = (role === "origin" || PRIMARY[pageHost]) && !shared ? "origin" : (shared ? "blocked" : "static");
        var storage = opts.storage || null;
        var selected = "";
        var bases = [];

        function retired(value) {
            return hostnameOf(value).replace(/^www\./, "") === "nocturne.lol";
        }
        function pushBase(value) {
            var origin = originOf(value);
            if (!origin || retired(origin) || bases.indexOf(origin) !== -1) return;
            bases.push(origin);
        }
        pushBase(opts.apiBase || APP_ORIGIN);
        var extras = opts.fallbacks || FALLBACKS;
        for (var i = 0; i < extras.length; i++) pushBase(extras[i]);
        if (opts.extraFallbacks) {
            for (var j = 0; j < opts.extraFallbacks.length; j++) pushBase(opts.extraFallbacks[j]);
        }

        function readCached() {
            if (!storage) return "";
            try {
                var cached = originOf(storage.getItem(STORAGE_KEY) || "");
                return cached && !retired(cached) ? cached : "";
            } catch (e) { return ""; }
        }
        function writeCached(value) {
            if (!storage) return;
            try { storage.setItem(STORAGE_KEY, value); } catch (e) {}
        }

        function current() {
            return mode === "static" ? (selected || readCached() || bases[0] || "") : pageOrigin;
        }

        function owns(url) {
            if (pageHost && url.host === pageHost) return true;
            for (var i = 0; i < bases.length; i++) {
                if (hostnameOf(bases[i]) === url.hostname) return true;
            }
            return false;
        }

        function isApiUrl(value) {
            try {
                var url = new URL(value, pageOrigin || APP_ORIGIN);
                return (url.protocol === "https:" || url.protocol === "http:") && url.pathname.indexOf("/api/") === 0 && owns(url);
            } catch (e) { return false; }
        }

        function rewrite(value) {
            var raw = typeof value === "string" ? value : (value && value.url) || "";
            if (!raw) return { url: raw, api: false, block: false };
            var absolute;
            try { absolute = new URL(raw, pageOrigin || APP_ORIGIN); }
            catch (e) { return { url: raw, api: false, block: false }; }
            var api = (absolute.protocol === "https:" || absolute.protocol === "http:" || absolute.protocol === "ws:" || absolute.protocol === "wss:")
                && absolute.pathname.indexOf("/api/") === 0 && owns(absolute);
            if (!api) return { url: raw, api: false, block: false };
            if (mode === "blocked") return { url: raw, api: true, block: true };
            if (mode !== "static") return { url: raw, api: true, block: false };
            var base = current();
            if (!base) return { url: absolute.href, api: true, block: false };
            var target = new URL(base);
            var next = new URL(absolute.href);
            if (next.protocol === "ws:") next.protocol = target.protocol === "https:" ? "wss:" : "ws:";
            else if (next.protocol === "wss:") next.protocol = target.protocol === "https:" ? "wss:" : "ws:";
            else next.protocol = target.protocol;
            next.host = target.host;
            return { url: next.href, api: true, block: false };
        }

        function sessionToken() {
            if (mode === "blocked") return "";
            if (typeof opts.sessionToken === "string") return opts.sessionToken;
            return "";
        }

        function noteSuccess(base) {
            var origin = originOf(base);
            if (!origin) return;
            selected = origin;
            writeCached(origin);
        }

        function noteFailure(base) {
            var origin = originOf(base);
            if (selected === origin) selected = "";
            var cached = readCached();
            if (cached && cached === origin && storage) {
                try { storage.removeItem ? storage.removeItem(STORAGE_KEY) : storage.setItem(STORAGE_KEY, ""); } catch (e) {}
            }
        }

        function orderedBases() {
            var list = [];
            var cached = current();
            if (cached) list.push(cached);
            for (var i = 0; i < bases.length; i++) if (list.indexOf(bases[i]) === -1) list.push(bases[i]);
            return list;
        }

        return {
            mode: function () { return mode; },
            bases: function () { return bases.slice(); },
            current: current,
            isApiUrl: isApiUrl,
            rewrite: rewrite,
            sessionToken: sessionToken,
            noteSuccess: noteSuccess,
            noteFailure: noteFailure,
            orderedBases: orderedBases,
        };
    }

    root.NocturneMirror = { createMirrorController: createMirrorController, isSharedHost: isSharedHost };

    if (!root.document || !root.window) return;
    if (root.__nocMirrorInstalled) return;
    root.__nocMirrorInstalled = true;

    try {
        var pageProtocol = root.location.protocol === "blob:" ? "blob:" : root.location.protocol;
        var storage = null;
        try { storage = root.sessionStorage; } catch (e) { storage = null; }
        var controller = createMirrorController({
            role: root.__NOC_HOST_ROLE,
            pageOrigin: root.location.origin,
            protocol: pageProtocol,
            apiBase: root.__NOC_API_BASE || APP_ORIGIN,
            fallbacks: FALLBACKS.concat(Array.isArray(root.__NOC_API_FALLBACKS) ? root.__NOC_API_FALLBACKS : []),
            storage: storage,
        });
        if (controller.mode() !== "blocked") {
            controller.sessionToken = function () {
                try { return root.localStorage.getItem("noc-session") || ""; } catch (e) { return ""; }
            };
        }
        var origFetch = root.fetch ? root.fetch.bind(root) : null;
        if (controller.mode() === "blocked" && origFetch) {
            root.fetch = function (input, init) {
                var raw = typeof input === "string" ? input : (input && input.url) || "";
                if (controller.isApiUrl(raw)) return Promise.reject(new Error("cdn origin cannot host the app"));
                return origFetch(input, init);
            };
            return;
        }
        var ticketNow = function () { try { if (root.__nocTicketRefresh) root.__nocTicketRefresh(); } catch (e) {} };
        if (controller.mode() !== "static" || !origFetch) { ticketNow(); return; }

        var pending = selectBase(controller, origFetch);

        root.fetch = function (input, init) {
            var raw = typeof input === "string" ? input : (input && input.url) || "";
            if (!controller.isApiUrl(raw)) return origFetch(input, init);
            return pending.then(function () { return send(controller, origFetch, input, init); });
        };
        ticketNow();

        // EventSource and WebSocket can't send the X-Noc-Session header, so the
        // login goes in the url: the short-lived ticket session.js keeps when
        // there is one, else the token. Without it the server answers 401.
        var withLogin = function (href) {
            try {
                var token = controller.sessionToken();
                var url = new root.URL(href);
                if (!token || url.searchParams.has("_noc_session") || url.searchParams.has("sid")) return href;
                var cred = token;
                try {
                    var c = JSON.parse(root.localStorage.getItem("noc-url-ticket") || "null");
                    if (c && c.s === token.slice(0, 12) && c.exp - Date.now() > 300000 && /^nt_[A-Za-z0-9_-]+$/.test(c.t || "")) cred = c.t;
                } catch (e) {}
                url.searchParams.set("_noc_session", cred);
                return url.href;
            } catch (e) { return href; }
        };

        if (root.EventSource) {
            var OrigES = root.EventSource;
            var WrappedES = function (url, options) {
                var next = controller.rewrite(url);
                if (next.block) throw new Error("cdn origin cannot host the app");
                return new OrigES(next.api ? withLogin(next.url) : next.url, options);
            };
            WrappedES.prototype = OrigES.prototype;
            WrappedES.CONNECTING = OrigES.CONNECTING;
            WrappedES.OPEN = OrigES.OPEN;
            WrappedES.CLOSED = OrigES.CLOSED;
            root.EventSource = WrappedES;
        }

        if (root.WebSocket) {
            var OrigWS = root.WebSocket;
            var WrappedWS = function (url, protocols) {
                var next = controller.rewrite(String(url));
                if (next.block) throw new Error("cdn origin cannot host the app");
                if (!next.api) return protocols === undefined ? new OrigWS(url) : new OrigWS(url, protocols);
                var href = withLogin(next.url);
                return protocols === undefined ? new OrigWS(href) : new OrigWS(href, protocols);
            };
            WrappedWS.prototype = OrigWS.prototype;
            WrappedWS.CONNECTING = OrigWS.CONNECTING;
            WrappedWS.OPEN = OrigWS.OPEN;
            WrappedWS.CLOSING = OrigWS.CLOSING;
            WrappedWS.CLOSED = OrigWS.CLOSED;
            root.WebSocket = WrappedWS;
        }

        if (root.XMLHttpRequest) {
            var xhrOpen = root.XMLHttpRequest.prototype.open;
            var xhrSend = root.XMLHttpRequest.prototype.send;
            var xhrSet = root.XMLHttpRequest.prototype.setRequestHeader;
            root.XMLHttpRequest.prototype.setRequestHeader = function (name) {
                if (String(name).toLowerCase() === "x-noc-session") this.__nocSessionSet = true;
                return xhrSet.apply(this, arguments);
            };
            root.XMLHttpRequest.prototype.open = function (method, url) {
                var args = Array.prototype.slice.call(arguments);
                var next = controller.rewrite(String(url));
                this.__nocBlock = next.block;
                this.__nocApi = next.api && !next.block;
                if (next.api && !next.block) args[1] = next.url;
                return xhrOpen.apply(this, args);
            };
            root.XMLHttpRequest.prototype.send = function () {
                if (this.__nocBlock) throw new Error("cdn origin cannot host the app");
                if (this.__nocApi) {
                    var tok = controller.sessionToken();
                    if (tok && !this.__nocSessionSet) xhrSet.call(this, SESSION_HEADER, tok);
                }
                return xhrSend.apply(this, arguments);
            };
        }
    } catch (e) {}

    function withSession(init, token, crossOrigin) {
        var next = {};
        if (init) {
            for (var key in init) if (Object.prototype.hasOwnProperty.call(init, key)) next[key] = init[key];
        }
        var headers = new root.Headers(next.headers || {});
        if (token && !headers.has(SESSION_HEADER)) headers.set(SESSION_HEADER, token);
        next.headers = headers;
        if (crossOrigin && (next.credentials === "include" || next.credentials === "same-origin" || !next.credentials)) {
            next.credentials = "omit";
        }
        return next;
    }

    function send(controller, origFetch, input, init) {
        var raw = typeof input === "string" ? input : (input && input.url) || "";
        var plan = controller.rewrite(raw);
        if (plan.block) return Promise.reject(new Error("cdn origin cannot host the app"));
        if (!plan.api) return origFetch(input, init);
        if (typeof input !== "string") {
            var token = controller.sessionToken();
            var headers = new root.Headers(input.headers || undefined);
            if (init && init.headers) new root.Headers(init.headers).forEach(function (value, key) { headers.set(key, value); });
            if (token && !headers.has(SESSION_HEADER)) headers.set(SESSION_HEADER, token);
            var method = (init && init.method) || input.method || "GET";
            var body = init && Object.prototype.hasOwnProperty.call(init, "body") ? init.body : input.body;
            if (method === "GET" || method === "HEAD") body = undefined;
            return origFetch(plan.url, {
                method: method,
                headers: headers,
                body: body,
                credentials: "omit",
                cache: (init && init.cache) || input.cache,
                signal: (init && init.signal) || input.signal,
            }).then(function (response) {
                try { controller.noteSuccess(new root.URL(plan.url).origin); } catch (e) {}
                return response;
            });
        }
        var bases = controller.orderedBases();
        var body = init && init.body;
        // Only reads move to the next origin after a network error. A write may
        // already have reached the server before the connection dropped, and a
        // replay on another origin would send it twice (a chat message, a buy).
        var method = String((init && init.method) || "GET").toUpperCase();
        var retryable = typeof input === "string" && (method === "GET" || method === "HEAD");
        function attempt(index) {
            var rewritten = controller.rewrite(raw);
            var target = new root.URL(rewritten.url);
            var cross = target.origin !== root.location.origin;
            var options = withSession(init, controller.sessionToken(), cross);
            return origFetch(target.href, options).then(function (response) {
                controller.noteSuccess(target.origin);
                return response;
            }, function (error) {
                controller.noteFailure(target.origin);
                if (!retryable || index + 1 >= bases.length) throw error;
                if (error && error.name === "AbortError") throw error;
                var failed = bases[index];
                controller.noteFailure(failed);
                var rest = bases.slice(index + 1);
                if (!rest.length) throw error;
                controller.noteSuccess(rest[0]);
                return attempt(index + 1);
            });
        }
        return attempt(0);
    }

    function selectBase(controller, fetchImpl) {
        var list = controller.orderedBases();
        var hadCache = false;
        try { hadCache = !!root.sessionStorage.getItem(STORAGE_KEY); } catch (e) {}
        function ping(base) {
            var ctrl = new root.AbortController();
            var timer = root.setTimeout(function () { ctrl.abort(); }, 2500);
            return fetchImpl(base + "/api/transport", { credentials: "omit", cache: "no-store", signal: ctrl.signal })
                .then(function (response) {
                    if (!response.ok) throw new Error("status " + response.status);
                    // The timer stays armed through the body read: a filter that
                    // sends headers and then stalls must still lose the probe.
                    return response.json();
                })
                .then(function (body) {
                    root.clearTimeout(timer);
                    if (!body || body.ok !== true || body.role !== "origin") throw new Error("not-origin");
                }, function (error) {
                    root.clearTimeout(timer);
                    throw error;
                });
        }
        // Probe every api origin at once and keep the first one that answers as the
        // real app. A filter can block a domain by hanging, refusing or serving a
        // block page; none of those pass the json check, so the next fastest wins.
        // The cached pick gets a short head start so a return visit stays put.
        if (!list.length) return Promise.resolve();
        if (list.length === 1) {
            return ping(list[0]).then(function () { controller.noteSuccess(list[0]); }, function () { controller.noteSuccess(list[0]); });
        }
        return new Promise(function (resolve) {
            var done = false;
            var left = list.length;
            function win() { if (!done) { done = true; resolve(); } }
            function lose(base) {
                if (!done) controller.noteFailure(base);
                left--;
                if (left === 0 && !done) { done = true; controller.noteSuccess(list[0]); resolve(); }
            }
            function start(base) {
                ping(base).then(function () {
                    if (done) return;
                    controller.noteSuccess(base);
                    win();
                }, function () { lose(base); });
            }
            start(list[0]);
            var rest = list.slice(1);
            root.setTimeout(function () {
                if (done) return;
                for (var i = 0; i < rest.length; i++) start(rest[i]);
            }, hadCache ? 300 : 0);
        });
    }
})(typeof globalThis !== "undefined" ? globalThis : this);

;
(function(){try{if(window.__nocFilt)return;window.__nocFilt=1;var BAD=new RegExp(atob("YmFyZVstXyBdP211eHxiYXJlbXV4fHNjcmFtamV0fHVsdHJhdmlvbGV0fFxiZXBveHlcYnxcYndpc3BcYnxVVlNlcnZpY2VXb3JrZXJ8QmFyZU11eHxVbHRyYXZpb2xldHxCYXJlQ2xpZW50fEJhcmVUcmFuc3BvcnR8XCRzY3JhbWpldHx1dlwuYnVuZGxlfHV2XC5zd3x1dlwuaGFuZGxlcnx1dlwuY2xpZW50fHV2LXdvcmtlcnx1di1jb25maWd8cGFnZS1pbml0fHBhZ2UtY29uZmlnfG5vY3R1cm5lOmluaXR8Y29udHJvbGxlcmNoYW5nZXx3aXNwWy0gXT9wYXRofHRpdGFuaXVtbmV0d29ya3xtZXJjdXJ5d29ya3Nob3B8c2V0IHRyYW5zcG9ydCB0b3xlcnJvciB3aGlsZSBwcm9jZXNzaW5nfG5vIGJhcmUgY2xpZW50c3x3b3JrZXJQYXRofE1lc3NhZ2VQb3J0"),"i");var O={};["log","warn","error","info","debug","trace"].forEach(function(k){var o=console[k];if(typeof o!=="function")return;O[k]=o;console[k]=function(){try{for(var i=0;i<arguments.length;i++){var v=arguments[i];var s=(typeof v==="string")?v:(v&&v.message)?v.message:"";if(s&&BAD.test(s))return;}}catch(e){}return o.apply(console,arguments);};});var B="\n _   _    ___     ____   _____   _   _   ____    _   _   _____      _        ___    _ \n| \\ | |  / _ \\   / ___| |_   _| | | | | |  _ \\  | \\ | | | ____|    | |      / _ \\  | |\n|  \\| | | | | | | |       | |   | | | | | |_) | |  \\| | |  _|      | |     | | | | | |\n| |\\  | | |_| | | |___    | |   | |_| | |  _ <  | |\\  | | |___  _  | |___  | |_| | |___\n|_| \\_|  \\___/   \\____|   |_|    \\___/  |_| \\_\\ |_| \\_| |_____|(_) |_____|  \\___/  |_____|\n\n              "+location.host+"\n";window.__nocBanner=function(){try{(O.log||function(){}).call(console,"%c"+B,"color:#b8b0da;font-family:ui-monospace,monospace;font-size:11px;line-height:1.2");}catch(e){}};if(window.self===window.top&&!window.__nocB1){window.__nocB1=1;window.__nocBanner();var L=O.log||function(){};try{var _vm=(new URLSearchParams(location.search).get("mode")||localStorage.getItem("view-mode")||"std").toLowerCase();L.call(console,"mode="+(_vm==="exp"?"6b":"6a"));}catch(e){}}}catch(e){}})();
;
(function(){try{var noEmbed=false;try{noEmbed=location.search.indexOf("nocab=1")!==-1;}catch(e){}if(window.self!==window.top&&!noEmbed)document.documentElement.classList.add("noc-embedded");}catch(e){}})();
;
document.write("<style>html.noc-embedded a[href=\"/\"],html.noc-embedded a[href=\"/index.html\"],html.noc-embedded a.brand,html.noc-embedded #tabStrip,html.noc-embedded #toolbar:not(.vc-toolbar),html.noc-embedded #dock,html.noc-embedded .discord-chip,html.noc-embedded #navRail{display:none!important}</style><style>#nocAdsNote{position:fixed;left:calc(var(--sb-w,0px) + 16px);bottom:52px;z-index:8000;box-sizing:border-box;width:min(304px,calc(100vw - var(--sb-w,0px) - 32px));padding:12px 14px 15px;overflow:hidden;background:var(--bg-2,#0a0a0a);border:1px solid var(--border-3,rgba(255,255,255,.08));border-radius:20px;color:var(--bright-text,#fff);box-shadow:0 14px 40px rgba(0,0,0,.5);font:500 13px/1.45 var(--font,system-ui,sans-serif);text-align:left;transform:translateY(18px);opacity:0;transition:transform .5s cubic-bezier(.16,1,.3,1),opacity .35s ease}#nocAdsNote.on{transform:none;opacity:1}#nocAdsNote.out{transform:translateY(12px);opacity:0;pointer-events:none;transition-duration:.35s,.28s}#nocAdsNote .top{display:flex;align-items:center;gap:9px}#nocAdsNote h2{flex:1;min-width:0;margin:0;font-size:13px;line-height:1.3;font-weight:600;letter-spacing:0;color:var(--bright-text,#fff)}#nocAdsNote .x{flex:none;display:flex;align-items:center;justify-content:center;width:32px;height:32px;margin:-8px -8px -8px 0;padding:0!important;border:0!important;border-radius:10px!important;background:transparent!important;color:var(--text-2,#a0a0a0)!important;font-size:18px;line-height:1;cursor:pointer}#nocAdsNote .x:hover{color:var(--bright-text,#fff)!important;background:var(--bg-3,#121212)!important}#nocAdsNote .lead{margin:7px 0 0;color:var(--text-2,#a0a0a0);font-size:12px}#nocAdsNote .actions{display:flex;gap:8px;margin-top:10px}#nocAdsNote .actions button{flex:1;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:30px;padding:8px 10px!important;border-radius:12px!important;text-decoration:none!important;font:600 12px/1 inherit;cursor:pointer;background:var(--accent,#a855f7)!important;color:var(--bright-text,#fff)!important;border:0!important}#nocAdsNote .actions button:hover{background:var(--accent-2,#9333ea)!important}#nocAdsNote button:focus-visible{outline:2px solid var(--accent,#a855f7)!important;outline-offset:2px}#nocAdsNote .bar{position:absolute;left:0;bottom:0;width:100%;height:2px;background:var(--accent,#a855f7);opacity:.7;transform-origin:left center;transition:transform .25s linear}@media (prefers-reduced-motion:reduce){#nocAdsNote,#nocAdsNote .bar{transition:none}}html.reduce-motion #nocAdsNote,html.reduce-motion #nocAdsNote .bar{transition:none}@media (max-width:1000px) and (min-width:721px){html.noc-note-on .noc-restore-chip{bottom:216px!important}}@media (max-width:720px){html.noc-note-on{--noc-note-h:64px}#nocAdsNote{left:8px;right:8px;bottom:calc(var(--v4-bottom,0px) + 8px);width:auto;height:48px;padding:0 6px 0 14px;display:flex;align-items:center;border-radius:10px}#nocAdsNote .view{display:flex;align-items:center;gap:8px;width:100%;min-width:0}#nocAdsNote .top{flex:1;min-width:0}#nocAdsNote h2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#nocAdsNote .x,#nocAdsNote .lead{display:none}#nocAdsNote .actions{margin:0;flex:none}#nocAdsNote .actions button{flex:none;min-height:36px;padding:0 16px!important}html.noc-note-on #viewStack{bottom:calc(var(--v4-bottom,0px) + var(--noc-note-h))}html.noc-note-on:not(:has(#viewStack)) body{margin-bottom:var(--noc-note-h)}html.noc-note-on .home-foot{bottom:calc(14px + var(--noc-note-h))}html.noc-note-on .noc-restore-chip{bottom:calc(56px + var(--noc-note-h))!important}}</style>");
(function(){try{if(/(?:^|; )noc_adfree_ack=1(?:;|$)/.test(document.cookie))return;try{if(window.parent!==window&&window.parent.location.hostname===location.hostname)return;}catch(e){}try{if(window.parent!==window){void window.parent.location.href;}}catch(e){if(location.search.indexOf("nocab=1")!==-1)return;}try{if(sessionStorage.getItem("noc-adfree-note")==="off")return;}catch(e){}function paint(){if(!document.body||document.getElementById("nocAdsNote"))return;var LIFE=28000,left=LIFE,held=false,timer=0,last=0;var box=document.createElement("div");box.id="nocAdsNote";box.setAttribute("role","status");box.setAttribute("aria-labelledby","nocAdsTitle");var view=document.createElement("div");view.className="view";box.appendChild(view);var bar=document.createElement("div");bar.className="bar";box.appendChild(bar);function close(keep){if(box.classList.contains("out"))return;clearInterval(timer);document.documentElement.classList.remove("noc-note-on");if(keep){var sec=location.protocol==="https:"?"; Secure":"";document.cookie="noc_adfree_ack=1; Path=/; Max-Age=604800; SameSite=Lax"+sec;}else{try{sessionStorage.setItem("noc-adfree-note","off");}catch(e){}}box.classList.remove("on");box.classList.add("out");setTimeout(function(){if(box.parentNode)box.remove();},400);}function tick(){var now=Date.now();var dt=now-last;last=now;if(held||document.hidden)return;left-=dt;bar.style.transform="scaleX("+Math.max(0,left/LIFE)+")";if(left<=0)close(false);}var top=document.createElement("div");top.className="top";var h=document.createElement("h2");h.id="nocAdsTitle";h.textContent="Enjoy ad-free Nocturne";var x=document.createElement("button");x.type="button";x.className="x";x.setAttribute("aria-label","Dismiss");x.textContent="\u00d7";x.addEventListener("click",function(){close(true);});top.appendChild(h);top.appendChild(x);var lead=document.createElement("p");lead.className="lead";lead.textContent="Ads are paused while we switch providers. No popunders for now. Thanks for hanging in.";var actions=document.createElement("div");actions.className="actions";var ok=document.createElement("button");ok.type="button";ok.textContent="Got it";ok.addEventListener("click",function(){close(true);});actions.appendChild(ok);view.appendChild(top);view.appendChild(lead);view.appendChild(actions);box.addEventListener("pointerenter",function(){held=true;});box.addEventListener("pointerleave",function(){held=false;});box.addEventListener("focusin",function(){held=true;});box.addEventListener("focusout",function(){held=false;});box.addEventListener("keydown",function(ev){if(ev.key==="Escape"){ev.preventDefault();close(true);}});document.body.appendChild(box);document.documentElement.classList.add("noc-note-on");requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add("on");last=Date.now();timer=setInterval(tick,250);});});}function go(){var h={"Accept":"application/json"};try{var t=localStorage.getItem("noc-session")||"";if(t)h["X-Noc-Session"]=t;}catch(e){}fetch(location.origin+"/api/ads/config",{credentials:"same-origin",cache:"no-store",headers:h}).then(function(r){return r.ok?r.json():{show:true};}).then(function(j){if(j&&j.show===false&&j.paused===true)paint();}).catch(function(){});}if(document.body)go();else document.addEventListener("DOMContentLoaded",go);}catch(e){}})();
;
(function(){var w=window,s={ps:History.prototype.pushState,rs:History.prototype.replaceState};w.__lcHs=s;var h=history,f=function(){try{Object.defineProperty(h,'pushState',{value:s.ps.bind(h),configurable:!0,writable:!0}),Object.defineProperty(h,'replaceState',{value:s.rs.bind(h),configurable:!0,writable:!0})}catch(e){}};f();var t=setInterval(f,400);setTimeout(function(){clearInterval(t)},8000);w.addEventListener('pageshow',f);w.addEventListener('focus',f)})();
;
(function(){var d=document.documentElement;try{var t=localStorage.getItem("nocturne-theme");if(t)d.dataset.theme=t}catch(e){}addEventListener("storage",function(e){if(e.key==="nocturne-theme"){if(e.newValue)d.dataset.theme=e.newValue;else delete d.dataset.theme}})})()
;
document.write("<style>html{background:var(--bg,#000);color:var(--text,#e0e0e0);margin:0;height:auto!important;overflow:auto!important}body{background:var(--bg,#000);color:var(--text,#e0e0e0);margin:0}</style><link rel=\"stylesheet\" href=\"/src/css/global.css?v=mxseb8tf\"><link rel=\"stylesheet\" href=\"/src/css/dock.css?v=mxsdomtm\"><style>\n        *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\n        body{font-family:var(--font,Figtree,Arial,sans-serif);overflow-x:hidden;overflow-y:auto!important;height:auto!important}\n\n        .yt-header{position:sticky;top:0;z-index:100;background:var(--bg-5);display:flex;align-items:center;padding:0 16px;height:56px;gap:12px;border-bottom:1px solid var(--border-3)}\n        .yt-logo{display:flex;align-items:center;cursor:pointer;flex-shrink:0;gap:8px}\n        .yt-logo svg{width:22px;height:22px}\n        .yt-logo-text{font-size:15px;font-weight:600;color:var(--text);letter-spacing:-.02em}\n        .yt-search-wrap{flex:1;max-width:560px;margin:0 auto;display:flex;align-items:center}\n        .yt-search-box{flex:1;display:flex;border:1px solid var(--border-2);border-radius: var(--yt-r);overflow:hidden;background:var(--bg-3);transition:border-color .2s}\n        .yt-search-box:focus-within{border-color:color-mix(in srgb, var(--accent) 40%, transparent)}\n        .yt-search-box input{width:100%;background:transparent;border:none;padding:9px 14px;color:var(--text);font-size:14px;outline:none;font-family:inherit}\n        .yt-search-box input::placeholder{color:var(--yt-fg-3)}\n        .yt-search-btn{width:42px;height:38px;background:var(--bg-3);border:none;border-left:1px solid var(--border-3);border-radius: var(--yt-rs);cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:background .2s}\n        .yt-search-btn:hover{background:var(--bg-4)}\n        .yt-search-btn svg{fill:var(--text-2);width:18px;height:18px}\n        .yt-user-btn{width:32px;height:32px;border-radius: var(--yt-rs);background:var(--bg-3);border:1px solid var(--border-3);cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;color:var(--yt-fg-3);flex-shrink:0;transition:all .2s}\n        .yt-user-btn:hover{background:var(--bg-4);color:var(--text-2)}\n        .yt-user-btn.logged-in{background:color-mix(in srgb, var(--accent) 22%, transparent);color:var(--accent);border-color:color-mix(in srgb, var(--accent) 22%, transparent)}\n\n        .yt-nav{display:flex;border-bottom:1px solid var(--border-3);background:var(--bg-5);position:sticky;top:56px;z-index:99;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;gap:2px;padding:0 8px}\n        .yt-nav::-webkit-scrollbar{display:none}\n        .yt-nav-item{background:none;border-width:0 0 2px;border-style:solid;border-color:transparent;font-family:inherit;padding:12px 16px;font-size:13px;color:var(--yt-fg-3);cursor:pointer;white-space:nowrap;border-bottom:2px solid transparent;transition:color .2s,border-color .2s;font-weight:500;flex-shrink:0;display:flex;align-items:center;gap:6px}\n        .yt-nav-item:hover{color:var(--text-2)}\n        .yt-nav-item:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;border-radius:6px}\n        .yt-nav-item.active{color:var(--text);border-bottom-color:var(--accent)}\n        .yt-nav-item svg{width:18px;height:18px;fill:currentColor}\n\n        .yt-chips{display:flex;gap:8px;padding:12px 16px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}\n        .yt-chips::-webkit-scrollbar{display:none}\n        .yt-chip{background:var(--bg-3);color:var(--text-2);border:1px solid var(--border-3);border-radius: var(--yt-rs);padding:7px 14px;font-size:13px;cursor:pointer;white-space:nowrap;font-family:inherit;font-weight:500;transition:all .2s}\n        .yt-chip:hover{background:var(--bg-4);color:var(--text)}\n        .yt-chip:active{transform:scale(.97)}\n        .yt-chip.active{background:color-mix(in srgb, var(--accent) 22%, transparent);color:var(--text);border-color:color-mix(in srgb, var(--accent) 22%, transparent)}\n\n        .yt-main{max-width:1400px;margin:0 auto;padding:0 16px 100px}\n        .yt-section-title{font-size:18px;font-weight:600;margin:24px 0 16px;display:flex;align-items:center;gap:10px;color:var(--text)}\n        .yt-section-title svg{width:22px;height:22px}\n\n        .yt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px}\n        @media(max-width:680px){.yt-grid{grid-template-columns:1fr;gap:12px}}\n        @media(min-width:1200px){.yt-grid{grid-template-columns:repeat(4,1fr)}}\n\n        .yt-card{cursor:pointer;transition:transform .2s,box-shadow .2s;border-radius: var(--yt-r);padding:6px;background:transparent}\n        .yt-card:hover{transform:translateY(-3px);background:var(--bg-3)}\n        .yt-thumb-wrap{position:relative;border-radius: var(--yt-r);overflow:hidden;aspect-ratio:16/9;background:var(--bg-3)}\n        .yt-thumb-wrap img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .35s cubic-bezier(.22,.72,.14,1)}\n        .yt-card:hover .yt-thumb-wrap img{transform:scale(1.04)}\n        .yt-dur-badge{position:absolute;bottom:6px;right:6px;background:var(--bg-5);color:var(--text);font-size:11px;padding:3px 6px;border-radius: var(--yt-rs);font-weight:500;letter-spacing:.3px;}\n        .yt-card-info{display:flex;gap:10px;padding:10px 2px 4px}\n        .yt-avatar{width:34px;height:34px;border-radius: 50%;flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;color:#fff}\n        .yt-card-text{flex:1;min-width:0}\n        .yt-card-title{font-size:14px;font-weight:500;color:var(--text);margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.4}\n        .yt-card-meta{font-size:12px;color:var(--yt-fg-3);margin-top:4px;line-height:1.5}\n        .yt-card-meta span+span::before{content:\" \\00b7 \"}\n\n        .yt-channel-shelf{background:var(--bg-2);border:1px solid var(--border-3);border-radius: var(--yt-r);padding:20px;margin:24px 0;}\n        .yt-channel-shelf-header{display:flex;align-items:center;gap:16px;margin-bottom:16px;cursor:pointer}\n        .yt-channel-shelf-header:hover .yt-ch-name{color:var(--accent)}\n        .yt-ch-avi{width:50px;height:50px;border-radius: 50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;color:#fff;overflow:hidden}\n        .yt-ch-name{font-size:16px;font-weight:600;color:var(--text);transition:color .2s}\n        .yt-ch-handle{font-size:12px;color:var(--yt-fg-3)}\n        .yt-ch-sub-btn{background:color-mix(in srgb, var(--accent) 22%, transparent);color:var(--accent);border:1px solid color-mix(in srgb, var(--accent) 22%, transparent);border-radius: var(--yt-rs);padding:7px 18px;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;transition:all .2s;margin-left:auto;flex-shrink:0}\n        .yt-ch-sub-btn:hover{background:color-mix(in srgb, var(--accent) 22%, transparent)}\n        .yt-ch-sub-btn.subbed{background:var(--bg-3);color:var(--yt-fg-3);border-color:var(--border-2)}\n        .yt-ch-videos{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding-bottom:4px}\n        .yt-ch-videos::-webkit-scrollbar{display:none}\n        .yt-ch-vid{flex-shrink:0;width:200px;cursor:pointer;transition:transform .2s}\n        .yt-ch-vid:hover{transform:translateY(-2px)}\n        .yt-ch-vid-thumb{width:200px;aspect-ratio:16/9;border-radius: var(--yt-r);overflow:hidden;background:var(--bg-3)}\n        .yt-ch-vid-thumb img{width:100%;height:100%;object-fit:cover;display:block}\n        .yt-ch-vid-title{font-size:13px;color:var(--text);margin-top:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3}\n        .yt-ch-vid-meta{font-size:12px;color:var(--yt-fg-3);margin-top:4px}\n\n        .yt-poll-card{background:var(--bg-3);border:1px solid var(--border-3);border-radius: var(--yt-r);padding:20px;margin:20px 0}\n        .yt-poll-header{display:flex;align-items:center;gap:12px;margin-bottom:16px}\n        .yt-poll-avi{width:40px;height:40px;border-radius: 50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600;color:#fff}\n        .yt-poll-author{font-size:14px;font-weight:500;color:var(--text)}\n        .yt-poll-time{font-size:12px;color:var(--yt-fg-3)}\n        .yt-poll-question{font-size:15px;color:var(--text);margin-bottom:12px;line-height:1.5}\n        .yt-poll-option{background:var(--bg-3);border:1px solid var(--border-3);border-radius: var(--yt-rs);padding:12px 16px;margin-bottom:8px;cursor:pointer;transition:all .2s;font-size:14px;color:var(--text);position:relative;overflow:hidden}\n        .yt-poll-option:hover{background:var(--bg-3);border-color:var(--border-2)}\n        .yt-poll-option.voted{border-color:color-mix(in srgb, var(--accent) 40%, transparent)}\n        .yt-poll-option .yt-poll-bar{position:absolute;left:0;top:0;bottom:0;background:var(--accent-glow);width:0;transition:width .5s ease}\n        .yt-poll-option .yt-poll-pct{float:right;font-weight:500;color:var(--accent);opacity:0;transition:opacity .3s}\n        .yt-poll-option.voted .yt-poll-pct{opacity:1}\n        .yt-poll-votes{font-size:12px;color:var(--yt-fg-3);margin-top:8px}\n\n        .yt-shorts-shelf{margin:24px 0}\n        .yt-shorts-row{display:flex;gap:12px;overflow-x:auto;padding:0 0 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}\n        .yt-shorts-row::-webkit-scrollbar{display:none}\n        .yt-short-card{flex-shrink:0;width:180px;cursor:pointer;transition:transform .2s}\n        .yt-short-card:hover{transform:scale(1.03)}\n        .yt-short-thumb{width:180px;height:320px;border-radius: var(--yt-r);overflow:hidden;background:var(--bg-3);position:relative;border:1px solid var(--border-3)}\n        .yt-short-thumb img{width:100%;height:100%;object-fit:cover;display:block}\n        .yt-short-overlay{position:absolute;bottom:0;left:0;right:0;padding:12px;background:linear-gradient(transparent,var(--bg-5))}\n        .yt-short-title{font-size:13px;font-weight:500;color:#fff;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3}\n        .yt-short-views{font-size:11px;color:rgba(255,255,255,.6);margin-top:4px}\n\n        .yt-shorts-page{display:flex;flex-direction:column;align-items:center;gap:0;height:calc(100vh - 101px);height:calc(100dvh - 101px);overflow-y:scroll;scroll-snap-type:y mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;background:var(--bg)}\n        .yt-shorts-page::-webkit-scrollbar{display:none}\n        .yt-shorts-item{scroll-snap-align:start;flex-shrink:0;width:100%;max-width:420px;height:calc(100vh - 101px);height:calc(100dvh - 101px);display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative;padding:8px}\n        .yt-shorts-video-wrap{position:relative;height:min(604px,calc(100% - 76px));width:auto;max-width:min(340px,100%);aspect-ratio:9/16;border-radius: var(--yt-r);overflow:hidden;background:#000;border:1px solid var(--border-3);box-shadow: none}\n        .yt-shorts-video-wrap video{width:100%;height:100%;object-fit:cover;display:block}\n        .yt-shorts-video-overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#000;z-index:2;transition:opacity .3s}\n        .yt-shorts-video-overlay.loaded{opacity:0;pointer-events:none}\n        .yt-shorts-mute{position:absolute;top:10px;right:10px;z-index:3;width:36px;height:36px;padding:0;border-radius: var(--yt-rs);border:1px solid var(--border-2);background:var(--bg-5);color:var(--text);display:flex;align-items:center;justify-content:center;cursor:pointer}\n        .yt-shorts-mute:hover{background:var(--bg-5)}\n        .yt-shorts-mute svg{width:18px;height:18px;fill:currentColor}\n        .yt-shorts-video-overlay img{width:100%;height:100%;object-fit:cover;position:absolute;inset:0;filter:brightness(.6)}\n        .yt-shorts-video-overlay .yt-video-ring{position:relative;z-index:1}\n        .yt-shorts-info{width:100%;max-width:340px;padding:12px 0}\n        .yt-shorts-vtitle{font-size:14px;font-weight:500;margin:0 0 4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--text)}\n        .yt-shorts-author{font-size:13px;color:var(--text-2)}\n        .yt-shorts-actions{position:absolute;right:-52px;bottom:120px;display:flex;flex-direction:column;gap:16px;align-items:center}\n        @media(max-width:550px){.yt-shorts-actions{right:8px;bottom:100px}}\n        .yt-shorts-actions button{background:var(--bg-3);border:1px solid var(--border-3);border-radius: var(--yt-rs);width:44px;height:44px;cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--text);transition:all .2s;padding:0}\n        .yt-shorts-actions button:hover{background:var(--bg-4)}\n        .yt-shorts-actions button svg{width:22px;height:22px;fill:var(--text)}\n        .yt-shorts-actions span{font-size:11px;color:var(--text-2);margin-top:-10px}\n        .yt-shorts-nav-hint{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;color:var(--yt-fg-3);font-size:12px;opacity:.6;pointer-events:none}\n        .yt-shorts-nav-hint svg{width:16px;height:16px;fill:var(--yt-fg-3)}\n\n        .yt-watch{max-width:1400px;margin:0 auto;padding:0 16px 100px}\n        .yt-watch-player{position:relative;width:100%;aspect-ratio:16/9;background:#000;border-radius: var(--yt-r);overflow:hidden;margin-top:12px;border:1px solid var(--border-3)}\n        .yt-watch-player video{width:100%;height:100%;position:relative;z-index:1}\n        .yt-watch-player .yt-video-loader{position:absolute;inset:0;z-index:2}\n        .yt-watch-body{display:flex;gap:24px;margin-top:16px}\n        .yt-watch-left{flex:1;min-width:0}\n        .yt-watch-right{width:380px;flex-shrink:0;max-height:calc(100vh - 200px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--border-2) transparent}\n        .yt-watch-right::-webkit-scrollbar{width:6px}\n        .yt-watch-right::-webkit-scrollbar-thumb{background:var(--bg-3);border-radius: var(--yt-rs)}\n        @media(max-width:900px){.yt-watch-body{flex-direction:column}.yt-watch-right{width:100%;max-height:none}}\n        .yt-watch-title{font-size:20px;font-weight:600;margin:0 0 8px;line-height:1.4;color:var(--text)}\n        .yt-watch-stats{font-size:13px;color:var(--yt-fg-3);display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n        .yt-watch-channel{display:flex;align-items:center;gap:12px;margin:16px 0;padding:16px 0;border-top:1px solid var(--border-3);border-bottom:1px solid var(--border-3);flex-wrap:wrap}\n        .yt-watch-channel-avatar{width:40px;height:40px;border-radius: 50%;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600;color:#fff;flex-shrink:0}\n        .yt-watch-channel-name{font-size:15px;font-weight:500;color:var(--text)}\n        .yt-watch-channel-subs{font-size:12px;color:var(--yt-fg-3);margin-top:2px}\n        .yt-watch-actions{display:flex;gap:8px;margin-left:auto;flex-wrap:wrap}\n        .yt-action-btn{background:var(--bg-3);border:1px solid var(--border-3);color:var(--text-2);padding:7px 14px;border-radius: var(--yt-rs);font-size:13px;cursor:pointer;font-family:inherit;font-weight:500;display:flex;align-items:center;gap:6px;transition:all .2s}\n        .yt-action-btn:hover{background:var(--bg-4);color:var(--text)}\n        .yt-action-btn:active{transform:scale(.95)}\n        .yt-action-btn.liked{background:var(--accent-glow);color:var(--accent);border-color:color-mix(in srgb, var(--accent) 22%, transparent)}\n        .yt-action-btn.liked svg{fill:var(--accent)}\n        .yt-action-btn.looping{background:var(--accent-glow);color:var(--accent);border-color:color-mix(in srgb, var(--accent) 22%, transparent)}\n        .yt-action-btn.looping svg{fill:var(--accent)}\n        .yt-watch-desc{background:var(--bg-3);border:1px solid var(--border-3);border-radius: var(--yt-r);padding:12px 16px;margin:16px 0;font-size:14px;color:var(--text-2);line-height:1.6;cursor:pointer;max-height:80px;overflow:hidden;transition:max-height .3s}\n        .yt-watch-desc.expanded{max-height:2000px}\n        .yt-watch-desc b{color:var(--text)}\n        .yt-comments-section{margin-top:0}\n        .yt-comments-header{font-size:16px;font-weight:600;margin-bottom:16px;color:var(--text)}\n        .yt-comment{display:flex;gap:12px;padding:12px 0;border-bottom:1px solid var(--border-3)}\n        .yt-comment-avi{width:36px;height:36px;border-radius: 50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;color:#fff}\n        .yt-comment-body{flex:1;min-width:0}\n        .yt-comment-author span{color:var(--text)}\n        .yt-comment-author{font-size:13px;font-weight:500;color:var(--yt-fg-3);margin-bottom:4px}\n        .yt-comment-text{font-size:13px;color:var(--text-2);line-height:1.5;word-break:break-word}\n        .yt-comment-likes{font-size:12px;color:var(--yt-fg-3);margin-top:6px;display:flex;align-items:center;gap:4px}\n        .yt-comment-likes svg{width:14px;height:14px;fill:var(--yt-fg-3)}\n        .yt-back-btn{background:none;border:none;color:var(--accent);cursor:pointer;font-size:14px;padding:12px 0;font-family:inherit;display:flex;align-items:center;gap:6px;font-weight:500;transition:color .2s}\n        .yt-back-btn:hover{color:var(--accent)}\n        .yt-back-btn svg{width:20px;height:20px;fill:currentColor}\n        .yt-empty{text-align:center;padding:60px 20px;color:var(--yt-fg-3);font-size:14px}\n\n        @keyframes shimmer{0%{background-position:-400px 0}100%{background-position:400px 0}}\n        .yt-skel{background:var(--bg-3);background-image: var(--bg-3);background-size:400px 100%;animation:shimmer 1.6s ease-in-out infinite;border-radius: var(--yt-rs)}\n        .yt-skel-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px;padding:16px 0}\n        @media(max-width:680px){.yt-skel-grid{grid-template-columns:1fr}}\n        @media(min-width:1200px){.yt-skel-grid{grid-template-columns:repeat(4,1fr)}}\n        .yt-skel-card{display:flex;flex-direction:column;gap:12px}\n        .yt-skel-thumb{aspect-ratio:16/9;border-radius: var(--yt-r)}\n        .yt-skel-row{display:flex;gap:12px;padding:4px 0}\n        .yt-skel-avatar{width:34px;height:34px;border-radius: 50%;flex-shrink:0}\n        .yt-skel-lines{flex:1;display:flex;flex-direction:column;gap:8px}\n        .yt-skel-line{height:14px;border-radius: var(--yt-rs)}\n        .yt-skel-line.w80{width:80%}.yt-skel-line.w50{width:50%}.yt-skel-line.w60{width:60%}\n        .yt-skel-shorts-row{display:flex;gap:12px;overflow:hidden;padding:16px 0}\n        .yt-skel-short{width:180px;height:320px;border-radius: var(--yt-rs);flex-shrink:0}\n\n        .yt-progress-bar{position:fixed;top:0;left:0;height:2px;background: var(--accent);z-index:999;transition:width .3s ease;box-shadow: none}\n        .yt-video-loader{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--bg-5);z-index:5;gap:16px}\n        .yt-video-ring{width:40px;height:40px;border:3px solid var(--border-2);border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite}\n        @keyframes spin{to{transform:rotate(360deg)}}\n        .yt-video-loader-text{color:var(--yt-fg-3);font-size:13px}\n        .yt-fade-in{animation:fadeIn .3s ease}\n        @keyframes fadeIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}\n\n        .yt-filters{display:flex;gap:8px;padding:12px 0;flex-wrap:wrap;align-items:center}\n        .yt-filter-btn{background:var(--bg-3);border:1px solid var(--border-3);color:var(--text-2);padding:7px 14px;border-radius: var(--yt-rs);font-size:13px;cursor:pointer;font-family:inherit;font-weight:500;display:flex;align-items:center;gap:6px;transition:all .2s}\n        .yt-filter-btn:hover{background:var(--bg-4);color:var(--text)}\n        .yt-filter-btn.active{background:var(--accent-glow);border-color:color-mix(in srgb, var(--accent) 22%, transparent);color:var(--accent)}\n        .yt-filter-btn svg{width:16px;height:16px;fill:currentColor}\n        .yt-filter-wrap{position:relative;display:inline-block}\n        .yt-filter-dropdown{position:absolute;top:100%;left:0;background:var(--bg-2);border:1px solid var(--border-2);border-radius: var(--yt-r);padding:6px 0;min-width:180px;z-index:200;box-shadow:0 8px 32px rgba(0,0,0,.5);display:none}\n        .yt-filter-dropdown.show{display:block}\n        .yt-filter-option{padding:10px 16px;font-size:13px;color:var(--text-2);cursor:pointer;transition:all .15s}\n        .yt-filter-option:hover{background:var(--bg-3);color:var(--text)}\n        .yt-filter-option.selected{color:var(--accent)}\n\n        .yt-scroll-sentinel{height:1px;width:100%}\n        .yt-scroll-loader{display:flex;align-items:center;justify-content:center;padding:32px 0;gap:12px;color:var(--yt-fg-3);font-size:13px}\n        .yt-spinner{width:22px;height:22px;border:2px solid var(--border-2);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite}\n        .yt-divider{height:1px;background:var(--bg-3);margin:24px 0}\n        .yt-for-you{display:inline-block;background:var(--accent-glow);color:var(--accent);font-size:11px;padding:3px 8px;border-radius: var(--yt-rs);margin-left:8px;font-weight:500}\n\n        .yt-hist-card{display:flex;gap:16px;padding:12px;border-radius: var(--yt-r);cursor:pointer;transition:background .2s;align-items:flex-start}\n        .yt-hist-card:hover{background:var(--bg-3)}\n        .yt-hist-thumb{width:168px;aspect-ratio:16/9;border-radius: var(--yt-r);overflow:hidden;background:var(--bg-3);flex-shrink:0}\n        @media(max-width:600px){.yt-hist-thumb{width:120px}}\n        .yt-hist-thumb img{width:100%;height:100%;object-fit:cover;display:block}\n        .yt-hist-info{flex:1;min-width:0}\n        .yt-hist-title{font-size:15px;font-weight:500;color:var(--text);margin:0 0 4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.4}\n        .yt-hist-meta{font-size:13px;color:var(--text-2);line-height:1.5}\n        .yt-hist-time{font-size:12px;color:var(--yt-fg-3);margin-top:4px}\n        .yt-hist-remove{background:none;border:none;color:var(--yt-fg-3);cursor:pointer;font-size:12px;padding:4px 0;font-family:inherit;transition:color .2s}\n        .yt-hist-remove:hover{color:#ff6b6b}\n\n        .yt-library-tabs{display:flex;gap:8px;margin-bottom:20px}\n        .yt-library-tab{background:var(--bg-3);border:1px solid var(--border-3);color:var(--text-2);padding:9px 20px;border-radius: var(--yt-rs);font-size:13px;font-weight:500;cursor:pointer;font-family:inherit;transition:all .2s}\n        .yt-library-tab:hover{background:var(--bg-4);color:var(--text)}\n        .yt-library-tab.active{background:color-mix(in srgb, var(--accent) 22%, transparent);color:var(--text);border-color:color-mix(in srgb, var(--accent) 22%, transparent)}\n\n\n        /* v4: reference look (the Movies and TV page). Big centred title, a pill search,\n           a pill switcher, then a card grid. Colours all come from the theme variables. */\n        body{--yt-r:20px;--yt-rs:12px;--yt-fg-3:color-mix(in srgb,var(--text-2) 78%,var(--bg));--yt-top:118px;background:var(--bg);color:var(--text)}\n        .yt-header{position:relative;z-index:100;background:transparent;border:0;flex-direction:column;justify-content:center;height:auto;padding:48px 16px 18px;gap:24px}\n        .yt-logo{gap:0}\n        .yt-title{margin:0;font-size:36px;line-height:1.15;font-weight:400;letter-spacing:-.02em;color:var(--bright-text);white-space:nowrap}\n        .yt-title i{font-style:normal;font-weight:300}\n        .yt-search-wrap{flex:none;width:min(612px,100%);max-width:none;margin:0;position:relative}\n        .yt-search-box{border:1px solid var(--border-3);border-radius:999px;background:var(--bg-2);transition:background .2s,border-color .2s}\n        .yt-search-box:focus-within{background:var(--bg-3);border-color:var(--border-2)}\n        .yt-search-box input{padding:11px 52px 11px 20px;font-size:14px;color:var(--text)}\n        .yt-search-box input::placeholder{color:var(--yt-fg-3)}\n        .yt-search-box input::-webkit-search-cancel-button{filter:invert(.6)}\n        .yt-search-btn{position:absolute;right:5px;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;border-radius:50%;background:transparent}\n        .yt-search-btn:hover{background:var(--bg-4)}\n        .yt-search-btn svg{fill:var(--text-2)}\n        .yt-user-btn{position:absolute;top:16px;right:16px;width:42px;height:42px;border-radius:50%;background:var(--bg-2);border:1px solid var(--border-3);color:var(--text-2)}\n        .yt-user-btn:hover{background:var(--bg-3);color:var(--bright-text)}\n        .yt-user-btn.logged-in{background:var(--accent);color:#fff;border-color:transparent;font-size:15px}\n\n        .yt-nav{position:relative;top:auto;justify-content:safe center;gap:6px;padding:6px 16px;border:0;background:transparent}\n        .yt-nav-item{border:0;border-radius:999px;padding:9px 16px;font-size:14px;color:var(--text);background:var(--bg-2);transition:background .2s,color .2s,box-shadow .2s}\n        .yt-nav-item:hover{background:var(--bg-3);color:var(--bright-text)}\n        .yt-nav-item.active{background:var(--accent);color:#fff;border:0;box-shadow:0 0 15px var(--accent-glow)}\n        .yt-nav-item svg{width:16px;height:16px}\n        .yt-nav-item:focus-visible{border-radius:999px;outline-offset:2px}\n\n        .yt-chips{justify-content:safe center;padding:12px 16px 4px;max-width:1400px;margin:0 auto}\n        .yt-chip{border-radius:999px;background:var(--bg-2);border:1px solid var(--border-3);color:var(--text-2);padding:7px 16px}\n        .yt-chip:hover{background:var(--bg-3);color:var(--bright-text)}\n        .yt-chip.active{background:var(--accent-glow);border-color:color-mix(in srgb,var(--accent) 55%,transparent);color:var(--accent)}\n\n        .yt-main{padding:0 24px 100px}\n        .yt-section-title{font-size:20px;color:var(--bright-text);margin:28px 0 16px}\n        .yt-section-title svg{color:var(--accent);fill:var(--accent)}\n        .yt-grid{gap:16px}\n        .yt-card{padding:0;border-radius:var(--yt-r);transition:scale .2s}\n        .yt-card:hover{transform:none;background:transparent;scale:1.02}\n        .yt-thumb-wrap{border-radius:var(--yt-r);background:var(--bg-3)}\n        .yt-thumb-wrap::after{content:\"\";position:absolute;inset:0;background:rgba(0,0,0,0);transition:background .2s;pointer-events:none}\n        .yt-card:hover .yt-thumb-wrap::after{background:rgba(0,0,0,.25)}\n        .yt-card:hover .yt-thumb-wrap img{transform:none}\n        .yt-dur-badge{background:var(--bg-5);color:#fff;border-radius:999px;padding:3px 8px;z-index:1}\n        .yt-card-info{padding:10px 4px 4px}\n        .yt-card-title{font-weight:600;color:var(--bright-text)}\n\n        .yt-channel-shelf,.yt-poll-card{background:var(--bg-2);border:1px solid var(--border-3);border-radius:var(--yt-r);padding:25px}\n        .yt-ch-sub-btn,.yt-action-btn,.yt-filter-btn,.yt-library-tab{border-radius:999px}\n        .yt-ch-sub-btn{background:var(--accent);color:#fff;border-color:transparent;box-shadow:0 0 15px var(--accent-glow)}\n        .yt-ch-sub-btn:hover{background:var(--accent-2)}\n        .yt-ch-sub-btn.subbed{background:var(--bg-3);color:var(--text-2);border-color:var(--border-3);box-shadow:none}\n        .yt-ch-vid-thumb{border-radius:var(--yt-rs)}\n        .yt-poll-option{border-radius:var(--yt-rs);background:var(--bg-3);border-color:var(--border-3)}\n        .yt-poll-option:hover{background:var(--bg-4)}\n        .yt-short-thumb{border-radius:var(--yt-r);border-color:var(--border-3)}\n        .yt-short-card{transition:scale .2s}\n        .yt-short-card:hover{transform:none;scale:1.02}\n\n        .yt-library-tab.active,.yt-filter-btn.active{background:var(--accent);color:#fff;border-color:transparent}\n        .yt-filter-dropdown{border-radius:14px;padding:6px;border-color:var(--border-3)}\n        .yt-filter-option{border-radius:10px}\n        .yt-filter-option.selected{color:var(--accent)}\n        .yt-action-btn{background:var(--bg-2);border-color:var(--border-3);color:var(--text)}\n        .yt-action-btn:hover{background:var(--bg-3);color:var(--bright-text)}\n        .yt-action-btn.liked,.yt-action-btn.looping{background:var(--accent-glow);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 45%,transparent)}\n        .yt-action-btn.liked svg,.yt-action-btn.looping svg{fill:var(--accent)}\n        .yt-action-btn svg{fill:currentColor}\n        .yt-watch-player{border-radius:var(--yt-r);border-color:var(--border-3)}\n        .yt-watch-desc{background:var(--bg-2);border-color:var(--border-3);border-radius:14px}\n        .yt-watch-title{color:var(--bright-text);font-size:22px}\n        .yt-watch-channel{border-color:var(--border-3)}\n        .yt-comment{border-color:var(--border-4)}\n        .yt-hist-card{border-radius:14px}\n        .yt-hist-card:hover{background:var(--bg-2);outline:1px solid var(--border-3);outline-offset:-1px}\n        .yt-hist-thumb{border-radius:var(--yt-rs)}\n        .yt-shorts-mute,.yt-shorts-actions button{border-radius:50%;background:var(--bg-3);border-color:var(--border-3)}\n        .yt-shorts-actions button:hover{background:var(--bg-4)}\n        .yt-shorts-actions button svg{fill:var(--text)}\n        .yt-shorts-video-wrap{border-radius:var(--yt-r);border-color:var(--border-3)}\n        .yt-progress-bar{height:3px;box-shadow:0 0 15px var(--accent-glow)}\n        .yt-skel{background:linear-gradient(90deg,var(--bg-2) 0%,var(--bg-4) 50%,var(--bg-2) 100%);background-size:400px 100%}\n        .yt-skel-thumb{border-radius:var(--yt-r)}\n        .yt-skel-short{border-radius:var(--yt-r)}\n        .yt-for-you{border-radius:999px}\n        .yt-empty{color:var(--text-2);font-size:15px}\n        .yt-back-btn{color:var(--accent)}\n        .yt-back-btn:hover{color:var(--accent-2)}\n\n        /* watch and shorts need the room: fold the hero into one compact row */\n        body:has(#pageShorts:not([hidden])),body:has(#pageWatch:not([hidden])){--yt-top:124px}\n        body:has(#pageShorts:not([hidden])) .yt-header,body:has(#pageWatch:not([hidden])) .yt-header{flex-direction:row;padding:12px 70px 4px 16px;gap:18px}\n        body:has(#pageShorts:not([hidden])) .yt-title,body:has(#pageWatch:not([hidden])) .yt-title{font-size:22px}\n        body:has(#pageShorts:not([hidden])) .yt-search-wrap,body:has(#pageWatch:not([hidden])) .yt-search-wrap{flex:1;width:auto;max-width:612px;margin:0 auto}\n        body:has(#pageShorts:not([hidden])) .yt-user-btn,body:has(#pageWatch:not([hidden])) .yt-user-btn{top:12px}\n        .yt-shorts-page,.yt-shorts-item{height:calc(100vh - var(--yt-top));height:calc(100dvh - var(--yt-top))}\n\n        @media(max-width:680px){\n            .yt-header{padding:22px 12px 12px;gap:16px}\n            .yt-title{font-size:26px}\n            .yt-user-btn{top:10px;right:10px;width:38px;height:38px}\n            .yt-nav{justify-content:flex-start;padding:8px 12px}\n            .yt-nav-item{padding:8px 13px;font-size:13px}\n            .yt-chips{justify-content:flex-start}\n            .yt-main{padding:0 12px 100px}\n            body:has(#pageShorts:not([hidden])) .yt-title,body:has(#pageWatch:not([hidden])) .yt-title{display:none}\n            body:has(#pageShorts:not([hidden])) .yt-header,body:has(#pageWatch:not([hidden])) .yt-header{padding:10px 60px 4px 12px}\n            body:has(#pageShorts:not([hidden])) .yt-user-btn,body:has(#pageWatch:not([hidden])) .yt-user-btn{top:10px}\n        }\n\n        [hidden]{display:none!important}\n    </style><link rel=\"stylesheet\" href=\"/src/css/nocturne-glide.css?v=mxsdo88d\"><style>#bgCanvas{position:fixed;inset:0;z-index:0;pointer-events:none}#bgAurora{position:fixed;inset:0;z-index:0;pointer-events:none;opacity:0;transition:opacity 1.2s cubic-bezier(.22,.72,.14,1);filter:blur(44px);background:#05060d;will-change:transform,opacity;transform-origin:center center;backface-visibility:hidden}#bgAurora.active{opacity:1}#bgAurora.theme-aurora{background:radial-gradient(60% 50% at 18% 22%,rgba(155,218,176,.18),transparent 60%),radial-gradient(55% 50% at 82% 78%,rgba(149,200,224,.22),transparent 60%),radial-gradient(45% 40% at 62% 36%,rgba(184,176,218,.22),transparent 60%),#05060d;animation:nbgAur 36s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-nebula{background:radial-gradient(70% 60% at 22% 28%,rgba(190,110,210,.24),transparent 60%),radial-gradient(60% 55% at 78% 72%,rgba(110,110,230,.26),transparent 60%),radial-gradient(48% 42% at 50% 50%,rgba(220,140,200,.14),transparent 60%),#05060d;animation:nbgNeb 48s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-ocean{background:radial-gradient(65% 55% at 20% 25%,rgba(80,150,200,.26),transparent 60%),radial-gradient(55% 50% at 80% 75%,rgba(60,200,180,.22),transparent 60%),radial-gradient(45% 40% at 50% 55%,rgba(100,180,220,.18),transparent 60%),linear-gradient(180deg,#03060d 0%,#060d18 100%);animation:nbgOce 40s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-sunset{background:radial-gradient(70% 60% at 22% 78%,rgba(232,130,102,.22),transparent 60%),radial-gradient(60% 55% at 78% 28%,rgba(186,96,138,.28),transparent 60%),radial-gradient(50% 45% at 50% 50%,rgba(220,150,132,.16),transparent 60%),linear-gradient(180deg,#0d0612 0%,#1c0a1a 100%);animation:nbgSun 44s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-mono{background:radial-gradient(60% 50% at 30% 30%,rgba(200,200,222,.07),transparent 60%),radial-gradient(50% 45% at 70% 70%,rgba(180,180,210,.05),transparent 60%),linear-gradient(180deg,#0a0a10 0%,#050508 100%);animation:nbgMon 32s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-embers{background:radial-gradient(45% 40% at 24% 72%,rgba(224,112,60,.18),transparent 60%),radial-gradient(40% 35% at 76% 28%,rgba(204,80,52,.16),transparent 60%),radial-gradient(35% 30% at 60% 60%,rgba(232,142,80,.10),transparent 60%),linear-gradient(180deg,#0a0508 0%,#08060d 100%);animation:nbgEmb 34s cubic-bezier(.45,0,.55,1) infinite alternate}@keyframes nbgAur{0%{background-position:0% 0%,100% 100%,50% 50%;transform:translate3d(0,0,0) scale(1)}100%{background-position:8% 4%,92% 96%,48% 52%;transform:translate3d(-.6%,.4%,0) scale(1.015)}}@keyframes nbgNeb{0%{transform:translate3d(0,0,0) scale(1) rotate(0deg)}100%{transform:translate3d(-.4%,.3%,0) scale(1.02) rotate(.6deg)}}@keyframes nbgOce{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(-.8%,.5%,0) scale(1.018)}}@keyframes nbgSun{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(.4%,-.4%,0) scale(1.014)}}@keyframes nbgMon{0%{opacity:1;transform:scale(1)}100%{opacity:.86;transform:scale(1.01)}}@keyframes nbgEmb{0%{opacity:1;transform:translate3d(0,0,0) scale(1)}100%{opacity:.88;transform:translate3d(.3%,-.3%,0) scale(1.015)}}</style>");
(function(){try{var fstack=localStorage.getItem("nocturne-font-stack")||"";if(fstack){var fcss=localStorage.getItem("nocturne-font-css")||"";if(fcss&&!document.getElementById("nocFontLink")){var fl=document.createElement("link");fl.id="nocFontLink";fl.rel="stylesheet";fl.href="https://fonts.googleapis.com/css2?family="+fcss+"&display=swap";(document.head||document.documentElement).appendChild(fl)}document.documentElement.style.setProperty("--font",fstack)}var t=localStorage.getItem("nocturne-bg-theme")||"stars";var known=["aurora","nebula","ocean","sunset","mono","embers"];if(t!=="off"&&localStorage.getItem("nocturne-bgfx")==="0"){try{localStorage.setItem("nocturne-bgfx","1")}catch(e){}}function img(){var bimg=localStorage.getItem("nocturne-bg-image")||"";if(!bimg)return;var be=document.getElementById("__nocturneBg");if(!be){be=document.createElement("div");be.id="__nocturneBg";be.style.cssText="position:fixed;inset:0;z-index:0;pointer-events:none;background-position:center;background-size:cover;background-repeat:no-repeat;transition:opacity .2s,filter .2s";document.body.insertBefore(be,document.body.firstChild)}be.style.backgroundImage='url("'+bimg+'")';be.style.opacity=(parseInt(localStorage.getItem("nocturne-bg-opacity"),10)||100)/100;be.style.filter="blur("+(parseInt(localStorage.getItem("nocturne-bg-blur"),10)||0)+"px)"}function init(){img();var c=document.getElementById("bgCanvas");var fx=localStorage.getItem("nocturne-bgfx");if(t!=="off"&&fx==="0"){fx="1";try{localStorage.setItem("nocturne-bgfx","1")}catch(e){}}if(t==="off"){if(c)c.style.display="none";return}if(!c){c=document.createElement("canvas");c.id="bgCanvas";c.className="visible";document.body.insertBefore(c,document.body.firstChild)}c.style.display="";if(!document.querySelector('script[src^="/src/js/wz6714.js"]')){var s=document.createElement("script");s.src="/src/js/wz6714.js";s.defer=true;document.head.appendChild(s)}}if(document.body)init();else document.addEventListener("DOMContentLoaded",init)}catch(e){}})();
;
document.write("<link rel=\"stylesheet\" href=\"/src/css/island.css?v=mxsdref7\"><script src=\"/src/js/ph4529.js?v=fec9595955c2\" defer></script><script src=\"/src/js/pq6152.js?v=7ef1e30cadc6\" defer></script><script type=\"module\" src=\"/src/js/mp4275.js\"></script>");