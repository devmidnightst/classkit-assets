document.write("<script src=\"/src/js/lr2815.js?v=d820b1042c41\" defer></script><script src=\"/src/js/rb8350.js?v=20261020-1\"></script>");

(function () {
    var h = { Accept: "application/json" };
    try { var t = localStorage.getItem("noc-session") || ""; if (t) h["X-Noc-Session"] = t; } catch (e) {}
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", headers: h })
        .then(function (r) { return r.json(); })
        .then(function (d) {
            if (!d || !d.user || !d.user.paid) return;
            var b = document.getElementById("gifBtn");
            if (b) b.hidden = false;
        }).catch(function () {});
})();

;
(function(){var g=document.getElementById('gate');if(!g)return;var sel=['.chat-rooms','.hdr-online','#notifBtn','.me-btn','#gemBal','#menuBtn','.convo-bar','.chat-composer'];function sync(){var on=g.classList.contains('show');document.body.classList.toggle('gated',on);sel.forEach(function(s){var n=document.querySelector(s);if(!n)return;if(on)n.setAttribute('inert','');else n.removeAttribute('inert')})}new MutationObserver(sync).observe(g,{attributes:true,attributeFilter:['class']});sync()})();
;
document.write("<script src=\"/src/js/qt3674.js?v=a49a6f83ef18\" defer></script><script src=\"/src/js/gd4170.js?v=679513e5c4c4\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script><script src=\"/src/js/wz6714.js?v=d42d663d8a96\" defer></script>");