
(function(){
var API="/api/youtube";
var ACCT="/api/youtube-account";
var currentPage="home";
var watchId=null,watchTicket=null,watchVideo=null,watchGen=0,watchStreamTimer=0;
var shortsData=[],activeShortsVideo=null;
var homeLoading=false,homePageIdx=0,homeDone=false,seenIds={},homeGrid=null;
var searchLoading=false,searchPageIdx=0,searchDone=false,searchSeenIds={};
var lastSearchQuery="",searchFilterSort="relevance",searchFilterDate="",searchFilterDuration="";
var acctData=null;
var currentVideoInfo=null;

var videoMeta={};
var FALLBACK_QUERIES=["trending popular videos","most watched videos today","viral videos this week","popular music videos","best new videos","top viewed videos this month","popular gaming videos","trending entertainment videos","popular comedy sketches","new trending uploads","popular tech reviews","top videos worldwide"];
var POLL_DATA=[{author:"MrBeast",question:"What challenge should I do next?",options:["100 days in a bunker","Last to leave wins $1M","Building the world's largest house","Surviving 24 hours underwater"],votes:[42,31,18,9]},{author:"Marques Brownlee",question:"What phone feature matters most?",options:["Camera quality","Battery life","Display","Performance"],votes:[35,30,25,10]}];
var CH_HANDLES=["MrBeast","mkbhd","veritasium","MrWhoseTheBoss","LinusTechTips","PewDiePie"];

function $(id){return document.getElementById(id)}
function esc(s){var d=document.createElement("div");d.textContent=s||"";return d.innerHTML}
function proxyThumb(url){if(!url)return"";try{return API+"/thumb?url="+encodeURIComponent(btoa(url).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""))}catch(e){return url}}
function fmtViews(n){if(!n)return"";n=parseInt(n)||0;if(n>=1e9)return(n/1e9).toFixed(1)+"B views";if(n>=1e6)return(n/1e6).toFixed(1)+"M views";if(n>=1e3)return(n/1e3).toFixed(1)+"K views";return n+" views"}
function initial(s){return s?s.charAt(0).toUpperCase():"?"}
function randInt(a,b){return Math.floor(Math.random()*(b-a+1))+a}
function avatarColor(s){var c=["#a855f7","#ec4899","#3b82f6","#14b8a6","#f97316","#ef4444","#6366f1","#22c55e"];var n=0;if(s)for(var i=0;i<s.length;i++)n+=s.charCodeAt(i);return c[n%c.length]}
function timeAgo(ts){var d=Date.now()-ts;if(d<6e4)return"just now";if(d<36e5)return Math.floor(d/6e4)+"m ago";if(d<864e5)return Math.floor(d/36e5)+"h ago";return Math.floor(d/864e5)+"d ago"}

var progressBar=null;
function showProgress(p){if(!progressBar){progressBar=document.createElement("div");progressBar.className="yt-progress-bar";document.body.appendChild(progressBar)}progressBar.style.width=p+"%";progressBar.style.display="block"}
function hideProgress(){if(progressBar){progressBar.style.width="100%";setTimeout(function(){progressBar.style.display="none";progressBar.style.width="0%"},300)}}
function skelCards(n){var h='<div class="yt-skel-grid">';for(var i=0;i<n;i++)h+='<div class="yt-skel-card"><div class="yt-skel yt-skel-thumb"></div><div class="yt-skel-row"><div class="yt-skel yt-skel-avatar"></div><div class="yt-skel-lines"><div class="yt-skel yt-skel-line w80"></div><div class="yt-skel yt-skel-line w50"></div></div></div></div>';return h+'</div>'}
function skelShorts(){var h='<div class="yt-skel-shorts-row">';for(var i=0;i<6;i++)h+='<div class="yt-skel yt-skel-short"></div>';return h+'</div>'}
function videoLoader(){return '<div class="yt-video-loader"><div class="yt-video-ring"></div><div class="yt-video-loader-text">Loading video...</div></div>'}

function loadAccount(){
    fetch(ACCT+"/me",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(d){
        acctData=d.loggedIn?d:null;
        var btn=$("userBtn");
        if(acctData){btn.textContent=initial(acctData.username);btn.classList.add("logged-in");btn.title=acctData.username;fetchRecommendations()}
        else{btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';btn.classList.remove("logged-in");btn.title="Not logged in"}
    }).catch(function(){acctData=null});
}

var aiQueries=[];var aiQueriesLoaded=false;var aiBuildingFor=false;var aiRecFetching=false;var pendingForYou=false;
function fetchRecommendations(afterWatch){
    if(aiRecFetching)return;aiRecFetching=true;
    if(afterWatch){aiBuildingFor=true;aiQueriesLoaded=false;aiQueries=[];}
    fetch(ACCT+"/recommend"+(afterWatch?"?bust="+Date.now():""),{credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).then(function(d){
        aiRecFetching=false;
        var panel=currentPage==="home"&&$("aiBuildSkip");
        if(d&&d.queries&&d.queries.length){aiQueries=d.queries;aiQueriesLoaded=true;aiBuildingFor=false;if(panel){pendingForYou=true;resetHome();loadHome()}else if(homePageIdx<=1&&currentPage==="home")injectForYou()}
        else{aiBuildingFor=false;if(panel){resetHome();loadHome()}}
    }).catch(function(){aiRecFetching=false;aiBuildingFor=false;if(currentPage==="home"&&$("aiBuildSkip")){resetHome();loadHome()}});
}
function injectForYou(){
    if(!aiQueries.length||!homeGrid)return;
    var q=aiQueries[0];
    fetch(API+"/search?q="+encodeURIComponent(q)).then(function(r){return r.json()}).then(function(d){
        var results=(d.results||[]).filter(function(v){return v.id&&!seenIds[v.id]}).slice(0,4);
        if(!results.length)return;
        results.forEach(function(v){seenIds[v.id]=1});
        var sec=document.createElement("div");sec.className="yt-fade-in";
        sec.innerHTML='<div class="yt-divider"></div><div class="yt-section-title"><svg viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>For You<span class="yt-for-you">AI picks</span></div><div class="yt-grid"></div>';
        var g=sec.querySelector(".yt-grid");results.forEach(function(v){g.innerHTML+=renderCard(v)});
        homeGrid.parentNode.insertBefore(sec,homeGrid.nextSibling);bind(sec);
    }).catch(function(){});
}
function getPersonalizedQueries(){
    if(aiQueriesLoaded&&aiQueries.length)return aiQueries;
    if(!acctData||!acctData.prefs)return[];
    var q=[];
    (acctData.prefs.tags||[]).slice(0,5).forEach(function(t){q.push(t.value+" videos")});
    (acctData.prefs.channels||[]).slice(0,3).forEach(function(c){q.push(c.value)});
    (acctData.prefs.categories||[]).slice(0,3).forEach(function(c){q.push(c.value+" trending")});
    return q;
}

function trackWatchOnServer(info){
    if(!acctData||!info)return;
    var body={videoId:info.id||watchId,title:info.title||"",author:info.author?(info.author.name||info.author):"",thumbnail:info.thumbnail||"",duration:info.duration||"",tags:info.tags||[],categories:info.categories||[]};
    fetch(ACCT+"/watch",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(function(){
        setTimeout(function(){fetchRecommendations(true)},1000);
    }).catch(function(){});
}

function likeOnServer(videoId,title,author,thumbnail){
    if(!acctData)return null;
    return fetch(ACCT+"/like",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({videoId:videoId,title:title||"",author:author||"",thumbnail:thumbnail||""})}).then(function(r){return r.ok}).catch(function(){return false});
}
function unlikeOnServer(videoId){
    if(!acctData)return null;
    return fetch(ACCT+"/like",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({videoId:videoId})}).then(function(r){return r.ok}).catch(function(){return false});
}

function renderCard(v){
    if(v.id)videoMeta[v.id]={title:v.title||"",author:v.author||"",thumbnail:v.thumbnail||"",duration:v.duration||"",views:v.views||0,age:v.age||""};
    return '<div class="yt-card" data-id="'+esc(v.id)+'"><div class="yt-thumb-wrap">'
        +(v.thumbnail?'<img src="'+esc(proxyThumb(v.thumbnail))+'" alt="" loading="lazy">':'')
        +(v.duration?'<span class="yt-dur-badge">'+esc(v.duration)+'</span>':'')
        +'</div><div class="yt-card-info"><div class="yt-avatar" style="background:'+avatarColor(v.author)+'">'+initial(v.author)+'</div>'
        +'<div class="yt-card-text"><p class="yt-card-title">'+esc(v.title)+'</p>'
        +'<div class="yt-card-meta"><span>'+esc(v.author)+'</span>'
        +(v.views?'<span>'+fmtViews(v.views)+'</span>':'')
        +(v.age?'<span>'+esc(v.age)+'</span>':'')
        +'</div></div></div></div>';
}
function renderGrid(r){if(!r||!r.length)return'<div class="yt-empty">No videos found</div>';var h='<div class="yt-grid">';r.forEach(function(v){h+=renderCard(v)});return h+'</div>'}

function renderChannelShelf(d){
    if(!d||!d.name)return"";
    var h='<div class="yt-channel-shelf yt-fade-in"><div class="yt-channel-shelf-header" data-channel="'+esc(d.name)+'">'
        +'<div class="yt-ch-avi" style="background:'+avatarColor(d.name)+'">'+initial(d.name)+'</div>'
        +'<div><div class="yt-ch-name">'+esc(d.name)+'</div><div class="yt-ch-handle">'+esc(d.handle||"")+'</div></div>'
        +'</div>';
    if(d.videos&&d.videos.length){
        h+='<div class="yt-ch-videos">';
        d.videos.forEach(function(v){
            if(v.id)videoMeta[v.id]={title:v.title||"",author:d.name||"",thumbnail:v.thumbnail||"",duration:v.duration||"",views:v.views||0,age:""};
            h+='<div class="yt-ch-vid" data-id="'+esc(v.id)+'"><div class="yt-ch-vid-thumb">'+(v.thumbnail?'<img src="'+esc(proxyThumb(v.thumbnail))+'" alt="" loading="lazy">':'')+'</div>'
              +'<div class="yt-ch-vid-title">'+esc(v.title)+'</div><div class="yt-ch-vid-meta">'+(v.views?fmtViews(v.views):'')+'</div></div>';
        });
        h+='</div>';
    }
    return h+'</div>';
}
function renderPollCard(p){
    var t=0;p.votes.forEach(function(v){t+=v});
    var h='<div class="yt-poll-card yt-fade-in"><div class="yt-poll-header"><div class="yt-poll-avi" style="background:'+avatarColor(p.author)+'">'+initial(p.author)+'</div><div><div class="yt-poll-author">'+esc(p.author)+'</div><div class="yt-poll-time">Community post</div></div></div><div class="yt-poll-question">'+esc(p.question)+'</div>';
    p.options.forEach(function(o,i){var pct=t>0?Math.round(p.votes[i]/t*100):0;h+='<div class="yt-poll-option" data-pct="'+pct+'"><div class="yt-poll-bar"></div><span>'+esc(o)+'</span><span class="yt-poll-pct">'+pct+'%</span></div>'});
    return h+'<div class="yt-poll-votes">'+t+'K votes</div></div>';
}

function bind(el){
    el.querySelectorAll(".yt-card[data-id]:not([data-b])").forEach(function(c){c.dataset.b="1";c.addEventListener("click",function(){showWatch(c.dataset.id)})});
    el.querySelectorAll(".yt-ch-vid[data-id]:not([data-b])").forEach(function(c){c.dataset.b="1";c.addEventListener("click",function(){showWatch(c.dataset.id)})});
    el.querySelectorAll(".yt-short-card:not([data-b])").forEach(function(c){c.dataset.b="1";c.addEventListener("click",function(){showShortsPage(parseInt(c.dataset.idx)||0)})});
    el.querySelectorAll(".yt-poll-option:not([data-b])").forEach(function(o){o.dataset.b="1";o.addEventListener("click",function(){var card=o.closest(".yt-poll-card");if(card.dataset.voted)return;card.dataset.voted="1";card.querySelectorAll(".yt-poll-option").forEach(function(x){x.classList.add("voted");var bar=x.querySelector(".yt-poll-bar");if(bar)bar.style.width=x.dataset.pct+"%"})})});
    el.querySelectorAll(".yt-ch-sub-btn:not([data-b])").forEach(function(b){b.dataset.b="1";b.addEventListener("click",function(e){e.stopPropagation();if(b.textContent==="Subscribe"){b.textContent="Subscribed";b.classList.add("subbed")}else{b.textContent="Subscribe";b.classList.remove("subbed")}})});
    el.querySelectorAll(".yt-channel-shelf-header[data-channel]:not([data-b])").forEach(function(h){h.dataset.b="1";h.addEventListener("click",function(e){if(e.target.closest(".yt-ch-sub-btn"))return;$("searchInput").value=h.dataset.channel;doSearch(h.dataset.channel)})});
}

function stopMedia(v){try{v.pause();v.removeAttribute("src");v.load()}catch(e){}}
function showPage(p,nav){
    var key=nav||p;
    watchGen++;clearTimeout(watchStreamTimer);
    if(activeShortsVideo){stopMedia(activeShortsVideo);activeShortsVideo=null}
    if(watchVideo){stopMedia(watchVideo);watchVideo=null}
    if(p!=="watch")document.querySelectorAll("#pageWatch iframe").forEach(function(f){f.remove()});
    currentPage=p;
    ["pageHome","pageShorts","pageWatch","pageSearch","pageLibrary"].forEach(function(id){$(id).hidden=true});
    $("page"+p.charAt(0).toUpperCase()+p.slice(1)).hidden=false;
    document.querySelectorAll(".yt-nav-item").forEach(function(n){n.classList.toggle("active",n.dataset.page===key);if(n.dataset.page===key)n.setAttribute("aria-current","page");else n.removeAttribute("aria-current")});
    window.scrollTo(0,0);
}

$("mainNav").addEventListener("click",function(e){
    var item=e.target.closest(".yt-nav-item");if(!item)return;
    var p=item.dataset.page;
    if(p==="home"){showPage("home");setChip("");resetHome();loadHome()}
    else if(p==="shorts"){showPage("shorts");loadShortsPage()}
    else if(p==="trending"){showPage("home","trending");setChip("");loadCategory("trending")}
    else if(p==="library"){showPage("library");loadLibrary()}
});
function setChip(q){$("homeChips").querySelectorAll(".yt-chip").forEach(function(c){c.classList.toggle("active",(c.dataset.q||"")===q)})}
$("logoBtn").addEventListener("click",function(){showPage("home");setChip("");resetHome();loadHome()});
$("homeChips").addEventListener("click",function(e){
    var chip=e.target.closest(".yt-chip");if(!chip)return;
    $("homeChips").querySelectorAll(".yt-chip").forEach(function(c){c.classList.remove("active")});
    chip.classList.add("active");
    var q=chip.dataset.q;showPage("home");if(!q){resetHome();loadHome()}else loadCategory(q);
});
$("searchForm").addEventListener("submit",function(e){e.preventDefault();var q=$("searchInput").value.trim();if(q){resetSearch();doSearch(q)}});
$("userBtn").addEventListener("click",function(){showPage("library");loadLibrary()});

function resetHome(){homePageIdx=0;homeDone=false;homeLoading=false;seenIds={};homeGrid=null}
function resetSearch(){searchPageIdx=0;searchDone=false;searchLoading=false;searchSeenIds={};searchFilterSort="relevance";searchFilterDate="";searchFilterDuration=""}

function getScrollQuery(){
    var personal=getPersonalizedQueries();
    var all=personal.concat(FALLBACK_QUERIES);
    return all[homePageIdx%all.length];
}

function loadHome(){
    var content=$("homeContent");
    if(aiBuildingFor&&acctData){
        content.innerHTML='<div class="yt-fade-in" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:80px 20px;text-align:center">'
            +'<div class="yt-video-ring" style="width:48px;height:48px;margin-bottom:20px"></div>'
            +'<div style="font-size:18px;font-weight:600;color:var(--bright-text);margin-bottom:8px">Building recommendations for you</div>'
            +'<div style="font-size:14px;color:var(--text-2);max-width:400px;line-height:1.6">This takes a moment. Search for a video in the meantime.</div>'
            +'<button class="yt-action-btn" style="margin-top:24px" id="aiBuildSkip">Browse trending instead</button>'
            +'</div>';
        var skip=$("aiBuildSkip");if(skip)skip.addEventListener("click",function(){aiBuildingFor=false;resetHome();loadHome()});
        $("shortsShelf").innerHTML="";loadShortsShelf();homeLoading=false;
        if(!aiRecFetching)fetchRecommendations(true);
        return;
    }
    if(homePageIdx===0){content.innerHTML=skelCards(12);showProgress(20);loadShortsShelf()}
    homeLoading=true;
    fetch(API+"/trending").then(function(r){if(!r.ok)throw new Error();showProgress(60);return r.json()}).then(function(d){
        showProgress(90);
        var results=(d.results||[]).filter(function(v){if(!v.id||seenIds[v.id])return false;seenIds[v.id]=1;return true});
        if(!results.length&&homePageIdx===0){content.innerHTML='<div class="yt-empty">Nothing trending — try searching</div>';homeLoading=false;hideProgress();return}
        homePageIdx=1;
        var h='<div class="yt-section-title yt-fade-in"><svg viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M17.53 11.2c-.23-.3-.5-.56-.76-.82-.65-.6-1.4-1.03-2.03-1.66C13.3 7.26 13 5.66 13.6 3.9c-.8.4-1.47.97-2.04 1.6C9.36 8 9.07 12.15 11.34 14.6c.06.06.1.13.12.2.03.1 0 .2-.05.28-.07.12-.2.2-.35.2-.15.02-.3-.02-.4-.12-.73-.77-1.17-1.72-1.25-2.78-.3.36-.55.74-.74 1.13-.97 1.97-.78 4.16.54 5.94.14.19.3.38.47.54 1.07 1.1 2.5 1.73 4 1.76 1.58.04 3.14-.56 4.2-1.68 1.2-1.24 1.6-3.08 1.1-4.72-.33-1.07-.96-2-1.74-2.76l-.31-.3z"/></svg>Trending Now</div>';
        h+='<div class="yt-grid" id="homeGrid">';results.forEach(function(v){h+=renderCard(v)});h+='</div>';
        content.innerHTML=h;homeGrid=$("homeGrid");bind(content);hideProgress();homeLoading=false;
        loadChannelShelf(0);
        if(pendingForYou){pendingForYou=false;injectForYou()}
    }).catch(function(){if(homePageIdx===0)content.innerHTML='<div class="yt-empty">Failed to load — try searching</div>';homeLoading=false;hideProgress()});
}

function loadChannelShelf(idx){
    if(idx>=CH_HANDLES.length)return;
    fetch(API+"/channel/"+encodeURIComponent(CH_HANDLES[idx])).then(function(r){return r.ok?r.json():null}).then(function(d){
        if(!d||!d.name)return;
        var div=document.createElement("div");div.innerHTML=renderChannelShelf(d);$("homeContent").appendChild(div);bind(div);
    }).catch(function(){});
}

function loadMoreHome(){
    if(homeLoading||homeDone)return;homeLoading=true;
    var q=getScrollQuery();
    var content=$("homeContent");
    var loader=document.createElement("div");loader.className="yt-scroll-loader";loader.innerHTML='<div class="yt-spinner"></div>Loading more...';content.appendChild(loader);
    fetch(API+"/search?q="+encodeURIComponent(q)).then(function(r){if(!r.ok)throw new Error();return r.json()}).then(function(d){
        if(loader.parentNode)loader.remove();
        var results=(d.results||[]).filter(function(v){if(!v.id||seenIds[v.id])return false;seenIds[v.id]=1;return true});
        homePageIdx++;
        if(!results.length){if(homePageIdx>8)homeDone=true;homeLoading=false;return}
        if(!homeGrid){var w=document.createElement("div");w.innerHTML='<div class="yt-divider"></div><div class="yt-grid" id="homeGrid"></div>';content.appendChild(w);homeGrid=w.querySelector(".yt-grid")}
        var frag=document.createDocumentFragment();
        results.forEach(function(v){var t=document.createElement("div");t.innerHTML=renderCard(v);t.firstChild.classList.add("yt-fade-in");frag.appendChild(t.firstChild)});
        homeGrid.appendChild(frag);bind(homeGrid);
        if(homePageIdx===4&&CH_HANDLES.length>1)loadChannelShelf(randInt(1,CH_HANDLES.length-1));
        if(homePageIdx%5===0&&acctData&&acctData.prefs&&acctData.prefs.channels&&acctData.prefs.channels.length){
            var ch=acctData.prefs.channels[0].value;
            var rec=document.createElement("div");rec.className="yt-fade-in";rec.innerHTML='<div class="yt-divider"></div><div class="yt-section-title"><svg viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>Because you watch '+esc(ch)+'<span class="yt-for-you">For you</span></div>';
            content.appendChild(rec);
        }
        homeLoading=false;
    }).catch(function(){if(loader.parentNode)loader.remove();homeLoading=false});
}

function loadCategory(cat){
    var content=$("homeContent");content.innerHTML=skelCards(8);showProgress(20);$("shortsShelf").innerHTML="";homeDone=true;
    fetch(API+"/search?q="+encodeURIComponent(cat==="trending"?"trending popular videos":"trending "+cat+" videos")).then(function(r){showProgress(60);return r.json()}).then(function(d){
        showProgress(90);content.innerHTML='<div class="yt-fade-in">'+renderGrid(d.results||[])+'</div>';bind(content);hideProgress();
    }).catch(function(){content.innerHTML='<div class="yt-empty">Failed to load</div>';hideProgress()});
}

function loadShortsShelf(){
    var shelf=$("shortsShelf");shelf.innerHTML='<div class="yt-shorts-shelf"><div class="yt-section-title"><svg viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M10 14.65v-5.3L15 12l-5 2.65zm7.77-4.33l-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L6 6.94c-1.29.68-2.07 2.04-2 3.49.07 1.42.93 2.67 2.22 3.25.03.01 1.2.5 1.2.5L6 14.93c-1.83.97-2.53 3.24-1.56 5.07.97 1.83 3.24 2.53 5.07 1.56l8.5-4.5c1.29-.68 2.06-2.04 1.99-3.49-.07-1.42-.94-2.68-2.23-3.25z"/></svg>Shorts</div>'+skelShorts()+'</div>';
    fetch(API+"/shorts").then(function(r){return r.json()}).then(function(d){
        if(!d.results||!d.results.length){shelf.innerHTML="";return}
        shortsData=d.results;
        var h='<div class="yt-shorts-shelf"><div class="yt-section-title" style="cursor:pointer" id="shortsShelfTitle"><svg viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M10 14.65v-5.3L15 12l-5 2.65zm7.77-4.33l-1.2-.5L18 9.06c1.84-.96 2.53-3.23 1.56-5.06s-3.24-2.53-5.07-1.56L6 6.94c-1.29.68-2.07 2.04-2 3.49.07 1.42.93 2.67 2.22 3.25.03.01 1.2.5 1.2.5L6 14.93c-1.83.97-2.53 3.24-1.56 5.07.97 1.83 3.24 2.53 5.07 1.56l8.5-4.5c1.29-.68 2.06-2.04 1.99-3.49-.07-1.42-.94-2.68-2.23-3.25z"/></svg>Shorts<svg viewBox="0 0 24 24" style="fill:var(--text-2);width:18px;height:18px;margin-left:4px"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg></div><div class="yt-shorts-row">';
        d.results.forEach(function(v,i){h+='<div class="yt-short-card" data-idx="'+i+'"><div class="yt-short-thumb">'+(v.thumbnail?'<img src="'+esc(proxyThumb(v.thumbnail))+'" alt="" loading="lazy">':'')+'<div class="yt-short-overlay"><div class="yt-short-title">'+esc(v.title)+'</div>'+(v.views?'<div class="yt-short-views">'+fmtViews(v.views)+'</div>':'')+'</div></div></div>'});
        h+='</div></div>';shelf.innerHTML=h;bind(shelf);
        $("shortsShelfTitle").addEventListener("click",function(){showPage("shorts");loadShortsPage()});
    }).catch(function(){shelf.innerHTML=""});
}

function loadShortsPage(){
    var c=$("shortsContainer");c.innerHTML='<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:80vh;gap:16px"><div class="yt-video-ring"></div><div style="color:var(--text-2);font-size:14px">Loading Shorts...</div></div>';
    var render=function(data){shortsData=data;if(!data.length){c.innerHTML='<div class="yt-empty" style="height:80vh">No shorts available</div>';return}var h="";data.forEach(function(v,i){var th=v.thumbnail?esc(proxyThumb(v.thumbnail)):"";h+='<div class="yt-shorts-item" data-idx="'+i+'"><div class="yt-shorts-video-wrap"><div class="yt-shorts-video-overlay">'+(th?'<img src="'+th+'" alt="">':'')+'<div class="yt-video-ring"></div></div><video playsinline loop muted preload="none" data-id="'+esc(v.id)+'"></video>'+muteBtnHtml()+'</div><div class="yt-shorts-info"><p class="yt-shorts-vtitle">'+esc(v.title)+'</p><p class="yt-shorts-author">'+esc(v.author)+'</p></div><div class="yt-shorts-actions"><button><svg viewBox="0 0 24 24"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg></button><span>Like</span><button><svg viewBox="0 0 24 24"><path d="M21.99 4c0-1.1-.89-2-1.99-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4-.01-18z"/></svg></button><span>Comment</span></div></div>'});c.innerHTML=h;c.innerHTML+='<div class="yt-shorts-nav-hint"><svg viewBox="0 0 24 24"><path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z"/></svg>Use arrow keys<svg viewBox="0 0 24 24"><path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg></div>';setupShortsScroll()};
    if(shortsData.length)return render(shortsData);
    fetch(API+"/shorts").then(function(r){return r.json()}).then(function(d){render(d.results||[])}).catch(function(){c.innerHTML='<div class="yt-empty" style="height:80vh">Failed to load shorts</div>'});
}
var shortsMuted=true;
var SVG_MUTED='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>';
var SVG_SOUND='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';
function muteBtnHtml(){return '<button type="button" class="yt-shorts-mute" aria-label="'+(shortsMuted?"Unmute":"Mute")+'" title="'+(shortsMuted?"Unmute":"Mute")+'">'+(shortsMuted?SVG_MUTED:SVG_SOUND)+'</button>'}
function syncShortsMute(){var c=$("shortsContainer");c.querySelectorAll("video").forEach(function(v){v.muted=shortsMuted});c.querySelectorAll(".yt-shorts-mute").forEach(function(b){b.innerHTML=shortsMuted?SVG_MUTED:SVG_SOUND;b.setAttribute("aria-label",shortsMuted?"Unmute":"Mute");b.title=shortsMuted?"Unmute":"Mute"})}
function playShort(v){v.muted=shortsMuted;var pr=v.play();if(pr&&pr.catch)pr.catch(function(err){if(err&&err.name==="NotAllowedError"&&!v.muted){shortsMuted=true;syncShortsMute();v.play().catch(function(){})}})}
function setupShortsScroll(){var c=$("shortsContainer"),items=c.querySelectorAll(".yt-shorts-item");if(!items.length)return;if(!c._muteBound){c._muteBound=true;c.addEventListener("click",function(e){if(!e.target.closest(".yt-shorts-mute")&&e.target.tagName!=="VIDEO")return;shortsMuted=!shortsMuted;syncShortsMute();if(!shortsMuted&&activeShortsVideo&&activeShortsVideo.paused&&activeShortsVideo.readyState>=2)playShort(activeShortsVideo)})}var currentIdx=0;var obs=new IntersectionObserver(function(entries){entries.forEach(function(e){var v=e.target.querySelector("video");if(!v)return;if(e.isIntersecting){currentIdx=parseInt(e.target.dataset.idx)||0;if(activeShortsVideo&&activeShortsVideo!==v)activeShortsVideo.pause();activeShortsVideo=v;if(v.readyState>=2){playShort(v);var o=e.target.querySelector(".yt-shorts-video-overlay");if(o)o.classList.add("loaded")}else if(!v.dataset.loading)loadShortVideo(v.dataset.id,v,e.target)}else{if(v&&v.readyState>=2)v.pause()}})},{root:c,threshold:0.5});items.forEach(function(it){obs.observe(it)});var f=items[0].querySelector("video");if(f){activeShortsVideo=f;loadShortVideo(f.dataset.id,f,items[0])}
c._scrollToIdx=function(idx){if(idx>=0&&idx<items.length){items[idx].scrollIntoView({behavior:"smooth",block:"start"})}}}
function loadShortVideo(id,el,item){if(el.dataset.loading)return;el.dataset.loading="1";el.addEventListener("canplay",function(){var o=item.querySelector(".yt-shorts-video-overlay");if(o)o.classList.add("loaded");el.muted=shortsMuted;if(activeShortsVideo===el)playShort(el)},{once:true});el.addEventListener("error",function(){var o=item.querySelector(".yt-shorts-video-overlay");if(o){o.querySelector(".yt-video-ring").style.display="none";var err=document.createElement("div");err.style.cssText="position:relative;z-index:1;color:var(--text-2);font-size:13px;text-align:center;padding:16px";err.textContent="Tap to retry";o.appendChild(err);o.style.cursor="pointer";o.addEventListener("click",function(){el.dataset.loading="";o.classList.remove("loaded");o.querySelector(".yt-video-ring").style.display="";err.remove();o.style.cursor="";loadShortVideo(id,el,item)},{once:true})}},{once:true});fetch(API+"/ticket/"+id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:"nocturne-internal"})}).then(function(r){return r.json()}).then(function(d){if(d.key){el.src=API+"/stream/"+id+"?key="+encodeURIComponent(d.key);el.load()}}).catch(function(){el.dataset.loading=""})}
function showShortsPage(idx){showPage("shorts");loadShortsPage();setTimeout(function(){var items=$("shortsContainer").querySelectorAll(".yt-shorts-item");if(items[idx])items[idx].scrollIntoView({behavior:"instant"})},100)}

