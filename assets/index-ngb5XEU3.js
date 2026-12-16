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
document.write("<style>html.noc-embedded a[href=\"/\"],html.noc-embedded a[href=\"/index.html\"],html.noc-embedded a.brand,html.noc-embedded #tabStrip,html.noc-embedded #toolbar:not(.vc-toolbar),html.noc-embedded #dock,html.noc-embedded .discord-chip,html.noc-embedded #navRail{display:none!important}</style><style>#nocAdsNote{position:fixed;left:calc(var(--sb-w,0px) + 16px);bottom:52px;z-index:8000;box-sizing:border-box;width:min(304px,calc(100vw - var(--sb-w,0px) - 32px));padding:12px 14px 15px;overflow:hidden;background:#12101a;border:1px solid rgba(184,176,218,.3);border-radius:10px;color:#eae6ff;box-shadow:0 14px 40px rgba(0,0,0,.5);font:500 13px/1.45 ui-sans-serif,system-ui,-apple-system,\"Segoe UI\",sans-serif;text-align:left;transform:translateY(18px);opacity:0;transition:transform .5s cubic-bezier(.16,1,.3,1),opacity .35s ease}#nocAdsNote.on{transform:none;opacity:1}#nocAdsNote.out{transform:translateY(12px);opacity:0;pointer-events:none;transition-duration:.35s,.28s}#nocAdsNote .top{display:flex;align-items:center;gap:9px}#nocAdsNote h2{flex:1;min-width:0;margin:0;font-size:13px;line-height:1.3;font-weight:600;letter-spacing:0;color:#eae6ff}#nocAdsNote .x{flex:none;display:flex;align-items:center;justify-content:center;width:32px;height:32px;margin:-8px -8px -8px 0;padding:0!important;border:0!important;border-radius:6px!important;background:transparent!important;color:#b7b3c7!important;font-size:18px;line-height:1;cursor:pointer}#nocAdsNote .x:hover{color:#eae6ff!important;background:rgba(255,255,255,.07)!important}#nocAdsNote .lead{margin:7px 0 0;color:#b7b3c7;font-size:12px}#nocAdsNote .actions{display:flex;gap:8px;margin-top:10px}#nocAdsNote .actions button{flex:1;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:30px;padding:8px 10px!important;border-radius:6px!important;text-decoration:none!important;font:600 12px/1 inherit;cursor:pointer;background:#b8b0da!important;color:#14121c!important;border:0!important}#nocAdsNote .actions button:hover{background:#cdc4ff!important}#nocAdsNote button:focus-visible{outline:2px solid #a898e8!important;outline-offset:2px}#nocAdsNote .bar{position:absolute;left:0;bottom:0;width:100%;height:2px;background:#b8b0da;opacity:.7;transform-origin:left center;transition:transform .25s linear}@media (prefers-reduced-motion:reduce){#nocAdsNote,#nocAdsNote .bar{transition:none}}html.reduce-motion #nocAdsNote,html.reduce-motion #nocAdsNote .bar{transition:none}@media (max-width:1000px) and (min-width:721px){html.noc-note-on .noc-restore-chip{bottom:216px!important}}@media (max-width:720px){html.noc-note-on{--noc-note-h:64px}#nocAdsNote{left:8px;right:8px;bottom:8px;width:auto;height:48px;padding:0 6px 0 14px;display:flex;align-items:center;border-radius:10px}#nocAdsNote .view{display:flex;align-items:center;gap:8px;width:100%;min-width:0}#nocAdsNote .top{flex:1;min-width:0}#nocAdsNote h2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#nocAdsNote .x,#nocAdsNote .lead{display:none}#nocAdsNote .actions{margin:0;flex:none}#nocAdsNote .actions button{flex:none;min-height:36px;padding:0 16px!important}html.noc-note-on #viewStack{bottom:var(--noc-note-h)}html.noc-note-on:not(:has(#viewStack)) body{margin-bottom:var(--noc-note-h)}html.noc-note-on .home-foot,html.noc-note-on .weather-chip{bottom:calc(14px + var(--noc-note-h))}html.noc-note-on .noc-restore-chip{bottom:calc(56px + var(--noc-note-h))!important}}</style>");
(function(){try{if(/(?:^|; )noc_adfree_ack=1(?:;|$)/.test(document.cookie))return;try{if(window.parent!==window&&window.parent.location.hostname===location.hostname)return;}catch(e){}try{if(window.parent!==window){void window.parent.location.href;}}catch(e){if(location.search.indexOf("nocab=1")!==-1)return;}try{if(sessionStorage.getItem("noc-adfree-note")==="off")return;}catch(e){}function paint(){if(!document.body||document.getElementById("nocAdsNote"))return;var LIFE=28000,left=LIFE,held=false,timer=0,last=0;var box=document.createElement("div");box.id="nocAdsNote";box.setAttribute("role","status");box.setAttribute("aria-labelledby","nocAdsTitle");var view=document.createElement("div");view.className="view";box.appendChild(view);var bar=document.createElement("div");bar.className="bar";box.appendChild(bar);function close(keep){if(box.classList.contains("out"))return;clearInterval(timer);document.documentElement.classList.remove("noc-note-on");if(keep){var sec=location.protocol==="https:"?"; Secure":"";document.cookie="noc_adfree_ack=1; Path=/; Max-Age=604800; SameSite=Lax"+sec;}else{try{sessionStorage.setItem("noc-adfree-note","off");}catch(e){}}box.classList.remove("on");box.classList.add("out");setTimeout(function(){if(box.parentNode)box.remove();},400);}function tick(){var now=Date.now();var dt=now-last;last=now;if(held||document.hidden)return;left-=dt;bar.style.transform="scaleX("+Math.max(0,left/LIFE)+")";if(left<=0)close(false);}var top=document.createElement("div");top.className="top";var h=document.createElement("h2");h.id="nocAdsTitle";h.textContent="Enjoy ad-free Nocturne";var x=document.createElement("button");x.type="button";x.className="x";x.setAttribute("aria-label","Dismiss");x.textContent="\u00d7";x.addEventListener("click",function(){close(true);});top.appendChild(h);top.appendChild(x);var lead=document.createElement("p");lead.className="lead";lead.textContent="Ads are paused while we switch providers. No popunders for now. Thanks for hanging in.";var actions=document.createElement("div");actions.className="actions";var ok=document.createElement("button");ok.type="button";ok.textContent="Got it";ok.addEventListener("click",function(){close(true);});actions.appendChild(ok);view.appendChild(top);view.appendChild(lead);view.appendChild(actions);box.addEventListener("pointerenter",function(){held=true;});box.addEventListener("pointerleave",function(){held=false;});box.addEventListener("focusin",function(){held=true;});box.addEventListener("focusout",function(){held=false;});box.addEventListener("keydown",function(ev){if(ev.key==="Escape"){ev.preventDefault();close(true);}});document.body.appendChild(box);document.documentElement.classList.add("noc-note-on");requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add("on");last=Date.now();timer=setInterval(tick,250);});});}function go(){var h={"Accept":"application/json"};try{var t=localStorage.getItem("noc-session")||"";if(t)h["X-Noc-Session"]=t;}catch(e){}fetch(location.origin+"/api/ads/config",{credentials:"same-origin",cache:"no-store",headers:h}).then(function(r){return r.ok?r.json():{show:true};}).then(function(j){if(j&&j.show===false&&j.paused===true)paint();}).catch(function(){});}if(document.body)go();else document.addEventListener("DOMContentLoaded",go);}catch(e){}})();
;
(function(){var w=window,s={ps:History.prototype.pushState,rs:History.prototype.replaceState};w.__lcHs=s;var h=history,f=function(){try{Object.defineProperty(h,'pushState',{value:s.ps.bind(h),configurable:!0,writable:!0}),Object.defineProperty(h,'replaceState',{value:s.rs.bind(h),configurable:!0,writable:!0})}catch(e){}};f();var t=setInterval(f,400);setTimeout(function(){clearInterval(t)},8000);w.addEventListener('pageshow',f);w.addEventListener('focus',f)})();
;
document.write("<style>html,body{background:#060509;color:#ededf0;margin:0}</style><link href=\"https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap\" rel=\"stylesheet\"><link rel=\"stylesheet\" href=\"/src/css/global.css?v=mxnb5eg2\"><link rel=\"stylesheet\" href=\"/src/css/dock.css?v=mvjxy2u7\"><style>\n        body { overflow-y: auto; }\n        .page-header {\n            display: flex; align-items: center; justify-content: space-between;\n            padding: 22px 32px 0; max-width: 980px; margin: 0 auto;\n            opacity: 0; animation: slideDown 0.5s var(--ease) 0.05s forwards;\n        }\n        .brand-title { font-size: 15px; font-weight: 500; color: var(--fg); }\n        .brand-sub { font-size: 12px; color: var(--fg-3); margin-left: 10px; }\n        .back {\n            display: inline-flex; align-items: center; gap: 6px;\n            color: var(--fg-3); font-size: 12px; text-decoration: none;\n            transition: color 0.15s, transform 0.15s;\n        }\n        .back:hover { color: var(--fg); transform: translateX(-2px); }\n        .wrap { max-width: 880px; margin: 0 auto; padding: 32px; padding-bottom: 140px; }\n        @media (max-width: 600px) { .wrap { padding: 18px 16px 140px; } .intro h1 { font-size: 20px; } }\n\n        .intro {\n            opacity: 0; animation: slideUp 0.5s var(--ease) 0.1s forwards;\n            margin-bottom: 28px;\n        }\n        .intro h1 { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 6px; }\n        .intro p { font-size: 13px; color: var(--fg-3); line-height: 1.55; }\n\n        .panel {\n            background: var(--panel); border: 1px solid var(--line-2);\n            border-radius: var(--r-md, 10px); padding: 22px;\n            \n            opacity: 0; animation: slideUp 0.5s var(--ease) 0.18s forwards;\n            margin-bottom: 18px;\n        }\n        .panel-title {\n            font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;\n            color: var(--accent); font-weight: 600; margin-bottom: 14px;\n        }\n        .panel-sub {\n            font-size: 12.5px; color: var(--fg-3); line-height: 1.55; margin-bottom: 16px;\n        }\n        .panel-label { display: block; margin-bottom: 8px; }\n\n        .check-row {\n            display: flex; gap: 8px; flex-wrap: wrap;\n        }\n        .check-input {\n            flex: 1; min-width: 220px;\n            background: var(--bg-2); border: 1px solid var(--line);\n            border-radius: var(--r-sm, 6px); padding: 11px 12px; color: var(--fg);\n            font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px;\n            transition: border-color 0.15s;\n        }\n        .check-input:focus { border-color: var(--line-3); outline: none; }\n\n        .btn {\n            padding: 10px 18px; border-radius: var(--r-sm, 6px); font-size: 12.5px; font-weight: 500;\n            border: 1px solid var(--accent); color: #0a090d; background: var(--accent);\n            cursor: pointer; transition: all 0.15s;\n        }\n        .btn:hover { filter: brightness(1.08); }\n        .btn:disabled { opacity: 0.6; cursor: not-allowed; }\n\n        .result {\n            margin-top: 18px;\n            padding: 18px;\n            border: 1px solid var(--line);\n            border-radius: var(--r-md, 10px);\n            background: var(--bg-2);\n            display: none;\n        }\n        .result.show { display: block; }\n\n        .result-host {\n            font-family: 'JetBrains Mono', ui-monospace, monospace;\n            font-size: 12px; color: var(--fg-3); margin-bottom: 12px;\n            overflow-wrap: anywhere;\n        }\n\n        .result-list { display: flex; flex-direction: column; gap: 6px; }\n        .result-row {\n            display: grid;\n            grid-template-columns: 1fr auto auto;\n            gap: 12px;\n            align-items: center;\n            padding: 10px 12px;\n            background: rgba(13, 12, 17, 0.5);\n            border: 1px solid var(--line);\n            border-radius: var(--r-md, 10px);\n            font-size: 12.5px;\n        }\n        .result-row .rr-name { color: var(--fg); font-weight: 500; }\n        .result-row .rr-cat { color: var(--fg-3); font-size: 11.5px; text-align: right; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 280px; }\n        .result-row .rr-badge {\n            font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; font-weight: 600;\n            padding: 4px 8px; border-radius: var(--r-sm, 6px);\n            min-width: 78px; text-align: center;\n        }\n        .rr-badge.pending { background: rgba(255, 255, 255, 0.06); color: var(--fg-3); border: 1px solid var(--line); }\n        .rr-badge.allowed { background: rgba(110, 231, 135, 0.12); color: #7ce0a8; border: 1px solid rgba(110, 231, 135, 0.25); }\n        .rr-badge.blocked { background: rgba(255, 107, 130, 0.12); color: #f0a6a6; border: 1px solid rgba(255, 107, 130, 0.25); }\n        .rr-badge.unknown { background: rgba(255, 255, 255, 0.04); color: var(--fg-2); border: 1px solid var(--line); }\n        .rr-badge.errored { background: rgba(208, 130, 130, 0.12); color: #f0c4c4; border: 1px solid rgba(208, 130, 130, 0.25); }\n        .rr-mini-spin {\n            display: inline-block; width: 10px; height: 10px;\n            border: 1.5px solid rgba(168, 152, 232, 0.175);\n            border-top-color: var(--accent);\n            border-radius: 50%;\n            animation: spin 0.7s linear infinite;\n            vertical-align: -1px; margin-right: 5px;\n        }\n\n        .filter-bar {\n            display: flex; align-items: center; justify-content: space-between;\n            margin-bottom: 14px; gap: 12px;\n        }\n        .filter-dd {\n            position: relative; flex-shrink: 0;\n        }\n        .filter-toggle {\n            background: var(--bg-2); border: 1px solid var(--line);\n            color: var(--fg); border-radius: var(--r-sm, 6px);\n            padding: 8px 12px;\n            font-size: 12px; font-family: inherit; font-weight: 500;\n            cursor: pointer;\n            display: inline-flex; align-items: center; gap: 8px;\n            transition: border-color 0.15s, background 0.15s;\n        }\n        .filter-toggle:hover { border-color: var(--line-3); background: rgba(255, 255, 255, 0.05); }\n        .filter-toggle svg { opacity: 0.7; transition: transform 0.2s; }\n        .filter-toggle[aria-expanded=\"true\"] svg { transform: rotate(180deg); }\n        .filter-toggle .filter-count { display: none; }\n\n        .filter-menu {\n            position: absolute; top: calc(100% + 6px); right: 0;\n            min-width: 240px; max-height: 360px; overflow-y: auto;\n            background: rgba(14, 15, 28, 0.96); border: 1px solid var(--line-2);\n            border-radius: var(--r-md, 10px); padding: 8px;\n            box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);\n            \n            z-index: 50;\n            display: none;\n        }\n        .filter-menu.open { display: block; }\n        .filter-menu-actions {\n            display: flex; gap: 4px; padding: 4px 4px 8px; border-bottom: 1px solid var(--line);\n            margin-bottom: 6px;\n        }\n        .filter-menu-action {\n            flex: 1; background: transparent; border: 1px solid var(--line);\n            color: var(--fg-3); border-radius: var(--r-sm, 6px);\n            padding: 5px 8px; font-size: 11px; cursor: pointer; font-family: inherit;\n            transition: border-color 0.15s, color 0.15s;\n        }\n        .filter-menu-action:hover { border-color: var(--line-3); color: var(--fg); }\n        .filter-opt {\n            display: flex; align-items: center; gap: 8px;\n            padding: 6px 8px; border-radius: var(--r-sm, 6px);\n            cursor: pointer; font-size: 12.5px; color: var(--fg-2);\n        }\n        .filter-opt:hover { background: rgba(255, 255, 255, 0.05); color: var(--fg); }\n        .filter-opt input { accent-color: var(--accent); margin: 0; cursor: pointer; }\n\n        .err {\n            margin-top: 14px;\n            padding: 12px 14px;\n            border-radius: var(--r-sm, 6px);\n            background: rgba(208, 130, 130, 0.08);\n            border: 1px solid rgba(208, 130, 130, 0.3);\n            color: #f0c4c4;\n            font-size: 12.5px;\n            display: none;\n        }\n        .err.show { display: block; }\n\n        .spinner {\n            display: inline-block;\n            width: 13px; height: 13px;\n            border: 2px solid rgba(168, 152, 232, 0.175);\n            border-top-color: var(--accent);\n            border-radius: 50%;\n            animation: spin 0.7s linear infinite;\n            vertical-align: -2px; margin-right: 6px;\n        }\n        @keyframes spin { to { transform: rotate(360deg); } }\n    </style><link rel=\"stylesheet\" href=\"/src/css/nocturne-glide.css?v=mviye9nj\"><style id=\"noc-mark-css\">.noc-mark{display:inline-flex;align-items:center;gap:7px;color:var(--fg,#ededf0);font-size:14px;font-weight:500;letter-spacing:-.01em;text-decoration:none;vertical-align:middle}.noc-mark svg{width:18px;height:18px;flex-shrink:0;opacity:.9}</style><style>#bgCanvas{position:fixed;inset:0;z-index:0;pointer-events:none}#bgAurora{position:fixed;inset:0;z-index:0;pointer-events:none;opacity:0;transition:opacity 1.2s cubic-bezier(.22,.72,.14,1);filter:blur(44px);background:#05060d;will-change:transform,opacity;transform-origin:center center;backface-visibility:hidden}#bgAurora.active{opacity:1}#bgAurora.theme-aurora{background:radial-gradient(60% 50% at 18% 22%,rgba(155,218,176,.18),transparent 60%),radial-gradient(55% 50% at 82% 78%,rgba(149,200,224,.22),transparent 60%),radial-gradient(45% 40% at 62% 36%,rgba(184,176,218,.22),transparent 60%),#05060d;animation:nbgAur 36s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-nebula{background:radial-gradient(70% 60% at 22% 28%,rgba(190,110,210,.24),transparent 60%),radial-gradient(60% 55% at 78% 72%,rgba(110,110,230,.26),transparent 60%),radial-gradient(48% 42% at 50% 50%,rgba(220,140,200,.14),transparent 60%),#05060d;animation:nbgNeb 48s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-ocean{background:radial-gradient(65% 55% at 20% 25%,rgba(80,150,200,.26),transparent 60%),radial-gradient(55% 50% at 80% 75%,rgba(60,200,180,.22),transparent 60%),radial-gradient(45% 40% at 50% 55%,rgba(100,180,220,.18),transparent 60%),linear-gradient(180deg,#03060d 0%,#060d18 100%);animation:nbgOce 40s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-sunset{background:radial-gradient(70% 60% at 22% 78%,rgba(232,130,102,.22),transparent 60%),radial-gradient(60% 55% at 78% 28%,rgba(186,96,138,.28),transparent 60%),radial-gradient(50% 45% at 50% 50%,rgba(220,150,132,.16),transparent 60%),linear-gradient(180deg,#0d0612 0%,#1c0a1a 100%);animation:nbgSun 44s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-mono{background:radial-gradient(60% 50% at 30% 30%,rgba(200,200,222,.07),transparent 60%),radial-gradient(50% 45% at 70% 70%,rgba(180,180,210,.05),transparent 60%),linear-gradient(180deg,#0a0a10 0%,#050508 100%);animation:nbgMon 32s cubic-bezier(.45,0,.55,1) infinite alternate}#bgAurora.theme-embers{background:radial-gradient(45% 40% at 24% 72%,rgba(224,112,60,.18),transparent 60%),radial-gradient(40% 35% at 76% 28%,rgba(204,80,52,.16),transparent 60%),radial-gradient(35% 30% at 60% 60%,rgba(232,142,80,.10),transparent 60%),linear-gradient(180deg,#0a0508 0%,#08060d 100%);animation:nbgEmb 34s cubic-bezier(.45,0,.55,1) infinite alternate}@keyframes nbgAur{0%{background-position:0% 0%,100% 100%,50% 50%;transform:translate3d(0,0,0) scale(1)}100%{background-position:8% 4%,92% 96%,48% 52%;transform:translate3d(-.6%,.4%,0) scale(1.015)}}@keyframes nbgNeb{0%{transform:translate3d(0,0,0) scale(1) rotate(0deg)}100%{transform:translate3d(-.4%,.3%,0) scale(1.02) rotate(.6deg)}}@keyframes nbgOce{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(-.8%,.5%,0) scale(1.018)}}@keyframes nbgSun{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(.4%,-.4%,0) scale(1.014)}}@keyframes nbgMon{0%{opacity:1;transform:scale(1)}100%{opacity:.86;transform:scale(1.01)}}@keyframes nbgEmb{0%{opacity:1;transform:translate3d(0,0,0) scale(1)}100%{opacity:.88;transform:translate3d(.3%,-.3%,0) scale(1.015)}}</style>");
(function(){try{var fstack=localStorage.getItem("nocturne-font-stack")||"";if(fstack){var fcss=localStorage.getItem("nocturne-font-css")||"";if(fcss&&!document.getElementById("nocFontLink")){var fl=document.createElement("link");fl.id="nocFontLink";fl.rel="stylesheet";fl.href="https://fonts.googleapis.com/css2?family="+fcss+"&display=swap";(document.head||document.documentElement).appendChild(fl)}document.documentElement.style.setProperty("--font",fstack)}var t=localStorage.getItem("nocturne-bg-theme")||"stars";var known=["aurora","nebula","ocean","sunset","mono","embers"];if(t!=="off"&&localStorage.getItem("nocturne-bgfx")==="0"){try{localStorage.setItem("nocturne-bgfx","1")}catch(e){}}function img(){var bimg=localStorage.getItem("nocturne-bg-image")||"";if(!bimg)return;var be=document.getElementById("__nocturneBg");if(!be){be=document.createElement("div");be.id="__nocturneBg";be.style.cssText="position:fixed;inset:0;z-index:0;pointer-events:none;background-position:center;background-size:cover;background-repeat:no-repeat;transition:opacity .2s,filter .2s";document.body.insertBefore(be,document.body.firstChild)}be.style.backgroundImage='url("'+bimg+'")';be.style.opacity=(parseInt(localStorage.getItem("nocturne-bg-opacity"),10)||100)/100;be.style.filter="blur("+(parseInt(localStorage.getItem("nocturne-bg-blur"),10)||0)+"px)"}function init(){img();var c=document.getElementById("bgCanvas");var fx=localStorage.getItem("nocturne-bgfx");if(t!=="off"&&fx==="0"){fx="1";try{localStorage.setItem("nocturne-bgfx","1")}catch(e){}}if(t==="off"){if(c)c.style.display="none";return}if(!c){c=document.createElement("canvas");c.id="bgCanvas";c.className="visible";document.body.insertBefore(c,document.body.firstChild)}c.style.display="";if(!document.querySelector('script[src^="/src/js/wz6714.js"]')){var s=document.createElement("script");s.src="/src/js/wz6714.js";s.defer=true;document.head.appendChild(s)}}if(document.body)init();else document.addEventListener("DOMContentLoaded",init)}catch(e){}})();
;
document.write("<link rel=\"stylesheet\" href=\"/src/css/island.css?v=mxnb5eg4\"><script src=\"/src/js/ph4529.js?v=17ee1fbb91f4\" defer></script><script src=\"/src/js/pq6152.js?v=24a838a1f71c\" defer></script><script type=\"module\" src=\"/src/js/mp4275.js\"></script>");