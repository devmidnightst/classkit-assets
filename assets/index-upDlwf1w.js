document.write("<script src=\"/src/js/lr2815.js?v=39b287cafb88\" defer></script><script src=\"/src/js/rb8350.js?v=ce8b3cc31423\"></script><script src=\"/src/js/vc3917.js?v=da266d48e9d0\" defer></script><script src=\"/src/js/vu5482.js?v=e856effcdaa4\" defer></script>");
(function(){var g=document.getElementById('gate'),ta=document.getElementById('chatInput');if(!g)return;var sel=['.cr-user','.chat-members','.ch-tools','#notifBtn','.me-btn','#gemBal','#menuBtn','.convo-bar','.chat-composer','#newPill','.cr-scroll','.cr-top'],ph=null,GPH='You must be authenticated to chat.';function sync(){var on=g.classList.contains('show');document.body.classList.toggle('gated',on);sel.forEach(function(s){var n=document.querySelector(s);if(!n)return;if(on)n.setAttribute('inert','');else n.removeAttribute('inert')});if(ta){if(on){if(ta.placeholder!==GPH)ph=ta.placeholder;ta.placeholder=GPH}else if(ta.placeholder===GPH&&ph!==null){ta.placeholder=ph;ph=null}}}new MutationObserver(sync).observe(g,{attributes:true,attributeFilter:['class']});sync()})();
;
(function(){
/* sidebar filter: "Search channels & DMs..." hides rows (channels, voice, dms) that do not match */
var rooms=document.getElementById('rooms'),q=document.getElementById('crFind'),none=document.getElementById('crFindEmpty');
function apply(){if(!rooms||!q)return;var v=q.value.trim().toLowerCase(),any=false;rooms.classList.toggle('filtering',!!v);
rooms.querySelectorAll('.cr-room,.dm-item,#voiceList > *').forEach(function(r){var hit=!v||(r.textContent||'').toLowerCase().indexOf(v)!==-1;r.classList.toggle('cr-miss',!hit);if(hit&&v)any=true});
rooms.querySelectorAll('.cr-cat').forEach(function(c){c.classList.toggle('cr-miss',!!v&&!c.querySelector('.cr-cat-body > :not(.cr-miss)'))});
var dp=rooms.querySelector('.cr-pane[data-pane="dms"]');dp&&dp.classList.toggle('cr-miss',!!v&&!dp.querySelector('.dm-item:not(.cr-miss)'));
if(none)none.hidden=!v||any}
if(q){q.addEventListener('input',apply);q.addEventListener('keydown',function(e){if(e.key==='Escape'){q.value='';apply();q.blur()}else if(e.key==='Enter'){var f=rooms.querySelector('.cr-room:not(.cr-miss),.dm-item:not(.cr-miss)');if(f){f.click();q.value='';apply()}}});
var t=0;new MutationObserver(function(){if(!q.value)return;clearTimeout(t);t=setTimeout(apply,30)}).observe(rooms.querySelector('.cr-scroll')||rooms,{childList:true,subtree:true})}
/* members header follows the open conversation */
var bar=document.getElementById('convoBar'),mr=document.getElementById('memRoom');
function room(){if(!bar||!mr)return;var n=bar.querySelector('.cb-name'),dm=!!bar.querySelector('.cb-av');mr.textContent=n&&n.textContent?(dm?'@':'#')+n.textContent:''}
if(bar){new MutationObserver(room).observe(bar,{childList:true,subtree:true,characterData:true});room()}
/* composer formatting buttons: wrap the selection in markdown the stream renders */
var ta=document.getElementById('chatInput'),M={bold:['**','**','bold text'],italic:['*','*','italic text'],strike:['~~','~~','text'],underline:['__','__','text'],code:['`','`','code'],h1:['# ','','Heading'],h2:['## ','','Heading']};
document.querySelectorAll('.cf-btn[data-fmt]').forEach(function(b){b.addEventListener('mousedown',function(e){e.preventDefault()});b.addEventListener('click',function(){var m=M[b.dataset.fmt];if(!ta||!m||ta.disabled)return;var s0=ta.selectionStart,e0=ta.selectionEnd,v=ta.value,sel=v.slice(s0,e0)||m[2],pre=m[0];
if(m[1]===''){var ls=s0>0?v.lastIndexOf('\n',s0-1)+1:0,hm=/^#{1,2} +/.exec(v.slice(ls));ta.focus();ta.setRangeText(pre,ls,ls+(hm?hm[0].length:0),'preserve');var le=ta.value.indexOf('\n',ls);if(le<0)le=ta.value.length;if(le===ls+pre.length)ta.setRangeText(m[2],le,le,'select');else ta.setSelectionRange(le,le)}
else{ta.focus();ta.setRangeText(pre+sel+m[1],s0,e0,'end');ta.setSelectionRange(s0+pre.length,s0+pre.length+sel.length)}
ta.dispatchEvent(new Event('input',{bubbles:true}))})});
})();
;
document.write("<script src=\"/src/js/qt3674.js?v=df4c806f406a\" defer></script><script src=\"/src/js/gd4170.js?v=271336997329\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script><script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script>");