function buildSearchFilters(){
    var f=$("searchFilters");
    f.innerHTML='<div class="yt-filter-wrap"><button class="yt-filter-btn" id="fbSort"><svg viewBox="0 0 24 24"><path d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z"/></svg>Sort</button><div class="yt-filter-dropdown" id="fdSort"><div class="yt-filter-option selected" data-val="relevance">Relevance</div><div class="yt-filter-option" data-val="views">View count</div></div></div>'
        +'<div class="yt-filter-wrap" hidden><button class="yt-filter-btn" id="fbDate"><svg viewBox="0 0 24 24"><path d="M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11z"/></svg>Date</button><div class="yt-filter-dropdown" id="fdDate"><div class="yt-filter-option selected" data-val="">Any time</div><div class="yt-filter-option" data-val="week">This week</div><div class="yt-filter-option" data-val="month">This month</div><div class="yt-filter-option" data-val="year">This year</div></div></div>'
        +'<div class="yt-filter-wrap"><button class="yt-filter-btn" id="fbDur"><svg viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>Duration</button><div class="yt-filter-dropdown" id="fdDur"><div class="yt-filter-option selected" data-val="">Any</div><div class="yt-filter-option" data-val="short">Under 4 min</div><div class="yt-filter-option" data-val="medium">4-20 min</div><div class="yt-filter-option" data-val="long">Over 20 min</div></div></div>';
    [["fbSort","fdSort","sort"],["fbDate","fdDate","date"],["fbDur","fdDur","duration"]].forEach(function(s){
        var btn=$(s[0]),drop=$(s[1]),key=s[2];
        btn.addEventListener("click",function(e){e.stopPropagation();document.querySelectorAll(".yt-filter-dropdown.show").forEach(function(d){if(d!==drop)d.classList.remove("show")});drop.classList.toggle("show")});
        drop.querySelectorAll(".yt-filter-option").forEach(function(opt){opt.addEventListener("click",function(e){e.stopPropagation();drop.querySelectorAll(".yt-filter-option").forEach(function(o){o.classList.remove("selected")});opt.classList.add("selected");var val=opt.dataset.val;if(key==="sort")searchFilterSort=val;else if(key==="date")searchFilterDate=val;else searchFilterDuration=val;btn.classList.toggle("active",!!val&&val!=="relevance");drop.classList.remove("show");if(lastSearchQuery){searchPageIdx=0;searchDone=false;searchSeenIds={};doSearch(lastSearchQuery)}})});
    });
    document.addEventListener("click",function(){document.querySelectorAll(".yt-filter-dropdown.show").forEach(function(d){d.classList.remove("show")})});
}

