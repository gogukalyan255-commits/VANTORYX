const $ = id => document.getElementById(id);
const paths = {
  card:"M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM2 9h20M6 15h4",
  leaf:"M5 18C1 6 13 7 21 3c0 11-2 17-11 17a7 7 0 0 1-5-2Zm-2 4 6-8 6-4",
  layers:"M12 3 2 8l10 5 10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  diamond:"M7 4h10l5 6-10 11L2 10ZM2 10h20M7 4l5 17L17 4",
  panel:"M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16",
  compose:"M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M17 4l3 3M10 11l8-8a2.1 2.1 0 0 1 3 3l-8 8-4 1Z",
  search:"M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5",
  library:"M4 4v16m4-16v16m4-13v13m3-16 6 15",
  settings:"M9 4l.6-2h4.8l.6 2 2.4 1.5 2.2-.3 2.3 4-1.5 1.6v2.5l1.5 1.6-2.3 4-2.2-.4-2.4 1.4-.6 2.1H9.6L9 19.9l-2.4-1.4-2.2.4-2.3-4 1.5-1.6v-2.5L2.1 9.2l2.3-4 2.2.3ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z",
  user:"M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm-11 12v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1",
  more:"M5 12h.1M12 12h.1M19 12h.1",
  down:"m6 9 6 6 6-6",up:"M12 20V4m-7 7 7-7 7 7",arrowDown:"M12 4v16m-7-7 7 7 7-7",
  private:"M10 3a9 9 0 0 1 4 0m4 2q1 1 2 3m1 4q0 2-1 4m-3 3q-2 2-5 2m-4-1-5 1 1-4m-1-4q-.5-2 .5-4m2-3 1.2-1",
  plus:"M5 12h14M12 5v14",
  globe:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-5 4-5 16 0 20 5-4 5-16 0-20Z",
  mic:"M8.5 6a3.5 3.5 0 1 1 7 0v6a3.5 3.5 0 1 1-7 0ZM5 11v1a7 7 0 1 0 14 0v-1m-7 8v3",
  pen:"M4 15 16 3a2.1 2.1 0 0 1 3 0l2 2a2.1 2.1 0 0 1 0 3L9 20l-6 1Zm10-10 5 5M4 15l5 5",
  bulb:"M9 18c0-4-4-4-4-9a7 7 0 1 1 14 0c0 5-4 5-4 9Zm1 3h4",
  code:"m7 6-5 6 5 6M17 6l5 6-5 6M14 3l-4 18",
  book:"M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  calendar:"M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 14h.5m3 0h.5m3 0h.5m-8 3.5h.5m3 0h.5",
  x:"m6 6 12 12M6 18 18 6",
  sliders:"M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zm6 10h4v4h-4z",
  bolt:"m14 2-11 12h8l-1 8 11-12h-8z",
  text:"M4 5h16M4 10h14M4 15h16M4 20h8",
  download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  file:"M5 2h9l5 5v15H5ZM14 2v6h5m-10 5h6m-6 4h6",
  stop:"M6 6h12v12H6Z",
  pin:"m14 3 7 7m-6-6-6 5-3 1-2 2 8 8 2-2 1-3 5-6M8 16l-6 6",
  trash:"M3 6h18m-16 0 1 15h12l1-15M9 6V3h6v3M10 10v7m4-7v7",
  copy:"M9 9h12v12H9ZM6 15H3V3h12v3",
  retry:"M20 10a8 8 0 1 0-1 7m1-13v6h-6",
  chat:"M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4Z",
  voice:"M11 4 5 9H2v6h3l6 5ZM15 8q4 4 0 8m3-11q7 7 0 14"
};
function icon(name) {
  const node = document.createElementNS("http://www.w3.org/2000/svg","svg");
  for (const [key, value] of Object.entries({width:19,height:19,viewBox:"0 0 24 24",fill:name==="stop"?"currentColor":"none",stroke:"currentColor","stroke-width":name==="more"?3:1.7,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":true})) node.setAttribute(key,value);
  const path = document.createElementNS(node.namespaceURI,"path");
  path.setAttribute("d",paths[name]); node.append(path);
  return node;
}
for (const el of document.querySelectorAll("[data-icon]")) el.prepend(icon(el.dataset.icon));
function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className || "";
  if (text) el.textContent = text;
  return el;
}
function button(text, fn, image, className="option") {
  const el = element("button",className,className==="icon-btn"?"":text);
  el.type = "button"; el.onclick = fn;
  if (image) el.prepend(icon(image));
  if (className === "icon-btn") { el.title = text; el.setAttribute("aria-label",text); }
  return el;
}
const promptBox = $("prompt"), feed = $("feed"), log = $("messages"), stage = $("stage");
const dialog = $("tool-dialog"), body = $("dialog-content");
const mobile = matchMedia("(max-width:800px)");
let chatReady = false, chats = [], transcript = [], selectedId = null, temporary = false, research = false;
let loadingAccount = true;
let epoch = 0, controller, fileData, noticeTimer, recording;
function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem("vantoryx."+key)) ?? fallback; } catch { return fallback; }
}
function writeLocal(key, data) {
  try { localStorage.setItem("vantoryx."+key, JSON.stringify(data)); return true; }
  catch { notify("Browser storage is unavailable or full. Download this chat to keep a copy."); return false; }
}
let style = readLocal("style","balanced");
function notify(message) {
  $("toast").textContent = message; $("toast").hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(()=> $("toast").hidden = true,4200);
}
function closeSidebar() {
  $("shell").classList.remove("open"); $("shade").hidden = true;
}
function toggleMenu() {
  if (mobile.matches) {
    $("shell").classList.toggle("open"); $("shade").hidden = !$("shell").classList.contains("open");
  } else $("shell").classList.toggle("collapsed");
}
$("expand").onclick = $("collapse").onclick = toggleMenu;
$("shade").onclick = closeSidebar;
mobile.addEventListener("change",closeSidebar);
function showDialog(title, ...children) {
  closeSidebar(); $("dialog-title").textContent = title;
  body.replaceChildren(...children);
  if (!dialog.open) dialog.showModal();
}
dialog.querySelector(".dialog-close").onclick = () => dialog.close();
for (const modal of [dialog,accountDialog]) modal.addEventListener("click",e=>{if(e.target===modal) modal.close();});
const prompts = {
  Write:["Help me write a clear email requesting feedback on my project.","Turn these notes into a polished paragraph. Ask me to paste the notes first.","Create a short story about a city where time runs backwards."],
  Brainstorm:["Give me ten affordable science fair ideas involving light or sound.","Suggest five creative ways to present my project. Ask about the audience first.","Help me find a memorable name for my new app."],
  Code:["Build a small to-do list in HTML, CSS, and JavaScript.","Explain recursion with a Python example and a short exercise.","Help me debug my code. Ask for the code and error message first."],
  Learn:["Explain gravity like I’m new to physics, then quiz me.","Teach me five common Spanish phrases with pronunciation tips.","Explain how photosynthesis works step by step."],
  Plan:["Make a realistic one-week study schedule. Ask what subjects I have first.","Create a packing checklist for a weekend camping trip.","Break a big project into milestones. Ask me about my deadline."]
};
function fillPrompt(text) {
  dialog.close(); promptBox.value = text; resize(); promptBox.focus();
}
function restoreQuestion(text, useResearch) {
  // Saved turns use the same attachment marker as the chat request.
  const marker = /\n\n\[Attached text: ([^\r\n\]]{0,90})\]\n/.exec(text);
  clearFile();
  if (marker && marker.index > 0) {
    showAttachment(marker[1], text.slice(marker.index + marker[0].length));
    text = text.slice(0, marker.index);
  }
  setResearch(useResearch);
  fillPrompt(text);
}
function library(category="Write") {
  const tabs = element("div","tabs");
  for (const name of Object.keys(prompts)) {
    const tab = button(name,()=>library(name),null,"tab");
    tab.setAttribute("aria-pressed",name===category); tabs.append(tab);
  }
  showDialog("Prompt library",tabs,...prompts[category].map(text => button(text,()=>fillPrompt(text),"compose")));
}
$("library").onclick = ()=>library();
for (const el of document.querySelectorAll("[data-category]")) el.onclick = ()=>library(el.dataset.category);
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme==="dark"?"dark":"light";
  document.querySelector('meta[name="theme-color"]').content = theme==="dark"?"#1c211f":"#fdfdfb";
}
applyTheme(readLocal("theme","light"));
function settings() {
  const tabs = element("div","tabs");
  for (const theme of ["light","dark"]) {
    const tab = button(theme==="light"?"Light":"Dark",()=>{applyTheme(theme);writeLocal("theme",theme);settings();},null,"tab");
    tab.setAttribute("aria-pressed",document.documentElement.dataset.theme===theme);
    tabs.append(tab);
  }
  const sendHelp = mobile.matches ? "Tap the arrow to send. Enter adds a new line." : "Press Enter to send and Shift + Enter for a new line.";
  showDialog("Settings",element("strong","","Appearance"),tabs,element("p","","Choose a response style in the Nexus menu. "+sendHelp),
    button("Account details",()=>{dialog.close();accountButton.click();},"user"),
    button("Plans & payments",()=>{dialog.close();$("show-plans").click();},"card"),
    button("Privacy and sources",about,"private"));
}
function about() {
  showDialog("Privacy and sources",
    element("p","","AI Horde volunteer workers process your messages, including recent context and attached text. Keep sensitive information out of chats. AI answers can be wrong."),
    element("p","","Research sends your question to English Wikipedia and adds excerpts from matching articles. Check the source links for context."),
    element("p","","Guest chats stay in this browser. Signed-in chats are saved in your workspace. Temporary chats skip history here, but AI workers still receive your prompts."),
    element("p","","Dictation uses your browser’s speech service when available. It may send audio to a speech provider."));
}
$("settings").onclick = settings; $("about").onclick = about;
$("profile").onclick = ()=>accountHub.open("workspace");
function styleMenu(open) {
  $("styles").hidden = !open;
  $("model").setAttribute("aria-expanded",open);
}
function setStyle(name) {
  style = ["concise","detailed"].includes(name) ? name : "balanced";
  $("style-label").textContent = style==="balanced"?"":style[0].toUpperCase()+style.slice(1);
  for(const el of document.querySelectorAll("[data-style]")) el.setAttribute("aria-pressed",el.dataset.style===style);
  styleMenu(false);
}
setStyle(style);
$("model").onclick = ()=>styleMenu($("styles").hidden);
document.addEventListener("click",e=>{ if(!e.target.closest(".picker")) styleMenu(false); });
for(const el of document.querySelectorAll("[data-style]")) el.onclick = ()=>{setStyle(el.dataset.style);writeLocal("style",style);};

