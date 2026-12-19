
(function () {
    var hosts = {
        "a.luminsdk.com": 1,
        "drkesten.com": 1,
        "milpagan.org": 1,
        "catholicrebuttals.com": 1,
        "instructure-ramen.hpsschools.org": 1
    };
    var srcDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src");
    if (srcDesc && srcDesc.set) {
        Object.defineProperty(HTMLIFrameElement.prototype, "src", {
            configurable: true,
            enumerable: srcDesc.enumerable,
            get: function () { return srcDesc.get.call(this); },
            set: function (v) {
                try {
                    var x = new URL(String(v), location.href);
                    if (hosts[x.hostname] && x.pathname === "/g/_iframe_probe") {
                        this.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
                        this.setAttribute("aria-hidden", "true");
                        this.width = 1;
                        this.height = 1;
                    }
                } catch (e) {}
                return srcDesc.set.call(this, v);
            }
        });
    }
})();

;

/* v4 top bar: source dropdown, label sync, grid counts, favorites as a toggle */
(function () {
    var drop = document.getElementById("libDrop"), btn = document.getElementById("libDropBtn"),
        list = document.getElementById("libSwitch"), label = document.getElementById("libDropLabel");
    function setOpen(on) {
        drop.classList.toggle("open", on);
        btn.setAttribute("aria-expanded", on ? "true" : "false");
    }
    btn.addEventListener("click", function (e) { e.stopPropagation(); setOpen(!drop.classList.contains("open")); });
    list.addEventListener("click", function (e) { if (e.target.closest(".lib-chip")) setOpen(false); });
    document.addEventListener("click", function (e) { if (!drop.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && drop.classList.contains("open")) { setOpen(false); btn.focus(); }
    });
    function syncLabel() {
        var a = list.querySelector(".lib-chip.active");
        if (a) label.textContent = a.textContent.trim();
    }
    new MutationObserver(syncLabel).observe(list, { subtree: true, attributes: true, attributeFilter: ["class"] });
    syncLabel();

    function counter(gridId, countId) {
        var g = document.getElementById(gridId), c = document.getElementById(countId);
        if (!g || !c) return;
        var paint = function () {
            var n = g.querySelectorAll(".gc-tile").length;
            c.textContent = n ? "(" + n + ")" : "";
        };
        new MutationObserver(paint).observe(g, { childList: true });
        paint();
    }
    counter("allGamesGrid", "gCount");
    counter("searchResults", "gCountS");

    /* the favorites chip toggles back to all games when pressed again */
    var strip = document.getElementById("catStrip");
    strip.addEventListener("click", function (e) {
        var chip = e.target.closest(".chip");
        if (!chip || chip === strip.firstElementChild || !chip.classList.contains("active")) return;
        e.stopPropagation();
        e.preventDefault();
        var all = strip.firstElementChild;
        if (typeof switchView === "function") switchView("all", { target: all });
    }, true);
})();

;
document.write("<script src=\"/api/games/sdk.js\"></script><script src=\"/src/js/xk6073.js?v=8261594c8bc2\"></script><script src=\"/src/js/qt3674.js?v=df4c806f406a\" defer></script><script src=\"/src/js/zb8215.js?v=557f35422109\" defer></script><script src=\"/src/js/yc1962.js?v=97baf33bb490\" defer></script><script src=\"/src/js/gd4170.js?v=271336997329\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script><script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script>");