function doSearch(q){
    showPage("search");document.querySelectorAll(".yt-nav-item").forEach(function(n){n.classList.remove("active");n.removeAttribute("aria-current")});lastSearchQuery=q;
    if(!$("fbSort"))buildSearchFilters();
    var r=$("searchResults");r.innerHTML=skelCards(8);showProgress(15);searchLoading=true;
    var sq=q;if(searchFilterSort==="views")sq+=" most viewed";
    fetch(API+"/search?q="+encodeURIComponent(sq)).then(function(r){showProgress(50);return r.json()}).then(function(d){
        showProgress(90);var items=filterResults(d.results||[]);items.forEach(function(v){if(v.id)searchSeenIds[v.id]=1});
        if(!items.length){$("searchResults").innerHTML='<div class="yt-empty">No results for "'+esc(q)+'"</div>';hideProgress();searchLoading=false;return}
        searchPageIdx=1;$("searchResults").innerHTML='<div class="yt-section-title yt-fade-in">Results for "'+esc(q)+'"</div><div class="yt-grid yt-fade-in" id="searchGrid"></div>';
        var g=$("searchGrid");items.forEach(function(v){g.innerHTML+=renderCard(v)});bind(g);searchLoading=false;hideProgress();
    }).catch(function(){$("searchResults").innerHTML='<div class="yt-empty">Search failed</div>';hideProgress();searchLoading=false});
}
function filterResults(r){var f=r;if(searchFilterDuration==="short")f=f.filter(function(v){return parseDur(v.duration)<240});else if(searchFilterDuration==="medium")f=f.filter(function(v){var s=parseDur(v.duration);return s>=240&&s<=1200});else if(searchFilterDuration==="long")f=f.filter(function(v){return parseDur(v.duration)>1200});if(searchFilterSort==="views")f.sort(function(a,b){return(b.views||0)-(a.views||0)});return f}
function parseDur(s){if(!s)return 0;var p=s.split(":").map(Number);return p.length===3?p[0]*3600+p[1]*60+p[2]:p.length===2?p[0]*60+p[1]:p[0]||0}
function loadMoreSearch(){
    if(searchLoading||searchDone||!lastSearchQuery)return;searchLoading=true;
    var suffixes=[" videos"," new"," popular"," best"," latest"];var q=lastSearchQuery+suffixes[searchPageIdx%suffixes.length];
    var r=$("searchResults"),loader=document.createElement("div");loader.className="yt-scroll-loader";loader.innerHTML='<div class="yt-spinner"></div>Loading more...';r.appendChild(loader);
    fetch(API+"/search?q="+encodeURIComponent(q)).then(function(r){return r.json()}).then(function(d){
        if(loader.parentNode)loader.remove();var fresh=filterResults((d.results||[]).filter(function(v){return v.id&&!searchSeenIds[v.id]}));fresh.forEach(function(v){searchSeenIds[v.id]=1});searchPageIdx++;
        if(!fresh.length){if(searchPageIdx>4)searchDone=true;searchLoading=false;return}
        var g=$("searchGrid");if(g){var frag=document.createDocumentFragment();fresh.forEach(function(v){var t=document.createElement("div");t.innerHTML=renderCard(v);t.firstChild.classList.add("yt-fade-in");frag.appendChild(t.firstChild)});g.appendChild(frag);bind(g)}searchLoading=false;
    }).catch(function(){if(loader.parentNode)loader.remove();searchLoading=false});
}

