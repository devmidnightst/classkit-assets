document.write("<script src=\"/src/js/lr2815.js?v=39b287cafb88\" defer></script>");

(function(){
var ws, myPeerId, myUsername, currentChannel, currentChannelName="", muted=false, deafened=false;
var peerConnections={}, remoteAudios={}, userVolumes={}, localStream=null;
var analyserNodes={}, speakingState={};

var ICE_DEFAULT={iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]};
var ICE=ICE_DEFAULT; // hello.iceServers (STUN + optional TURN) when the server sends them
var channelState=[]; // public channels as last rendered: hello/channels give the full list, channels-delta the changes

var channelArea=document.getElementById("channelArea");
var toolbar=document.getElementById("toolbar");
var tbInfo=document.getElementById("tbInfo");
var btnMic=document.getElementById("btnMic");
var btnDeafen=document.getElementById("btnDeafen");
var btnHang=document.getElementById("btnHang");
var authWall=document.getElementById("authWall");
var vcNotice=document.getElementById("vcNotice");
var vcNoticeBtn=document.getElementById("vcNoticeBtn");
var noticeAction=null;

function showNotice(title,sub,btnText,action){
    document.getElementById("vcNoticeTitle").textContent=title;
    document.getElementById("vcNoticeSub").textContent=sub;
    noticeAction=action||null;
    vcNoticeBtn.textContent=btnText||"";
    vcNoticeBtn.style.display=btnText?"":"none";
    vcNotice.style.display="";
    channelArea.style.display="none";
}
function hideNotice(){
    vcNotice.style.display="none";
    noticeAction=null;
    channelArea.style.display="";
}
vcNoticeBtn.onclick=function(e){
    e.preventDefault();
    var fn=noticeAction;
    if(fn)fn();
};

function connect(){
    var proto=location.protocol==="https:"?"wss":"ws";
    var url=proto+"://"+location.host+"/api/voice";
    var sid;try{sid=localStorage.getItem("noc-session")}catch(_){}
    // prefer the short-lived url ticket /mirror/session.js keeps (bugs.md M4)
    try{var c=JSON.parse(localStorage.getItem("noc-url-ticket")||"null");if(sid&&c&&c.s===sid.slice(0,12)&&c.exp-Date.now()>300000&&/^nt_[A-Za-z0-9_-]+$/.test(c.t))sid=c.t}catch(_){}
    if(sid)url+="?sid="+encodeURIComponent(sid);
    ws=new WebSocket(url);
    ws.onmessage=function(e){
        var msg;try{msg=JSON.parse(e.data)}catch(_){return}
        handle(msg);
    };
    ws.onclose=function(e){
        cleanupAll();
        toolbar.classList.remove("visible");
        currentChannel=null;
        updateToolbarInfo();
        var code=e&&e.code;
        if(code===4003){
            showNotice("Voice access ended","Your voice access was removed. Reload the page to try again.","Reconnect",function(){showNotice("Reconnecting…","",null);connect()});
            return;
        }
        if(code===4401){
            showNotice("Signed out","You were signed out, so voice was disconnected.","Sign in",function(){location.href="/account.html"});
            return;
        }
        showNotice("Reconnecting…","Lost the connection to voice. Trying again in a moment.",null);
        setTimeout(connect,3000);
    };
    ws.onerror=function(){};
}

function send(msg){if(ws&&ws.readyState===1)ws.send(JSON.stringify(msg))}

function handle(msg){
    switch(msg.type){
        case "hello":
            myPeerId=msg.peerId;
            myUsername=msg.username;
            ICE=Array.isArray(msg.iceServers)&&msg.iceServers.length?{iceServers:msg.iceServers}:ICE_DEFAULT;
            hideNotice();
            if(muted)send({type:"mute",muted:true});
            if(deafened)send({type:"deafen",deafened:true});
            renderChannels(msg.channels);
            break;
        case "channels":
            renderChannels(msg.channels);
            break;
        case "channels-delta":
            applyChannelDelta(msg.channels);
            break;
        case "joined":
            currentChannel=msg.channel&&typeof msg.channel==="object"?msg.channel.id:msg.channel;
            currentChannelName=msg.channel&&typeof msg.channel==="object"?msg.channel.name:"";
            toolbar.classList.add("visible");
            updateToolbarInfo();
            renderChannels(channelState);
            msg.members.forEach(function(m){
                if(m.peerId!==myPeerId) createPeer(m.peerId,true);
            });
            break;
        case "left":
            cleanupAll();
            currentChannel=null;
            currentChannelName="";
            toolbar.classList.remove("visible");
            updateToolbarInfo();
            renderChannels(channelState);
            break;
        case "peer-joined":
            if(msg.member)createPeer(msg.member.peerId,false);
            break;
        case "peer-left":
            destroyPeer(msg.peerId);
            break;
        case "peer-update":
            break;
        case "offer":
            handleOffer(msg);
            break;
        case "answer":
            handleAnswer(msg);
            break;
        case "ice-candidate":
            handleIce(msg);
            break;
    }
}

function applyChannelDelta(list){
    if(!Array.isArray(list)||!list.length)return;
    var next=channelState.map(function(ch){
        var d=null;
        for(var i=0;i<list.length;i++)if(list[i]&&list[i].id===ch.id)d=list[i];
        if(!d)return ch;
        var rm=Array.isArray(d.remove)?d.remove:[];
        var up=Array.isArray(d.upsert)?d.upsert:[];
        var ms=(ch.members||[]).filter(function(m){
            return rm.indexOf(m.peerId)<0&&!up.some(function(u){return u.peerId===m.peerId});
        }).concat(up);
        ms.sort(function(a,b){return a.peerId-b.peerId});
        return {id:ch.id,name:ch.name,category:ch.category,members:ms};
    });
    renderChannels(next);
}

var channelRenderVersion=0;
var channelRenderFrame=0;

function renderChannels(channels){
    channelState=Array.isArray(channels)?channels:[];
    var version=++channelRenderVersion;
    if(channelRenderFrame)cancelAnimationFrame(channelRenderFrame);
    channelRenderFrame=0;
    var fragment=document.createDocumentFragment();
    var jobs=[];
    (Array.isArray(channels)?channels:[]).forEach(function(ch){
        var panel=document.createElement("div");
        panel.className="vc-panel";
        var inThis=currentChannel===ch.id;
        var head=document.createElement("div");
        head.className="vc-head";
        var title=document.createElement("h2");
        title.textContent=ch.name;
        var right=document.createElement("div");
        right.style.cssText="display:flex;align-items:center;gap:8px";
        var memberList=Array.isArray(ch.members)?ch.members:[];
        var count=document.createElement("span");
        count.className="vc-count";
        count.textContent=memberList.length+" online";
        right.appendChild(count);
        var btn=document.createElement("button");
        btn.className="vc-join "+(inThis?"leave":"join");
        btn.textContent=inThis?"Leave":"Join";
        btn.onclick=function(){
            if(inThis){send({type:"leave"})}
            else{
                getMic().then(function(){send({type:"join",channel:ch.id})}).catch(function(err){
                    alert("Microphone access is required for voice chat.");
                });
            }
        };
        if(currentChannel&&!inThis)btn.disabled=true;
        right.appendChild(btn);
        head.appendChild(title);
        head.appendChild(right);
        panel.appendChild(head);
        var membersEl=document.createElement("div");
        membersEl.className="vc-members";
        if(!memberList.length){
            var empty=document.createElement("div");
            empty.className="vc-empty";
            empty.textContent="No one here yet";
            membersEl.appendChild(empty);
        }else{
            jobs.push({data:memberList,target:membersEl,inThis:inThis,index:0});
        }
        panel.appendChild(membersEl);
        fragment.appendChild(panel);
    });
    channelArea.replaceChildren(fragment);
    if(!jobs.length)return;
    function appendBatch(){
        channelRenderFrame=0;
        if(version!==channelRenderVersion)return;
        var job=jobs[0];
        var batch=document.createDocumentFragment();
        var end=Math.min(job.index+24,job.data.length);
        while(job.index<end)batch.appendChild(makeMemberEl(job.data[job.index++],job.inThis));
        job.target.appendChild(batch);
        if(job.index>=job.data.length)jobs.shift();
        if(jobs.length)channelRenderFrame=requestAnimationFrame(appendBatch);
    }
    channelRenderFrame=requestAnimationFrame(appendBatch);
}
function makeMemberEl(m,showControls){
    var el=document.createElement("div");
    el.className="vc-member";
    el.id="member-"+m.peerId;
    var av=document.createElement("div");
    av.className="vc-avatar";
    av.textContent=m.username.charAt(0);
    el.appendChild(av);
    var name=document.createElement("span");
    name.className="vc-name"+(m.peerId===myPeerId?" is-you":"");
    name.textContent=m.username+(m.peerId===myPeerId?" (you)":"");
    el.appendChild(name);
    if(m.muted){
        var mi=document.createElement("span");
        mi.className="vc-muted-icon";
        mi.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M5 10a7 7 0 0 0 11.36 5.36"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>';
        el.appendChild(mi);
    }
    if(showControls&&m.peerId!==myPeerId){
        var ctrl=document.createElement("div");
        ctrl.className="vc-controls";
        var vol=document.createElement("input");
        vol.type="range";
        vol.className="vc-vol";
        vol.min="0";vol.max="100";vol.value=userVolumes[m.peerId]!=null?userVolumes[m.peerId]:"100";
        vol.title="Volume";
        vol.oninput=function(){
            userVolumes[m.peerId]=parseInt(vol.value,10);
            applyVolume(m.peerId);
        };
        ctrl.appendChild(vol);
        el.appendChild(ctrl);
    }
    return el;
}

function updateToolbarInfo(){
    var ch=currentChannel;
    tbInfo.textContent="";
    if(!ch)return;
    var label=currentChannelName||(ch.charAt(0).toUpperCase()+ch.slice(1));
    var strong=document.createElement("strong");
    strong.textContent=label;
    tbInfo.appendChild(document.createTextNode("Connected to "));
    tbInfo.appendChild(strong);
}

async function getMic(){
    if(localStream)return localStream;
    localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    if(muted)localStream.getAudioTracks().forEach(function(t){t.enabled=false});
    return localStream;
}

function createPeer(peerId,initiator){
    if(peerConnections[peerId])return;
    var pc=new RTCPeerConnection(ICE);
    peerConnections[peerId]=pc;
    if(localStream){
        localStream.getTracks().forEach(function(t){pc.addTrack(t,localStream)});
    }
    pc.ontrack=function(e){
        var audio=document.createElement("audio");
        audio.autoplay=true;
        audio.srcObject=e.streams[0];
        document.body.appendChild(audio);
        remoteAudios[peerId]=audio;
        applyVolume(peerId);
        if(deafened)audio.volume=0;
        setupSpeakingDetection(peerId,e.streams[0]);
    };
    pc.onicecandidate=function(e){
        if(e.candidate)send({type:"ice-candidate",to:peerId,candidate:e.candidate});
    };
    // "disconnected" often recovers by itself: wait, then let the original
    // offerer try an ICE restart before giving up on the peer.
    var restarts=0,stateTimer=0;
    function checkState(){
        stateTimer=0;
        if(peerConnections[peerId]!==pc||pc.connectionState==="connected")return;
        if(initiator&&restarts<2){
            restarts++;
            pc.createOffer({iceRestart:true}).then(function(offer){
                return pc.setLocalDescription(offer);
            }).then(function(){
                send({type:"offer",to:peerId,sdp:pc.localDescription});
            }).catch(function(){});
            stateTimer=setTimeout(checkState,10000);
        }else if(!initiator&&restarts<1){
            restarts++;
            stateTimer=setTimeout(checkState,20000);
        }else{
            destroyPeer(peerId);
        }
    }
    pc.onconnectionstatechange=function(){
        var st=pc.connectionState;
        if(st==="connected"||st==="closed"){
            if(st==="connected")restarts=0;
            clearTimeout(stateTimer);stateTimer=0;
            return;
        }
        if((st==="disconnected"||st==="failed")&&!stateTimer){
            stateTimer=setTimeout(checkState,st==="failed"?0:5000);
        }
    };
    if(initiator){
        pc.createOffer().then(function(offer){
            return pc.setLocalDescription(offer);
        }).then(function(){
            send({type:"offer",to:peerId,sdp:pc.localDescription});
        });
    }
}

function handleOffer(msg){
    if(!peerConnections[msg.from])createPeer(msg.from,false);
    var pc=peerConnections[msg.from];
    pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).then(function(){
        return pc.createAnswer();
    }).then(function(answer){
        return pc.setLocalDescription(answer);
    }).then(function(){
        send({type:"answer",to:msg.from,sdp:pc.localDescription});
    });
}