const cloud = () => Boolean(signedInUser && activeWorkspaceId && config.conversationsEnabled);
const legacy = () => Boolean(signedInUser && activeWorkspaceId && !config.conversationsEnabled);
const chatPath = () => "/api/conversations?workspace_id="+encodeURIComponent(activeWorkspaceId);
function orderChats() {
  chats.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||Date.parse(b.updated_at)-Date.parse(a.updated_at));
}
function redrawList() {
  const area=$("recent"); area.replaceChildren();
  orderChats();
  for (const pinned of [true,false]) {
    const group=chats.filter(chat=>!!chat.pinned===pinned);
    if (pinned && !group.length) continue;
    area.append(element("div","caption",pinned?"Pinned":"Recent chats"));
    if (!chats.length) area.append(element("div","empty","Your chats will appear here."));
    for (const chat of group) {
      const row = element("div","chat-item"+(chat.id===selectedId?" active":""));
      const open=button(chat.title,()=>openChat(chat),null,"chat-title"); open.title=chat.title;
      row.append(open,button("Options for "+chat.title,()=>chatOptions(chat),"more","icon-btn"));area.append(row);
    }
  }
  const title = temporary ? "Temporary chat" : chats.find(c=>c.id===selectedId)?.title||"";
  $("current-title").textContent=title;
  document.title=(title||"Nexus")+" · Vantoryx";
  $("export").hidden=!transcript.length;
}
async function change(chat, action, extra={}) {
  const version=epoch;
  try {
    if (cloud()) await requestJson("/api/conversations",{method:"POST",body:JSON.stringify({workspaceId:activeWorkspaceId,id:chat.id,action,...extra})});
    if(version!==epoch) return;
    if(action==="delete") chats=chats.filter(c=>c.id!==chat.id);
    else Object.assign(chat,extra);
    if (!signedInUser) writeLocal("chats",chats);
    if(action==="delete" && selectedId===chat.id) startChat();
    else redrawList();
    dialog.close();
  } catch(error) {body.append(element("p","error",error.message));}
}
function chatOptions(chat) {
  if(controller) return notify("Stop the current reply to manage chats.");
  const cancel=()=>button("Cancel",()=>dialog.close(),null,"secondary-button");
  showDialog(chat.title,
    button(chat.pinned?"Unpin":"Pin",()=>change(chat,"pin",{pinned:!chat.pinned}),"pin"),
    button("Rename",()=>{
      const field=element("input");field.value=chat.title;field.maxLength=100;field.setAttribute("aria-label","Chat title");
      const actions=element("div","dialog-actions");
      const note=element("p","error","Enter a chat title.");
      note.id="rename-note";note.setAttribute("role","status");field.setAttribute("aria-describedby",note.id);
      const save=button("Save",async()=>{
        save.disabled=field.disabled=true;
        try {await change(chat,"rename",{title:field.value.trim()});}
        finally {field.disabled=false;field.oninput();}
      },null,"primary-button");
      field.oninput=()=>{
        const title=field.value.trim();
        note.hidden=Boolean(title);
        field.setAttribute("aria-invalid",!title);
        save.disabled=!title||title===chat.title;
      };
      field.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)save.click();};actions.append(cancel(),save);
      field.oninput();showDialog("Rename chat",field,note,actions);field.select();
    },"pen"),
    button("Delete",()=>{
      const actions=element("div","dialog-actions");
      actions.append(cancel(),button("Delete chat",()=>change(chat,"delete"),null,"secondary-button danger"));
      showDialog("Delete chat?",element("p","","“"+chat.title+"” and all its messages will be permanently deleted."),actions);
    },"trash","option danger")
  );
}
function searchChats() {
  const field=element("input"), results=element("div");
  field.type="search";field.placeholder="Search chat titles";field.setAttribute("aria-label",field.placeholder);
  field.oninput=()=>{
    const matches=chats.filter(c=>c.title.toLowerCase().includes(field.value.trim().toLowerCase()));
    results.replaceChildren(...matches.map(c=>button(c.title,()=>{dialog.close();openChat(c);},"chat")));
    if(!matches.length) results.append(element("p","",chats.length?"No matching chats.":"Start a chat to see it here."));
  };
  field.onkeydown=e=>{if(e.key==="Enter")results.querySelector("button")?.click();};
  field.oninput();showDialog("Search chats",field,results);field.focus();
}
$("search").onclick=searchChats;
function jump() {feed.scrollTop=feed.scrollHeight;$("jump").hidden=true;}
function atBottom(){return feed.scrollHeight-feed.clientHeight-feed.scrollTop<90;}
feed.onscroll=()=>{$("jump").hidden=atBottom();};
$("jump").onclick=jump;
function resetChat(isTemp=false) {
  epoch++; controller?.abort();controller=null;
  window.speechSynthesis?.cancel();recording?.abort();
  selectedId=null;transcript=[];log.replaceChildren();temporary=isTemp;
  stage.classList.add("fresh"); $("jump").hidden=true;
  $("temporary").setAttribute("aria-pressed",temporary);
  $("temporary-note").hidden=!temporary;
  promptBox.value="";clearFile();closeSidebar();redrawList();setResearch(false);
}
function startChat(temp=false) {
  resetChat(temp);
  chatReady=true;
  if(legacy()&&!temp) {temporary=true;$("temporary").setAttribute("aria-pressed","true");$("temporary-note").hidden=false;}
  resize();promptBox.focus();
}
$("new-chat").onclick=()=>{
  const empty=stage.classList.contains("fresh")&&!promptBox.value&&!fileData;
  startChat();
  if(empty) notify("New chat ready.");
};
$("temporary").onclick=()=>{if(temporary&&legacy())switchWorkspace();else startChat(!temporary);};
async function openChat(chat) {
  resetChat();const version=epoch;selectedId=chat.id;chatReady=false;resize();redrawList();
  stage.classList.remove("fresh");log.append(element("div","pending","Opening chat"));
  try {
    const rows=cloud()?(await requestJson(chatPath()+"&id="+encodeURIComponent(chat.id))).messages:chat.messages;
    if (version!==epoch) return;
    transcript=rows.slice(); render();jump();
  } catch(error) { if(version===epoch){startChat();notify(error.message);} }
  finally {if(version===epoch){chatReady=true; resize();}}
}
async function switchWorkspace() {
  // During startup the user may already be typing or reading an attachment.
  // A deliberate workspace or account switch still clears the previous draft.
  if(!loadingAccount) resetChat();
  const version=epoch;chatReady=false;chats=[];redrawList();
  $("profile-name").textContent=signedInUser?.email|| (signedInUser?"Account":"Guest");
  $("profile-note").textContent=signedInUser?(activeWorkspaceId?"Synced workspace":"History unavailable"):"Local history";
  $("avatar").replaceChildren(signedInUser?.email?.[0]?.toUpperCase()||icon("user"));
  profilePanel.sync();
  try {
    if(cloud()) {
      const data=await requestJson(chatPath());
      if(version===epoch) chats=data.conversations;
    } else if(legacy()&&!temporary) {
      const data=await requestJson("/api/workspace-messages?workspace_id="+encodeURIComponent(activeWorkspaceId));
      if(version===epoch) {transcript=data.messages;render();jump();}
    } else if(!signedInUser) {
      const stored=readLocal("chats",[]);
      chats=Array.isArray(stored)?stored.filter(c=>c&&typeof c.title==="string"&&Array.isArray(c.messages)):[];
    }
  } catch(error) {notify(error.message);}
  finally {if(version===epoch){chatReady=true;redrawList();resize();profilePanel.sync();}}
}
function saveResult(data) {
  if(temporary) return;
  if(signedInUser) {
    if(!data.saved) notify("This answer could not be saved. Download a copy to keep it.");
    if(data.conversation){
      selectedId=data.conversation.id;
      chats=[data.conversation,...chats.filter(c=>c.id!==selectedId)];
    }
  } else {
    const old=chats.find(c=>c.id===selectedId);
    selectedId ||= crypto.randomUUID();
    const chat={id:selectedId,title:old?.title||transcript[0].content.slice(0,64),pinned:old?.pinned||false,updated_at:new Date().toISOString(),messages:transcript.slice()};
    chats=[chat,...chats.filter(c=>c.id!==selectedId)];
    writeLocal("chats",chats);
  }
}
function sourceLinks(parent,sources) {
  const list=element("div","sources");
  for (const [i,source] of sources.entries()) {
    if(!/^https:\/\/en\.wikipedia\.org\/wiki\//.test(source.url))continue;
    const link=element("a","","["+(i+1)+"] "+source.title);
    link.href=source.url;link.target="_blank";link.rel="noopener noreferrer";list.append(link);
  }
  const credit=element("div","credit","Wikipedia contributors · ");
  const license=element("a","","CC BY-SA 4.0");
  license.href="https://creativecommons.org/licenses/by-sa/4.0/";license.target="_blank";license.rel="noopener noreferrer";
  credit.append(license," · Excerpts shortened");parent.append(list,credit);
}
function message(row,index) {
  const el=element("article","message "+row.role);log.append(el);
  if(row.role==="user"){ el.textContent=row.content;return el; }
  const head=element("div","assistant-brand","Nexus");
  const mark=element("img");mark.src="/mark.svg";mark.alt="";head.prepend(mark);el.append(head);
  const answer=element("div","answer");el.append(answer);
  if(!row.content) return answer;
  window.renderMarkdown(answer,row.content);
  if(row.sources?.length)sourceLinks(el,row.sources);
  const actions=element("div","message-actions");
  actions.append(button("Copy answer",async()=>{
    try{await navigator.clipboard.writeText(row.content);notify("Answer copied");}catch{notify("Select the answer to copy it.");}
  },"copy","icon-btn"));
  if("speechSynthesis" in window) actions.append(button("Read aloud or stop",()=>{
    if(speechSynthesis.speaking){speechSynthesis.cancel();return;}
    const utterance=new SpeechSynthesisUtterance(row.content);
    utterance.onerror=e=>{if(!["canceled","interrupted"].includes(e.error))notify("Read aloud is unavailable in this browser.");};
    speechSynthesis.speak(utterance);
  },"voice","icon-btn"));
  if(index===transcript.length-1&&index>0&&!legacy()&&!controller) {
    actions.append(button("Regenerate answer",()=>sendMessage(transcript[index-1].content,true,Boolean(row.sources?.length)),"retry","icon-btn"));
    actions.append(button("Reuse question",()=>restoreQuestion(transcript[index-1].content,Boolean(row.sources?.length)),"pen","icon-btn"));
  }
  el.append(actions);return el;
}
function render() {
  log.replaceChildren();stage.classList.toggle("fresh",!transcript.length);
  transcript.forEach(message);redrawList();
}
$("export").onclick=()=>{
  const text=transcript.map(m=>"## "+(m.role==="user"?"You":"Nexus")+"\n\n"+m.content+
    (m.sources?.length?"\n\n"+m.sources.map(s=>"- "+s.title+" · "+s.url).join("\n")+"\n\nWikipedia contributors · CC BY-SA 4.0 · Excerpts shortened":"")).join("\n\n");
  const a=element("a");a.download="Vantoryx-chat.md";a.href=URL.createObjectURL(new Blob([text],{type:"text/markdown"}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};

function setResearch(on) {
  research=on;$("research").setAttribute("aria-pressed",on);
  $("privacy").textContent=on?"Research uses English Wikipedia and AI Horde volunteers. Avoid sensitive information.":"Messages go to AI Horde volunteers. Avoid sensitive information.";
  promptBox.placeholder=on?"Ask a question to research on Wikipedia…":"Ask Nexus anything…";
  resize();
}
$("research").onclick=()=>{setResearch(!research);promptBox.focus();};
function resize() {
  promptBox.style.height="auto";promptBox.style.height=promptBox.scrollHeight+"px";
  const limit=research?400:6000;
  $("counter").textContent=promptBox.value.length>limit*.8?promptBox.value.length+"/"+limit:"";
  const send=$("send"), label=controller?"Stop generating":"Send message";
  if(send.title!==label){send.title=label;send.setAttribute("aria-label",label);send.replaceChildren(icon(controller?"stop":"up"));}
  send.disabled=!controller&&(loadingAccount||!chatReady||!promptBox.value.trim()||promptBox.value.length>limit);
}
promptBox.oninput=resize;
promptBox.onkeydown=e=>{
  if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&!mobile.matches){e.preventDefault();if(!controller)$("chat-form").requestSubmit();}
};
function clearFile() {
  fileData=null;$("file").value="";$("attachment").hidden=true;resize();
}
function showAttachment(name,text) {
  fileData={name,text};$("file-name").textContent=name||"Attached text";$("attachment").hidden=false;
}
$("attach").onclick=()=>$("file").click();
$("attachment").querySelector("button").onclick=clearFile;
$("file").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  const version=epoch;clearFile();
  if(file.size>40000||!/\.(txt|md|csv|json|js|ts|html|css|py|java|go|rs|c|cpp|xml|log|sql|yaml|yml)$/i.test(file.name))return notify("Choose a small text or source code file.");
  try{
    const text=await file.text();
    if(epoch!==version)return;
    if(!text.trim()||text.includes("\0")||text.length>10000)return notify("Choose a readable text file of up to 10,000 characters.");
    const name=file.name.slice(0,90).replace(/[\r\n\]]/g,"");
    showAttachment(name,text);
    promptBox.focus();
  } catch {notify("This file could not be read.");}
};
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
if(Recognition){
  $("mic").hidden=false;
  $("mic").onclick=()=>{
    if(recording){recording.stop();return;}
    const recognizer=new Recognition(),version=epoch;
    recognizer.lang=navigator.language;recognizer.onresult=e=>{
      if(version!==epoch||recording!==recognizer)return;
      promptBox.value=(promptBox.value+" "+e.results[0][0].transcript).trim();resize();promptBox.focus();
    };
    recognizer.onend=()=>{if(recording===recognizer){recording=null;$("mic").setAttribute("aria-pressed","false");}};
    recognizer.onerror=e=>{if(e.error!=="aborted")notify("Dictation unavailable. Check microphone permission or type instead.");};
    try{recording=recognizer;recognizer.start();$("mic").setAttribute("aria-pressed","true");notify("Listening…");}
    catch{recognizer.onend();notify("Dictation is unavailable.");}
  };
}
async function readReply(response,update) {
  if(!response.headers.get("content-type")?.includes("ndjson")){
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.answer)throw new Error(data.error||"Nexus could not finish this answer.");
    return data;
  }
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer="";
  try {
    for(;;) {
      const {done,value}=await reader.read(); if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      const lines=buffer.split("\n");buffer=lines.pop();
      for(const line of lines) {
        if(!line.trim())continue;
        const data=JSON.parse(line);
        if(data.error)throw new Error(data.error);
        if(data.answer)return data;
        update(data);
      }
    }
    throw new Error("The connection closed before the answer finished.");
  } finally{reader.releaseLock();}
}
async function sendMessage(text,regenerate=false,useResearch=research) {
  if(controller||!chatReady||!text.trim())return;
  if(text.length>16000)return notify("Shorten your question or attachment to 16,000 characters combined.");
  const version=epoch;
  const current=new AbortController();controller=current;
  const original=transcript.slice();
  if(regenerate)transcript=transcript.slice(0,-1);
  else transcript=[...transcript,{role:"user",content:text}];
  window.speechSynthesis?.cancel();recording?.abort();
  render();resize();
  const answer=message({role:"assistant",content:""});
  answer.className="pending";answer.textContent="Connecting to Nexus";jump();
  const context=[];
  let budget=16000;
  for(const {role,content} of transcript.slice(-20).reverse()) {
    if(content.length>budget)break;
    context.unshift({role,content});budget-=content.length;
  }
  const payload={messages:context,style,research:useResearch,stream:true};
  if(!temporary && signedInUser && activeWorkspaceId) {
    payload.workspaceId=activeWorkspaceId;
    if(cloud()){payload.conversationId=selectedId;payload.replaceLast=Boolean(regenerate&&selectedId);}
  }
  let partial="";
  try {
    const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal:current.signal});
    const data=await readReply(response,event=>{
      if(version!==epoch)return;
      const follow=atBottom();
      if(event.status&&!partial)answer.textContent=event.status;
      if(event.delta){partial+=event.delta;answer.className="answer-text";answer.textContent=partial;}
      if(follow)jump();
    });
    if(version!==epoch||current.signal.aborted)return;
    const follow=atBottom();
    transcript.push({role:"assistant",content:data.answer,sources:data.sources||[]});
    saveResult(data);controller=null;render();if(follow)jump();
  } catch(error) {
    if(version!==epoch)return;
    transcript=original;controller=null;
    render();stage.classList.remove("fresh");
    if(!regenerate)message({role:"user",content:text});
    const problem=element("article","message assistant");
    problem.append(element("p","note",current.signal.aborted?"Reply stopped.":error.message||"Could not connect to Nexus."));
    if(partial)problem.prepend(element("p","answer-text",partial));
    const actions=element("div","message-actions");
    actions.append(button("Retry",()=>sendMessage(text,regenerate,useResearch),"retry","secondary-button"),button("Edit question",()=>{render();restoreQuestion(text,useResearch);},"pen","secondary-button"));
    problem.append(actions);log.append(problem);jump();
  } finally {
    if(version===epoch){controller=null;resize();if(!mobile.matches&&!dialog.open&&!accountDialog.open)promptBox.focus();}
  }
}
$("chat-form").onsubmit=e=>{
  e.preventDefault();
  if(controller){controller.abort();return;}
  if(loadingAccount||!chatReady||!promptBox.value.trim())return;
  if(promptBox.value.length>(research?400:6000))return notify("Shorten your question or turn off Research.");
  const text=promptBox.value.trim()+(fileData?"\n\n[Attached text: "+fileData.name+"]\n"+fileData.text:"");
  if(text.length>16000)return notify("Shorten the question or attachment to 16,000 characters combined.");
  promptBox.value="";clearFile();sendMessage(text);
};
document.addEventListener("keydown",e=>{
  if(accountDialog.open||dialog.open||$("plans-dialog").open)return;
  if(e.key==="Escape"){styleMenu(false);closeSidebar();if(controller)controller.abort();}
  if(!(e.ctrlKey||e.metaKey))return;
  if(e.key.toLowerCase()==="k"){e.preventDefault();searchChats();}
  if(e.key.toLowerCase()==="o"&&e.shiftKey){e.preventDefault();$("new-chat").click();}
});
initialize().finally(()=>{loadingAccount=false;resize();});