new IntersectionObserver(function(e){if(e[0].isIntersecting&&currentPage==="home"&&!homeDone)loadMoreHome()},{rootMargin:"600px"}).observe($("homeSentinel"));
new IntersectionObserver(function(e){if(e[0].isIntersecting&&currentPage==="search"&&!searchDone)loadMoreSearch()},{rootMargin:"600px"}).observe($("searchSentinel"));

function loadLibrary(){
    var lc=$("libraryContent");
    if(!acctData){lc.innerHTML='<div class="yt-empty" style="padding-top:80px"><svg viewBox="0 0 24 24" style="fill:var(--text-2);width:48px;height:48px;display:block;margin:0 auto 16px"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/></svg>Log in to your Nocturne account to see your watch history, liked videos, and personalized recommendations</div>';return}
    lc.innerHTML='<div class="yt-section-title yt-fade-in"><svg viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/></svg>'+esc(acctData.username)+'</div>'
        +'<div class="yt-library-tabs"><button class="yt-library-tab active" data-tab="history">Watch History</button><button class="yt-library-tab" data-tab="liked">Liked Videos</button><button class="yt-library-tab" data-tab="prefs">Your Interests</button></div>'
        +'<div id="libraryTab"></div>';

    lc.querySelectorAll(".yt-library-tab").forEach(function(tab){
        tab.addEventListener("click",function(){
            lc.querySelectorAll(".yt-library-tab").forEach(function(t){t.classList.remove("active")});
            tab.classList.add("active");
            if(tab.dataset.tab==="history")loadHistoryTab();
            else if(tab.dataset.tab==="liked")loadLikedTab();
            else loadPrefsTab();
        });
    });
    loadHistoryTab();
}

