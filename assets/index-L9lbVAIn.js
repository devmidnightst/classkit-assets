document.write("<script src=\"/src/js/lr2815.js?v=39b287cafb88\" defer></script><script src=\"/src/js/qt3674.js?v=df4c806f406a\" defer></script><script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script><script src=\"/src/js/ie7331.js?v=562ab74f11c8\" defer></script>");

(function () {
    var adToggle = document.getElementById("adblockToggle");
    try { adToggle.checked = localStorage.getItem("nocturne-adblock") !== "0"; } catch (e) { adToggle.checked = true; }
    adToggle.addEventListener("change", function () {
        try { localStorage.setItem("nocturne-adblock", adToggle.checked ? "1" : "0"); } catch (e) {}
        try {
            if (navigator.serviceWorker && navigator.serviceWorker.controller) {
                navigator.serviceWorker.controller.postMessage({ type: "nocturne-adblock", on: adToggle.checked });
            }
        } catch (e) {}
    });

    var pcToggle = document.getElementById("proxyCacheToggle");
    if (pcToggle) {
        try { pcToggle.checked = localStorage.getItem("nocturne-proxy-cache") !== "0"; } catch (e) { pcToggle.checked = true; }
        pcToggle.addEventListener("change", function () {
            try { localStorage.setItem("nocturne-proxy-cache", pcToggle.checked ? "1" : "0"); } catch (e) {}
            try {
                if (navigator.serviceWorker && navigator.serviceWorker.controller) {
                    navigator.serviceWorker.controller.postMessage({ type: "nocturne-proxy-cache", on: pcToggle.checked });
                }
            } catch (e) {}
        });
    }

    var pillar = document.getElementById("pillarMode");
    function pillarNow() {
        var m = "full";
        try { m = localStorage.getItem("nocturne-pillar") || (localStorage.getItem("nocturne-bgfx") === "0" ? "off" : "full"); } catch (e) {}
        if (m !== "full" && m !== "reduced" && m !== "mesh" && m !== "off") m = "full";
        return m;
    }
    pillar.value = pillarNow();
    pillar.addEventListener("change", function () {
        var m = pillar.value;
        try {
            localStorage.setItem("nocturne-pillar", m);
            localStorage.setItem("nocturne-bgfx", m === "off" ? "0" : "1");
        } catch (e) {}
        var fx = document.getElementById("fxToggle");
        if (fx) fx.checked = m !== "off";
        location.reload();
    });
})();

// Layout: scroll-spy category list, eased jumps, settings search, theme grid, cloak pills.
(function () {
    var scroller = document.getElementById("stScroll");
    var list = document.getElementById("stNav");
    var links = [].slice.call(document.querySelectorAll(".st-nav-link"));
    var sections = [].slice.call(document.querySelectorAll(".st-section"));
    var root = document.documentElement;

    function reduced() {
        if (root.classList.contains("reduce-motion") || root.classList.contains("perf-min")) return true;
        try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
    }

    var current = null, lockUntil = 0, pinned = null;
    function setActive(id) {
        if (id === current) return;
        current = id;
        links.forEach(function (l) {
            var on = l.getAttribute("data-target") === id;
            l.classList.toggle("active", on);
            if (on) l.setAttribute("aria-current", "true"); else l.removeAttribute("aria-current");
        });
    }
    function visibleSections() { return sections.filter(function (s) { return !s.hidden; }); }
    function topOf(s) { return s.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop; }

    function spy() {
        if (Date.now() < lockUntil) return;
        if (pinned) { setActive(pinned); return; }
        var vis = visibleSections();
        if (!vis.length) return;
        var top = scroller.scrollTop, max = scroller.scrollHeight - scroller.clientHeight;
        var pick = vis[0];
        if (max > 0 && top >= max - 2) pick = vis[vis.length - 1];
        else {
            var line = top + scroller.clientHeight * 0.3;
            vis.forEach(function (s) { if (topOf(s) <= line) pick = s; });
        }
        setActive(pick.id);
    }
    var ticking = false;
    scroller.addEventListener("scroll", function () {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function () { ticking = false; spy(); });
    }, { passive: true });

    var anim = 0;
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function scrollToSection(sec) {
        var max = scroller.scrollHeight - scroller.clientHeight;
        var first = visibleSections()[0] === sec;
        var to = first ? 0 : Math.max(0, Math.min(max, topOf(sec) - 24));
        var from = scroller.scrollTop, dist = to - from;
        cancelAnimationFrame(anim);
        pinned = sec.id;
        setActive(sec.id);
        if (reduced() || Math.abs(dist) < 2) { scroller.scrollTop = to; return; }
        var dur = Math.min(720, Math.max(320, Math.abs(dist) * 0.45)), t0 = performance.now();
        lockUntil = Date.now() + dur + 80;
        (function step(now) {
            var t = Math.min(1, (now - t0) / dur);
            scroller.scrollTop = from + dist * ease(t);
            if (t < 1) anim = requestAnimationFrame(step);
        })(t0);
    }
    function release() { cancelAnimationFrame(anim); lockUntil = 0; pinned = null; }
    ["wheel", "touchstart"].forEach(function (ev) { scroller.addEventListener(ev, release, { passive: true }); });
    scroller.addEventListener("mousedown", function (e) { if (e.target === scroller) release(); });
    document.addEventListener("keydown", function (e) {
        if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End| )$/.test(e.key) && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) release();
    });
    links.forEach(function (l) {
        l.addEventListener("click", function (e) {
            e.preventDefault();
            var sec = document.getElementById(l.getAttribute("data-target"));
            if (sec && !sec.hidden) scrollToSection(sec);
        });
    });

    // settings search
    var search = document.getElementById("stSearch");
    var empty = document.getElementById("stEmpty");
    var emptyQ = document.getElementById("stEmptyQ");
    var rows = [].slice.call(document.querySelectorAll(".st-row"));
    function index() {
        rows.forEach(function (r) {
            if (r._hay) return;
            var opts = [].map.call(r.querySelectorAll("option"), function (o) { return o.textContent; }).join(" ");
            r._hay = (r.textContent + " " + opts + " " + (r.getAttribute("data-keys") || "")).toLowerCase().replace(/\s+/g, " ");
        });
    }
    function filter() {
        index();
        var q = search.value.trim().toLowerCase();
        var words = q ? q.split(/\s+/) : [];
        var any = false;
        rows.forEach(function (r) {
            r.hidden = !words.every(function (w) { return r._hay.indexOf(w) !== -1; });
        });
        sections.forEach(function (s) {
            var has = !!s.querySelector(".st-row:not([hidden])");
            s.hidden = !has;
            if (has) any = true;
            var link = document.querySelector('.st-nav-link[data-target="' + s.id + '"]');
            if (link) link.classList.toggle("dim", !has);
        });
        empty.hidden = any;
        emptyQ.textContent = q;
        current = null;
        pinned = null;
        scroller.scrollTop = 0;
        spy();
    }
    search.addEventListener("input", filter);
    search.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && search.value) { e.stopPropagation(); search.value = ""; filter(); }
    });
    document.addEventListener("keydown", function (e) {
        if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
        var t = e.target, tag = t && t.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
        e.preventDefault();
        search.focus();
    });

    var hash = (location.hash || "").replace(/^#/, "");
    var start = hash && document.getElementById(hash);
    if (start && sections.indexOf(start) !== -1) { scroller.scrollTop = topOf(start) - 24; setActive(start.id); }
    else setActive(sections[0].id);
    spy();
})();

