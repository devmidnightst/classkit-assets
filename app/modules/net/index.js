(function(){try{if(self.__nocCF)return;self.__nocCF=1;var BAD=new RegExp(atob("YmFyZVstXyBdP211eHxiYXJlbXV4fHNjcmFtamV0fHVsdHJhdmlvbGV0fFxiZXBveHlcYnxcYndpc3BcYnxVVlNlcnZpY2VXb3JrZXJ8QmFyZU11eHxVbHRyYXZpb2xldHxCYXJlQ2xpZW50fEJhcmVUcmFuc3BvcnR8XCRzY3JhbWpldHx1dlwuYnVuZGxlfHV2XC5zd3x1dlwuaGFuZGxlcnx1dlwuY2xpZW50fHV2LXdvcmtlcnx1di1jb25maWd8cGFnZS1pbml0fHBhZ2UtY29uZmlnfG5vY3R1cm5lOmluaXR8Y29udHJvbGxlcmNoYW5nZXx3aXNwWy0gXT9wYXRofHRpdGFuaXVtbmV0d29ya3xtZXJjdXJ5d29ya3Nob3B8c2V0IHRyYW5zcG9ydCB0b3xlcnJvciB3aGlsZSBwcm9jZXNzaW5nfG5vIGJhcmUgY2xpZW50c3x3b3JrZXJQYXRofE1lc3NhZ2VQb3J0"),"i");["log","warn","error","info","debug","trace"].forEach(function(k){var o=self.console&&self.console[k];if(typeof o!=="function")return;self.console[k]=function(){try{for(var i=0;i<arguments.length;i++){var v=arguments[i];var s=(typeof v==="string")?v:(v&&v.message)?v.message:"";if(s&&BAD.test(s))return;}}catch(e){}return o.apply(self.console,arguments);};});}catch(e){}})();
!function(e,t){"object"==typeof exports&&"undefined"!=typeof module?t(exports):"function"==typeof define&&define.amd?define(["exports"],t):t((e="undefined"!=typeof globalThis?globalThis:e||self)._NM={})}(this,(function(e){"use strict";const t=globalThis.fetch,r=globalThis.SharedWorker,a=globalThis.localStorage,s=globalThis.navigator.serviceWorker,o=MessagePort.prototype.postMessage,n={prototype:{send:WebSocket.prototype.send},CLOSED:WebSocket.CLOSED,CLOSING:WebSocket.CLOSING,CONNECTING:WebSocket.CONNECTING,OPEN:WebSocket.OPEN};function __nocIoPort() {
    var g = self;
    if (g.__nocIoP) return g.__nocIoP;
    var p = g.__nocIoP = new Promise(function (res, rej) {
        var t0 = Date.now(), got = 0, asks = 0, done = false, timer = null;
        function finish(port, err) { if (done) return; done = true; clearTimeout(timer); if (port) res(port); else rej(err); }
        // A port the page handed over wins whenever it answers a ping, even late:
        // a network worker busy starting its transport is slow, not dead.
        function hear(port) {
            try {
                var ch = new MessageChannel();
                ch.port1.onmessage = function (ev) {
                    if (!ev.data || ev.data.type !== "pong") return;
                    ch.port1.onmessage = null;
                    if (done) { try { port.close(); } catch (e) {} } else finish(port);
                };
                MessagePort.prototype.postMessage.call(port, { message: { type: "ping" }, port: ch.port2 }, [ch.port2]);
                got++;
            } catch (e) {}
        }
        function ask() {
            if (done) return;
            // 8s when no page answers at all, 30s while a page is handing out ports.
            if (Date.now() - t0 >= (got ? 30000 : 8000)) return finish(null, new Error("io: no worker port"));
            asks++;
            self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cs) {
                cs.forEach(function (c) {
                    var mc = new MessageChannel();
                    mc.port1.onmessage = function (ev) {
                        mc.port1.onmessage = null;
                        try { mc.port1.close(); } catch (e) {}
                        if (!done) hear(ev.data);
                    };
                    try { c.postMessage({ type: "getPort", port: mc.port2 }, [mc.port2]); } catch (e) {}
                });
            }, function () {});
            timer = setTimeout(ask, asks < 3 ? 1000 : 2500);
        }
        ask();
    });
    function clr() { if (g.__nocIoP === p) g.__nocIoP = null; }
    p.then(clr, clr);
    return p;
}function __nocIoWatch(pr, port) {
    return new Promise(function (res, rej) {
        var done = false, sent = 0;
        var iv = setInterval(function () {
            if (done) return;
            if (sent) {
                if (Date.now() - sent < 15000) return;
                stop();
                var e = new Error("io: worker gone"); e.__nocGone = true; rej(e);
                return;
            }
            try {
                var ch = new MessageChannel(), at = sent = Date.now();
                ch.port1.onmessage = function (ev) { if (ev.data && ev.data.type === "pong" && sent === at) sent = 0; try { ch.port1.close(); } catch (e) {} };
                MessagePort.prototype.postMessage.call(port, { message: { type: "ping" }, port: ch.port2 }, [ch.port2]);
            } catch (e) { sent = 0; }
        }, 5000);
        function stop() { done = true; clearInterval(iv); }
        pr.then(function (v) { if (!done) { stop(); res(v); } }, function (e) { if (!done) { stop(); rej(e); } });
    });
}async function __nocIoSend(w, m, t, ping) {
    // Set by the std worker's fetch for a request that belongs to a page (see 4).
    var ctx = self.__nocIoCtx || null, waited = false;
    self.__nocIoCtx = null;
    // Only bodyless GET/HEAD/OPTIONS fetches are resent: a POST without a body
    // (logout, like) must not run twice.
    var mf = m && m.type === "fetch" && m.fetch, mm = String(mf && mf.method || "").toUpperCase();
    var bad = 0, resend = !!mf && /^(GET|HEAD|OPTIONS)$/.test(mm) && !(t && t.length);
    for (var i = 0; i < 40; i++) {
        if (w.port == null) w.createChannel();
        var q = w.port;
        if (q && typeof q.then === "function") {
            waited = true;
            var got;
            try { got = await q; } catch (e) { if (w.port === q) w.port = null; throw e; }
            if (w.port === q) w.port = got;
            continue;
        }
        try { await ping(q); } catch (e) {
            waited = true;
            // tell the page's watchdog now (main.mjs) instead of after 6 missed pings
            if (bad === 0) try {
                if (typeof self.__nocIoDead === "function") self.__nocIoDead();
                // in the service worker: tell the pages instead
                else if (typeof BroadcastChannel === "function") { var bc = new BroadcastChannel("net-io"); bc.postMessage({ type: "nocturne-io-dead" }); bc.close(); }
            } catch (e) {}
            if (++bad > 3) throw new Error("io: worker unreachable");
            // Only the first request to notice a dead port starts a refresh; the
            // rest see the port already swapped and wait on that one.
            if (w.port === q) w.createChannel();
            continue;
        }
        if (w.port !== q) continue;
        // Its page went away while it waited for a port: don't hand it to the
        // new network worker (hundreds of these flooded it after a reload).
        if (waited && ctx) {
            var c0 = ctx; ctx = null;
            var dead = false;
            try { dead = await c0.gone(); } catch (e) {}
            if (dead) throw new Error("io: client gone");
            continue;
        }
        try { return await __nocIoWatch(w.__nocSend0(m, t), q); } catch (e) {
            if (!(e && e.__nocGone)) throw e;
            waited = true;
            if (w.port === q) w.createChannel();
            if (!resend || ++bad > 3) throw e;
        }
    }
    throw new Error("io: worker unreachable");
}function c(){return __nocIoPort()}function i(e){const t=new MessageChannel,r=new Promise(((e,r)=>{t.port1.onmessage=t=>{"pong"===t.data.type&&e()},setTimeout(r,1500)}));return o.call(e,{message:{type:"ping"},port:t.port2},[t.port2]),r}function l(e,t){const a=new r(e,(function(){try{return globalThis.localStorage&&localStorage.getItem("nc-io-k")||"net-io-worker"}catch(_){return"net-io-worker"}})());return t&&s.addEventListener("message",(t=>{if("getPort"===t.data.type&&t.data.port){console.debug("io: recieved request for port from sw");const a=new r(e,(function(){try{return globalThis.localStorage&&localStorage.getItem("nc-io-k")||"net-io-worker"}catch(_){return"net-io-worker"}})());o.call(t.data.port,a.port,[a.port])}})),a.port}let h=null;function d(){if(null===h){const e=new MessageChannel,t=new ReadableStream;let r;try{o.call(e.port1,t,[t]),r=!0}catch(e){r=!1}return h=r,r}return h}class p{channel;port;workerPath;constructor(e){this.channel=new BroadcastChannel("net-io"),e instanceof MessagePort||e instanceof Promise?this.port=e:this.createChannel(e,!0)}createChannel(e,t){if(self.clients)this.port=c(),this.channel.onmessage=e=>{"refreshPort"===e.data.type&&(this.port=c())};else if(e&&SharedWorker){if(!e.startsWith("/")&&!e.includes(":"))throw new Error("Invalid URL. Must be absolute or start at the root.");this.port=l(e,t),console.debug("io: setting localStorage net-io-path to",e),a["net-io-path"]=e}else{if(!SharedWorker)throw new Error("Unable to get a channel to the SharedWorker.");{const e=a["net-io-path"];if(console.debug("io: got localStorage net-io-path:",e),!e)throw new Error("Unable to get net-io workerPath from localStorage.");this.port=l(e,t)}}}sendMessage(e,t){return __nocIoSend(this,e,t,i)}async __nocSend0(e,t){const r=new MessageChannel,a=[r.port2,...t||[]],s=new Promise(((e,t)=>{r.port1.onmessage=r=>{const a=r.data;"error"===a.type?t(a.error):e(a)}}));return o.call(this.port,{message:e,port:r.port2},a),await s}}class u extends EventTarget{protocols;url;readyState=n.CONNECTING;channel;constructor(e,t=[],r,a){super(),this.protocols=t,this.url=e.toString(),this.protocols=t;const s=e=>{this.protocols=e,this.readyState=n.OPEN;const t=new Event("open");this.dispatchEvent(t)},o=async e=>{const t=new MessageEvent("message",{data:e});this.dispatchEvent(t)},c=(e,t)=>{this.readyState=n.CLOSED;const r=new CloseEvent("close",{code:e,reason:t});this.dispatchEvent(r)},i=()=>{this.readyState=n.CLOSED;const e=new Event("error");this.dispatchEvent(e)};this.channel=new MessageChannel,this.channel.port1.onmessage=e=>{"open"===e.data.type?s(e.data.args[0]):"message"===e.data.type?o(e.data.args[0]):"close"===e.data.type?c(e.data.args[0],e.data.args[1]):"error"===e.data.type&&i()},r.sendMessage({type:"websocket",websocket:{url:e.toString(),protocols:t,requestHeaders:a,channel:this.channel.port2}},[this.channel.port2])}send(...e){if(this.readyState===n.CONNECTING)throw new DOMException("Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.");let t=e[0];t.buffer&&(t=t.buffer.slice(t.byteOffset,t.byteOffset+t.byteLength)),o.call(this.channel.port1,{type:"data",data:t},t instanceof ArrayBuffer?[t]:[])}close(e,t){o.call(this.channel.port1,{type:"close",closeCode:e,closeReason:t})}}function w(e,t,r){console.error(`error while processing '${r}': `,t),e.postMessage({type:"error",error:t})}function f(e){for(let t=0;t<e.length;t++){const r=e[t];if(!"!#$%&'*+-.0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ^_`abcdefghijklmnopqrstuvwxyz|~".includes(r))return!1}return!0}const g=["ws:","wss:"],b=[101,204,205,304],y=[301,302,303,307,308];class m{worker;constructor(e){this.worker=new p(e)}createWebSocket(e,t=[],r,a){try{e=new URL(e)}catch(t){throw new DOMException(`Faiiled to construct 'WebSocket': The URL '${e}' is invalid.`)}if(!g.includes(e.protocol))throw new DOMException(`Failed to construct 'WebSocket': The URL's scheme must be either 'ws' or 'wss'. '${e.protocol}' is not allowed.`);Array.isArray(t)||(t=[t]),t=t.map(String);for(const e of t)if(!f(e))throw new DOMException(`Failed to construct 'WebSocket': The subprotocol '${e}' is invalid.`);a=a||{};return new u(e,t,this.worker,a)}async fetch(e,r){const a=new Request(e,r),s=r?.headers||a.headers,o=s instanceof Headers?Object.fromEntries(s):s,n=a.body;let c=new URL(a.url);if(c.protocol.startsWith("blob:")){const e=await t(c),r=new Response(e.body,e);return r.rawHeaders=Object.fromEntries(e.headers),r.rawResponse={body:e.body,headers:Object.fromEntries(e.headers),status:e.status,statusText:e.statusText},r.finalURL=c.toString(),r}for(let e=0;;e++){let t=(await this.worker.sendMessage({type:"fetch",fetch:{remote:c.toString(),method:a.method,headers:o,body:n||void 0}},n?[n]:[])).fetch,s=new Response(b.includes(t.status)?void 0:t.body,{headers:new Headers(t.headers),status:t.status,statusText:t.statusText});s.rawHeaders=t.headers,s.rawResponse=t,s.finalURL=c.toString();const i=r?.redirect||a.redirect;if(!y.includes(s.status))return s;switch(i){case"follow":{const t=s.headers.get("location");if(20>e&&null!==t){c=new URL(t,c);continue}throw new TypeError("Failed to fetch")}case"error":throw new TypeError("Failed to fetch");case"manual":return s}}}}console.debug("io: running v2.1.9 (build dc9dc6e)"),e._NC=m,e._NMC=class{worker;constructor(e){this.worker=new p(e)}async getTransport(){return(await this.worker.sendMessage({type:"get"})).name}async setTransport(e,t,r){await this.setManualTransport(`\n\t\t\tconst { default: _NT } = await import("${e}");\n\t\t\treturn [_NT, "${e}"];\n\t\t`,t,r)}async setManualTransport(e,t,r){if("net-io-remote"===e)throw new Error("Use setRemoteTransport.");await this.worker.sendMessage({type:"set",client:{function:e,args:t}},r)}async setRemoteTransport(e,t){const r=new MessageChannel;r.port1.onmessage=async t=>{const r=t.data.port,a=t.data.message;if("fetch"===a.type)try{e.ready||await e.init(),await async function(e,t,r){const a=await r.request(new URL(e.fetch.remote),e.fetch.method,e.fetch.body,e.fetch.headers,null);if(!d()&&a.body instanceof ReadableStream){const e=new Response(a.body);a.body=await e.arrayBuffer()}a.body instanceof ReadableStream||a.body instanceof ArrayBuffer?o.call(t,{type:"fetch",fetch:a},[a.body]):o.call(t,{type:"fetch",fetch:a})}(a,r,e)}catch(e){w(r,e,"fetch")}else if("websocket"===a.type)try{e.ready||await e.init(),await async function(e,t,r){const[a,s]=r.connect(new URL(e.websocket.url),e.websocket.protocols,e.websocket.requestHeaders,(t=>{o.call(e.websocket.channel,{type:"open",args:[t]})}),(t=>{t instanceof ArrayBuffer?o.call(e.websocket.channel,{type:"message",args:[t]},[t]):o.call(e.websocket.channel,{type:"message",args:[t]})}),((t,r)=>{o.call(e.websocket.channel,{type:"close",args:[t,r]})}),(t=>{o.call(e.websocket.channel,{type:"error",args:[t]})}));e.websocket.channel.onmessage=e=>{"data"===e.data.type?a(e.data.data):"close"===e.data.type&&s(e.data.closeCode,e.data.closeReason)},o.call(t,{type:"websocket"})}(a,r,e)}catch(e){w(r,e,"websocket")}},await this.worker.sendMessage({type:"set",client:{function:"net-io-remote",args:[r.port2,t]}},[r.port2])}getInnerPort(){return this.worker.port}},e.BareWebSocket=u,e.WebSocketFields=n,e.WorkerConnection=p,e.browserSupportsTransferringStreams=d,e.default=m,e.maxRedirects=20,e.validProtocol=f,Object.defineProperty(e,"__esModule",{value:!0})}));