function loadHistoryTab(){
    var tab=$("libraryTab");tab.innerHTML='<div class="yt-scroll-loader"><div class="yt-spinner"></div></div>';
    fetch(ACCT+"/history?limit=50",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(d){
        if(!d.history||!d.history.length){tab.innerHTML='<div class="yt-empty">No watch history yet — start watching videos!</div>';return}
        var h='';
        d.history.forEach(function(v){
            h+='<div class="yt-hist-card" data-id="'+esc(v.video_id)+'">'
              +'<div class="yt-hist-thumb">'+(v.thumbnail?'<img src="'+esc(proxyThumb(v.thumbnail))+'" alt="" loading="lazy">':'')+'</div>'
              +'<div class="yt-hist-info"><p class="yt-hist-title">'+esc(v.title)+'</p>'
              +'<div class="yt-hist-meta">'+esc(v.author)+(v.duration?' · '+esc(v.duration):'')+'</div>'
              +'<div class="yt-hist-time">'+timeAgo(v.watched_at)+'</div>'
              +'<button class="yt-hist-remove" data-vid="'+esc(v.video_id)+'">Remove</button>'
              +'</div></div>';
        });
        h+='<div style="padding:20px 0;text-align:center"><button class="yt-filter-btn" id="clearHistBtn" style="margin:0 auto">Clear all history</button></div>';
        tab.innerHTML=h;
        tab.querySelectorAll(".yt-hist-card").forEach(function(c){c.addEventListener("click",function(e){if(e.target.closest(".yt-hist-remove"))return;showWatch(c.dataset.id)})});
        tab.querySelectorAll(".yt-hist-remove").forEach(function(btn){btn.addEventListener("click",function(e){e.stopPropagation();fetch(ACCT+"/history",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({videoId:btn.dataset.vid})}).then(function(r){if(!r.ok)throw new Error();btn.closest(".yt-hist-card").remove()}).catch(function(){btn.textContent="Couldn't remove — try again"})})});
        var clr=$("clearHistBtn");if(clr)clr.addEventListener("click",function(){fetch(ACCT+"/history",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({})}).then(function(r){if(!r.ok)throw new Error();tab.innerHTML='<div class="yt-empty">History cleared</div>'}).catch(function(){clr.textContent="Couldn't clear history — try again"})});
    }).catch(function(){tab.innerHTML='<div class="yt-empty">Failed to load history</div>'});
}

