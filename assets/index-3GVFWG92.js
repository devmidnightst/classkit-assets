
    (function () {
        "use strict";
        var cards = [].slice.call(document.querySelectorAll(".ob-card"));
        var root = document.documentElement;
        var swapTimer = 0;

        function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
        function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

        function go(i) {
            i = String(i);
            if (!cards.some(function (c) { return c.dataset.index === i; })) return;
            clearTimeout(swapTimer);
            cards.forEach(function (c) { c.classList.remove("active"); c.setAttribute("aria-hidden", "true"); c.inert = true; });
            swapTimer = setTimeout(function () {
                cards.forEach(function (c) {
                    if (c.dataset.index !== i) return;
                    c.classList.add("active");
                    c.removeAttribute("aria-hidden");
                    c.inert = false;
                    var f = c.querySelector(".ob-btn.active, .ob-btn");
                    if (f && document.activeElement && document.activeElement !== document.body) f.focus({ preventScroll: true });
                });
            }, 200);
        }
        cards.forEach(function (c) { if (!c.classList.contains("active")) { c.setAttribute("aria-hidden", "true"); c.inert = true; } });

        document.addEventListener("click", function (ev) {
            var b = ev.target.closest("[data-go]");
            if (b) go(b.dataset.go);
        });

        // theme: same key + attribute the rest of the site reads (localStorage "nocturne-theme", html[data-theme])
        function markTheme(key) {
            document.querySelectorAll("#obThemes [data-theme-key]").forEach(function (b) {
                var on = b.dataset.themeKey === key;
                b.classList.toggle("active", on);
                b.setAttribute("aria-checked", on ? "true" : "false");
                b.setAttribute("role", "radio");
            });
        }
        function setTheme(key) {
            if (key === "default") { store("nocturne-theme", "default"); root.dataset.theme = "default"; }
            else { store("nocturne-theme", key); root.dataset.theme = key; }
            markTheme(key);
        }
        markTheme(read("nocturne-theme") || "default");
        document.getElementById("obThemes").addEventListener("click", function (ev) {
            var b = ev.target.closest("[data-theme-key]");
            if (b) setTheme(b.dataset.themeKey);
        });

        function finish(dest) {
            store("nocturne-onboarded", "1");
            try { window.dispatchEvent(new CustomEvent("nocturne:onboarded")); } catch (e) {}
            var embedded = false;
            try { embedded = window.top !== window; } catch (e) { embedded = true; }
            if (embedded) {
                try { window.parent.dispatchEvent(new window.parent.CustomEvent("nocturne:onboarded")); } catch (e) {}
                try { window.top.location.href = dest; return; } catch (e) {}
            }
            location.href = dest;
        }
        document.getElementById("obDone").addEventListener("click", function () { finish("/"); });
        ["obSignup", "obSignin"].forEach(function (id) {
            document.getElementById(id).addEventListener("click", function (ev) {
                ev.preventDefault();
                finish(this.getAttribute("href"));
            });
        });

        var q = new URLSearchParams(location.search);
        if (q.has("index")) go(q.get("index"));

        // starfield: slow drifting dots, like the reference's particle background
        var cv = document.getElementById("obStars"), cx = cv.getContext && cv.getContext("2d");
        if (!cx) return;
        var reduce = root.classList.contains("reduce-motion") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
        var stars = [], W = 0, H = 0, dpr = 1, raf = 0;
        function size() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            W = innerWidth; H = innerHeight;
            cv.width = W * dpr; cv.height = H * dpr;
            cx.setTransform(dpr, 0, 0, dpr, 0, 0);
            var n = Math.round(W * H / 5200);
            stars = [];
            for (var i = 0; i < n; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.6 + 0.5, a: Math.random() * 0.45 + 0.15, vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18 });
        }
        function draw() {
            cx.clearRect(0, 0, W, H);
            for (var i = 0; i < stars.length; i++) {
                var s = stars[i];
                if (!reduce) {
                    s.x += s.vx; s.y += s.vy;
                    if (s.x < -4) s.x = W + 4; else if (s.x > W + 4) s.x = -4;
                    if (s.y < -4) s.y = H + 4; else if (s.y > H + 4) s.y = -4;
                }
                cx.globalAlpha = s.a;
                cx.fillStyle = "#9a9a9a";
                cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.2832); cx.fill();
            }
            if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
        }
        size(); draw();
        addEventListener("resize", function () { cancelAnimationFrame(raf); size(); draw(); });
        document.addEventListener("visibilitychange", function () { cancelAnimationFrame(raf); if (!document.hidden) draw(); });
    })();
    
;
document.write("<script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script>");