function handleAnswer(msg){
    var pc=peerConnections[msg.from];
    if(pc)pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
}

function handleIce(msg){
    var pc=peerConnections[msg.from];
    if(pc&&msg.candidate)pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(function(){});
}

function destroyPeer(peerId){
    var pc=peerConnections[peerId];
    if(pc){pc.close();delete peerConnections[peerId]}
    var audio=remoteAudios[peerId];
    if(audio){audio.srcObject=null;audio.remove();delete remoteAudios[peerId]}
    if(analyserNodes[peerId]){try{analyserNodes[peerId].src.disconnect();analyserNodes[peerId].analyser.disconnect()}catch(_){}delete analyserNodes[peerId];delete speakingState[peerId]}
    delete speakingState[peerId];
}

function cleanupAll(){
    Object.keys(peerConnections).forEach(destroyPeer);
    if(localStream){localStream.getTracks().forEach(function(t){t.stop()});localStream=null}
}

function applyVolume(peerId){
    var audio=remoteAudios[peerId];
    if(!audio)return;
    var v=userVolumes[peerId]!=null?userVolumes[peerId]:100;
    audio.volume=deafened?0:Math.max(0,Math.min(1,v/100));
}

function setupSpeakingDetection(peerId,stream){
    try{
        var ctx=sharedAudioCtx||(sharedAudioCtx=new (window.AudioContext||window.webkitAudioContext)());
        if(ctx.state==="suspended")ctx.resume().catch(function(){});
        var src=ctx.createMediaStreamSource(stream);
        var analyser=ctx.createAnalyser();
        analyser.fftSize=512;
        analyser.smoothingTimeConstant=0.4;
        src.connect(analyser);
        analyserNodes[peerId]={analyser:analyser,data:new Uint8Array(analyser.frequencyBinCount),src:src};
        startSpeakingLoop();
    }catch(_){}
}
var sharedAudioCtx=null,speakingTimer=0;
function startSpeakingLoop(){if(!speakingTimer)speakingTimer=setTimeout(speakingLoop,50)}