function loadLikedTab(){
    var tab=$("libraryTab");tab.innerHTML='<div class="yt-scroll-loader"><div class="yt-spinner"></div></div>';
    fetch(ACCT+"/likes?limit=50",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(d){
        if(!d.likes||!d.likes.length){tab.innerHTML='<div class="yt-empty">No liked videos yet — hit the like button on videos you enjoy!</div>';return}
        var h='<div class="yt-grid">';
        d.likes.forEach(function(v){h+=renderCard({id:v.video_id,title:v.title,author:v.author,thumbnail:v.thumbnail})});
        h+='</div>';tab.innerHTML=h;bind(tab);
    }).catch(function(){tab.innerHTML='<div class="yt-empty">Failed to load likes</div>'});
}

function loadPrefsTab(){
    var tab=$("libraryTab");tab.innerHTML='<div class="yt-scroll-loader"><div class="yt-spinner"></div></div>';
    fetch(ACCT+"/preferences",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(d){
        var h='<div class="yt-fade-in" style="max-width:600px">';
        h+='<div style="margin-bottom:24px"><div style="font-size:15px;font-weight:600;margin-bottom:12px;color:var(--bright-text)">Top Channels</div>';
        if(d.channels&&d.channels.length){d.channels.forEach(function(c){h+='<div style="display:flex;align-items:center;gap:12px;padding:8px 0"><div class="yt-avatar" style="background:'+avatarColor(c.value)+'">'+initial(c.value)+'</div><span style="font-size:14px;color:var(--bright-text);flex:1">'+esc(c.value)+'</span><span style="font-size:12px;color:var(--text-2)">'+c.weight+' watches</span></div>'})}
        else h+='<div style="color:var(--text-2);font-size:13px">No channel data yet</div>';
        h+='</div>';
        h+='<div style="margin-bottom:24px"><div style="font-size:15px;font-weight:600;margin-bottom:12px;color:var(--bright-text)">Top Tags</div>';
        if(d.tags&&d.tags.length){h+='<div style="display:flex;flex-wrap:wrap;gap:8px">';d.tags.forEach(function(t){h+='<span style="background:var(--bg-3);border:1px solid var(--border-3);padding:6px 12px;border-radius:999px;font-size:13px;color:var(--bright-text)">'+esc(t.value)+' <span style="color:var(--text-2)">'+t.weight+'</span></span>'});h+='</div>'}
        else h+='<div style="color:var(--text-2);font-size:13px">No tag data yet</div>';
        h+='</div>';
        h+='<div style="margin-bottom:24px"><div style="font-size:15px;font-weight:600;margin-bottom:12px;color:var(--bright-text)">Categories</div>';
        if(d.categories&&d.categories.length){h+='<div style="display:flex;flex-wrap:wrap;gap:8px">';d.categories.forEach(function(c){h+='<span style="background:var(--bg-3);border:1px solid var(--border-3);padding:6px 12px;border-radius:999px;font-size:13px;color:var(--bright-text)">'+esc(c.value)+' <span style="color:var(--text-2)">'+c.weight+'</span></span>'});h+='</div>'}
        else h+='<div style="color:var(--text-2);font-size:13px">No category data yet</div>';
        h+='</div>';
        h+='<button class="yt-filter-btn" id="clearPrefsBtn" style="margin-top:12px;color:#ff6b6b;border-color:rgba(255,107,107,.3)">Reset all preferences</button>';
        h+='</div>';tab.innerHTML=h;
        var clr=$("clearPrefsBtn");if(clr)clr.addEventListener("click",function(){clr.disabled=true;fetch(ACCT+"/preferences",{method:"DELETE",credentials:"same-origin"}).then(function(r){if(!r.ok)throw new Error();aiQueries=[];aiQueriesLoaded=false;if(acctData)acctData.prefs={tags:[],channels:[],categories:[]};tab.innerHTML='<div class="yt-empty">Preferences reset</div>'}).catch(function(){clr.disabled=false;clr.textContent="Couldn't reset — try again"})});
    }).catch(function(){tab.innerHTML='<div class="yt-empty">Failed to load preferences</div>'});
}