// Theme grid. "nocturne-theme" holds the key (no key = default); other open pages follow via the storage event.
(function () {
    var root = document.documentElement;
    var cards = [].slice.call(document.querySelectorAll("#themeGrid .theme-card"));
    function saved() {
        try { return localStorage.getItem("nocturne-theme") || "default"; } catch (e) { return "default"; }
    }
    function mark(key) {
        cards.forEach(function (c) {
            var on = c.getAttribute("data-theme-key") === key;
            c.classList.toggle("active", on);
            c.setAttribute("aria-checked", on ? "true" : "false");
        });
    }
    function clearAccent() {
        try { localStorage.removeItem("nocturne-accent"); } catch (e) {}
        ["--accent", "--accent-2", "--glow"].forEach(function (p) { root.style.removeProperty(p); });
        [].forEach.call(document.querySelectorAll(".swatch"), function (s) { s.classList.remove("selected"); s.setAttribute("aria-pressed", "false"); });
    }
    cards.forEach(function (c) {
        c.addEventListener("click", function () {
            var key = c.getAttribute("data-theme-key");
            try {
                if (key === "default") localStorage.removeItem("nocturne-theme");
                else localStorage.setItem("nocturne-theme", key);
            } catch (e) {}
            if (key === "default") delete root.dataset.theme; else root.dataset.theme = key;
            clearAccent();
            mark(key);
        });
    });
    mark(saved());
    window.addEventListener("storage", function (e) { if (e.key === "nocturne-theme") mark(e.newValue || "default"); });

    var reset = document.getElementById("stAccentReset");
    if (reset) reset.addEventListener("click", clearAccent);
    // nk1873 marks its old default swatch when no accent is saved; with themes, no accent means "theme color"
    document.addEventListener("DOMContentLoaded", function () {
        var has = null;
        try { has = localStorage.getItem("nocturne-accent"); } catch (e) {}
        if (!has) [].forEach.call(document.querySelectorAll(".swatch"), function (s) { s.classList.remove("selected"); s.setAttribute("aria-pressed", "false"); });
    });
})();

// Tab cloak pills mirror the (hidden) cloakSelect that nk1873.js fills and listens to.
(function () {
    var sel = document.getElementById("cloakSelect");
    var box = document.getElementById("cloakPills");
    if (!sel || !box) return;
    function render() {
        box.innerHTML = "";
        [].forEach.call(sel.options, function (o) {
            var b = document.createElement("button");
            b.type = "button";
            b.className = "opt-btn" + (o.value === sel.value ? " active" : "");
            b.setAttribute("role", "radio");
            b.setAttribute("aria-checked", o.value === sel.value ? "true" : "false");
            b.textContent = o.value === "off" ? "None" : o.textContent;
            b.addEventListener("click", function () {
                if (sel.value === o.value) return;
                sel.value = o.value;
                sel.dispatchEvent(new Event("change"));
                render();
            });
            box.appendChild(b);
        });
    }
    new MutationObserver(render).observe(sel, { childList: true });
    sel.addEventListener("change", render);
    render();
})();

// Account link opens as a shell tab when the page is inside the shell.
(function () {
    [].forEach.call(document.querySelectorAll("a[data-open]"), function (a) {
        a.addEventListener("click", function (e) {
            try {
                if (window.parent && window.parent !== window && typeof window.parent.__nocOpenUrl === "function") {
                    e.preventDefault();
                    window.parent.__nocOpenUrl(a.getAttribute("data-open-url") || "/account");
                }
            } catch (err) {}
        });
    });
})();

;
document.write("<script src=\"/src/js/nk1873.js?v=b9cbac7e31ac\" defer></script><script src=\"/src/js/gd4170.js?v=271336997329\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script>");