function speakingLoop(){
    speakingTimer=0;
    if(document.hidden){if(Object.keys(analyserNodes).length)speakingTimer=setTimeout(speakingLoop,400);return}
    for(var pid in analyserNodes){
        var node=analyserNodes[pid];
        node.analyser.getByteFrequencyData(node.data);
        var sum=0;
        for(var i=0;i<node.data.length;i++)sum+=node.data[i];
        var avg=sum/node.data.length;
        var speaking=avg>15;
        if(speaking!==speakingState[pid]){
            speakingState[pid]=speaking;
            var el=document.getElementById("member-"+pid);
            if(el){
                var av=el.querySelector(".vc-avatar");
                if(av){if(speaking)av.classList.add("vc-speaking");else av.classList.remove("vc-speaking")}
            }
        }
    }
    if(Object.keys(analyserNodes).length)speakingTimer=setTimeout(speakingLoop,50);
}

btnMic.onclick=function(){
    muted=!muted;
    btnMic.classList.toggle("off",muted);
    btnMic.title=muted?"Unmute":"Mute";
    if(localStream)localStream.getAudioTracks().forEach(function(t){t.enabled=!muted});
    send({type:"mute",muted:muted});
};

btnDeafen.onclick=function(){
    deafened=!deafened;
    btnDeafen.classList.toggle("off",deafened);
    btnDeafen.title=deafened?"Undeafen":"Deafen";
    Object.keys(remoteAudios).forEach(function(pid){applyVolume(parseInt(pid,10))});
    send({type:"deafen",deafened:deafened});
    if(deafened&&!muted)btnMic.click();
};

btnHang.onclick=function(){
    send({type:"leave"});
};

function checkAuth(){
fetch("/api/auth/me",{credentials:"same-origin",cache:"no-store"}).then(function(r){if(!r.ok&&r.status!==401&&r.status!==403)throw new Error("auth check failed");return r.json()}).then(function(me){
    if(!me||!me.authenticated||!me.user){
        vcNotice.style.display="none";
        authWall.style.display="";
        channelArea.style.display="none";
        return;
    }
    hideNotice();
    connect();
}).catch(function(){
    showNotice("Couldn't reach Nocturne","Check your connection and try again.","Retry",function(){showNotice("Connecting…","",null);checkAuth()});
});
}
checkAuth();
})();

;
document.write("<script src=\"/src/js/gd4170.js?v=271336997329\" defer></script><script src=\"/src/js/email-nudge.js?v=1\" defer></script><script src=\"/src/js/wz6714.js?v=0c8baa2fafaa\" defer></script>");