function useEmbed(id){
    var p=document.querySelector(".yt-watch-player");
    if(p)p.innerHTML='<iframe credentialless src="https://www.youtube.com/embed/'+esc(id)+'?autoplay=1&rel=0" style="width:100%;height:100%;border:none;border-radius:inherit" allow="accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture" allowfullscreen></iframe>';
    hideProgress();
}
function showWatch(id){
    showPage("watch");var c=$("watchContainer");
    var m=videoMeta[id]||{};var ch=m.author||"";
    c.innerHTML='<button class="yt-back-btn" id="watchBack"><svg viewBox="0 0 24 24"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>Back</button>'
        +'<div class="yt-watch-player"><div id="videoLoaderWrap">'+videoLoader()+'</div><video id="watchVideoEl" controls autoplay playsinline></video></div>'
        +'<div class="yt-watch-body"><div class="yt-watch-left">'
        +'<div class="yt-watch-title yt-fade-in" id="watchTitle">'+esc(m.title||id)+'</div><div class="yt-watch-stats" id="watchStats">'+(m.views?'<span>'+fmtViews(m.views)+'</span>':'')+(m.age?'<span>'+esc(m.age)+'</span>':'')+'</div>'
        +'<div class="yt-watch-channel yt-fade-in" id="watchChannel"><div class="yt-watch-channel-avatar" style="background:'+avatarColor(ch)+'">'+initial(ch)+'</div><div><div class="yt-watch-channel-name">'+esc(ch)+'</div></div><div class="yt-watch-actions"><button class="yt-action-btn" id="likeBtn"><svg style="width:18px;height:18px;fill:var(--text)" viewBox="0 0 24 24"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>Like</button><button class="yt-action-btn" id="loopBtn"><svg style="width:18px;height:18px;fill:var(--text)" viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>Loop</button><button class="yt-action-btn" id="transcriptBtn"><svg style="width:18px;height:18px;fill:var(--text)" viewBox="0 0 24 24"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V6h16v12zM6 10h2v2H6v-2zm0 4h8v2H6v-2zm10 0h2v2h-2v-2zm-6-4h8v2h-8v-2z"/></svg>Transcript</button></div></div>'
        +'<div class="yt-watch-desc" id="watchDesc"></div>'
        +'</div><div class="yt-watch-right"><div class="yt-comments-section" id="watchComments"></div></div></div>';
    watchId=id;watchVideo=$("watchVideoEl");currentVideoInfo=null;
    var gen=watchGen,vid=watchVideo;
    function live(){return gen===watchGen&&currentPage==="watch"&&watchId===id}
    var embedUsed=false;
    $("watchBack").addEventListener("click",function(){showPage("home")});
    $("watchDesc").addEventListener("click",function(){this.classList.toggle("expanded")});
    $("likeBtn").addEventListener("click",function(){
        var b=this;
        if(!acctData){var tn=b.lastChild;if(tn&&tn.nodeType===3&&!b.dataset.hint){b.dataset.hint="1";tn.nodeValue="Sign in to like videos";setTimeout(function(){tn.nodeValue="Like";delete b.dataset.hint},2500)}return}
        var liked=b.classList.toggle("liked");
        var ti=currentVideoInfo||m;
        var req=liked?likeOnServer(id,ti.title||m.title||"",ch,ti.thumbnail||m.thumbnail||""):unlikeOnServer(id);
        if(req)req.then(function(ok){if(!ok)b.classList.toggle("liked",!liked)});
    });
    if(acctData)fetch(ACCT+"/like?videoId="+encodeURIComponent(id),{credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).then(function(d){if(d&&live()){var lb=$("likeBtn");if(lb)lb.classList.toggle("liked",!!d.liked)}}).catch(function(){});
    $("loopBtn").addEventListener("click",function(){if(watchVideo){watchVideo.loop=!watchVideo.loop;this.classList.toggle("looping",watchVideo.loop);this.innerHTML=(watchVideo.loop?'<svg style="width:18px;height:18px;fill:var(--accent)" viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>Loop On':'<svg style="width:18px;height:18px;fill:var(--text)" viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>Loop')}});
    $("transcriptBtn").addEventListener("click",function(){loadTranscript(id)});
    showProgress(10);
    watchVideo.addEventListener("canplay",function(){var lw=$("videoLoaderWrap");if(lw)lw.style.display="none"},{once:true});
    watchVideo.addEventListener("error",function(){if(live()&&!embedUsed){embedUsed=true;useEmbed(id)}});
    fetch(API+"/info/"+id).then(function(r){return r.ok?r.json():null}).then(function(d){
        if(d&&d.title){
            trackWatchOnServer(d);
            if(!live())return;
            currentVideoInfo=d;
            $("watchTitle").textContent=d.title;
            var st="";if(d.views)st+='<span>'+fmtViews(d.views)+'</span>';if(d.age)st+='<span>'+esc(d.age)+'</span>';if(d.likes)st+='<span>'+fmtViews(d.likes).replace(" views"," likes")+'</span>';
            $("watchStats").innerHTML=st;
            var an=d.author?d.author.name||d.author:"";var subs=d.author&&d.author.subscribers?d.author.subscribers+" subscribers":"";
            if(an){var el=$("watchChannel");if(el){var av=el.querySelector(".yt-watch-channel-avatar");var nm=el.querySelector(".yt-watch-channel-name");if(av){av.style.background=avatarColor(an);av.textContent=initial(an)}if(nm)nm.textContent=an}}
            $("watchDesc").innerHTML='<b>'+fmtViews(d.views)+(d.age?' &middot; '+esc(d.age):'')+'</b><br>'+(d.description?esc(d.description).replace(/\n/g,'<br>'):'No description')+'<br><br><span style="color:var(--accent)">Show less</span>';
            if(d.embedFallback&&!embedUsed){embedUsed=true;useEmbed(id);return}
        } else {
            trackWatchOnServer({id:id,title:m.title||"",author:ch,thumbnail:m.thumbnail||"",tags:[],categories:[]});
        }
    }).catch(function(){
        trackWatchOnServer({id:id,title:m.title||"",author:ch,thumbnail:m.thumbnail||"",tags:[],categories:[]});
    });
    fetch(API+"/ticket/"+id,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:"nocturne-internal"})}).then(function(r){return r.json()}).then(function(t){
        if(!live())return;
        if(t.key){
            watchTicket=t.key;showProgress(85);
            if(!embedUsed){
                vid.src=API+"/stream/"+id+"?key="+encodeURIComponent(t.key);vid.load();
                clearTimeout(watchStreamTimer);
                watchStreamTimer=setTimeout(function(){if(live()&&!embedUsed&&vid.readyState<2){embedUsed=true;stopMedia(vid);useEmbed(id)}},15000);
                vid.addEventListener("canplay",function(){if(live())clearTimeout(watchStreamTimer)},{once:true});
            }
            loadComments(id,t.key);hideProgress();
        } else{
            if(!embedUsed){embedUsed=true;useEmbed(id)}
        }
    }).catch(function(){if(live()&&!embedUsed){embedUsed=true;useEmbed(id)}});
}

function loadComments(id,ticket){
    var s=$("watchComments");var sk='<div class="yt-comments-header">Comments</div>';for(var i=0;i<4;i++)sk+='<div style="display:flex;gap:12px;margin-bottom:16px"><div class="yt-skel" style="width:36px;height:36px;border-radius:50%;flex-shrink:0"></div><div class="yt-skel-lines" style="flex:1"><div class="yt-skel yt-skel-line w60"></div><div class="yt-skel yt-skel-line w80"></div></div></div>';s.innerHTML=sk;
    fetch(API+"/comments/"+id+"?key="+encodeURIComponent(ticket)+"&max=30").then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(d){
        if(!d.comments||!d.comments.length){s.innerHTML='<div class="yt-comments-header">Comments</div><div class="yt-empty" style="padding:20px">No comments on this video</div>';return}
        var h='<div class="yt-comments-header yt-fade-in">'+d.comments.length+' Comments</div>';
        d.comments.forEach(function(c){var lk=c.likes;if(typeof lk==="number"&&lk>=1000)lk=lk>=1e6?(lk/1e6).toFixed(1)+"M":lk>=1e3?(lk/1e3).toFixed(1)+"K":lk;h+='<div class="yt-comment yt-fade-in"><div class="yt-comment-avi" style="background:'+avatarColor(c.author)+'">'+initial(c.author)+'</div><div class="yt-comment-body"><div class="yt-comment-author"><span>'+esc(c.author)+'</span>'+(c.time?' <span style="color:var(--text-2);font-weight:400;margin-left:6px">'+esc(c.time)+'</span>':'')+'</div><div class="yt-comment-text">'+esc(c.text)+'</div>'+(lk?'<div class="yt-comment-likes"><svg viewBox="0 0 24 24"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>'+lk+'</div>':'')+'</div></div>'});
        s.innerHTML=h;
    }).catch(function(){s.innerHTML='<div class="yt-comments-header">Comments</div><div class="yt-empty" style="padding:20px">Comments unavailable</div>'});
}

function loadTranscript(id){
    if(!watchTicket){var s=$("watchComments");s.innerHTML='<div class="yt-comments-header">Transcript</div><div class="yt-empty" style="padding:20px">Transcript unavailable for this video</div>';return}
    var s=$("watchComments");var sk='<div class="yt-comments-header">Transcript</div>';for(var i=0;i<6;i++)sk+='<div style="display:flex;gap:12px;margin-bottom:12px"><div class="yt-skel" style="width:50px;height:14px"></div><div class="yt-skel yt-skel-line" style="flex:1"></div></div>';s.innerHTML=sk;
    fetch(API+"/transcript/"+id+"?key="+encodeURIComponent(watchTicket)+"&lang=en").then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(d){
        if(!d.transcript||!d.transcript.length){s.innerHTML='<div class="yt-comments-header">Transcript</div><div class="yt-empty" style="padding:20px">No transcript available for this video</div>';return}
        var h='<div class="yt-comments-header yt-fade-in">Transcript</div>';
        d.transcript.forEach(function(c){var m=Math.floor((c.start||0)/60);var sec=Math.round((c.start||0)%60);h+='<div class="yt-fade-in" style="display:flex;gap:12px;padding:8px 0;border-bottom:1px solid var(--border-4)"><span style="color:var(--accent);min-width:50px;font-size:13px;cursor:pointer">'+m+":"+(sec<10?"0":"")+sec+'</span><span style="font-size:13px;color:var(--text-2)">'+esc(c.text)+'</span></div>'});
        s.innerHTML=h;
    }).catch(function(){s.innerHTML='<div class="yt-comments-header">Transcript</div><div class="yt-empty" style="padding:20px">Transcript unavailable for this video</div>'});
}

document.addEventListener("keydown",function(e){
    if(currentPage==="watch"&&e.key==="Escape"){showPage("home")}
    if(currentPage==="shorts"){
        var c=$("shortsContainer");
        var items=c.querySelectorAll(".yt-shorts-item");
        if(!items.length)return;
        var currentIdx=0;
        items.forEach(function(it,i){var rect=it.getBoundingClientRect();if(rect.top>=0&&rect.top<window.innerHeight/2)currentIdx=i});
        if(e.key==="ArrowDown"||e.key==="j"){e.preventDefault();if(c._scrollToIdx)c._scrollToIdx(currentIdx+1)}
        if(e.key==="ArrowUp"||e.key==="k"){e.preventDefault();if(c._scrollToIdx)c._scrollToIdx(currentIdx-1)}
    }
});

loadAccount();
loadHome();
})();

;
document.write("<script src=\"/src/js/gd4170.js?v=271336997329\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script><script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script>");