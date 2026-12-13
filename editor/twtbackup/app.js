// ===== 이미지 저장: GitHub 저장소 data/images/twtbackup/ (ghdb.js · 이 기기의 GitHub 토큰) =====
const MAX_THREAD_ITEMS = 40; // 한 번에 불러올 최대 트윗 수
const GH_IMG_DIR = "data/images/twtbackup/";
const GH_PUBLIC_PREFIX = "https://hasion.love/" + GH_IMG_DIR;
const OLD_SUPABASE_PREFIX = "https://dvalxqujceuhfshatilq.supabase.co/storage/v1/object/public/images/"; // 예전에 올린 이미지
const EXT_BY_TYPE = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
const MAX_VIDEO_BYTES = 60 * 1024 * 1024; // 이보다 큰 동영상은 올리지 않고 X 원본 주소 그대로
const isVideoSrc = (src) => /^data:video\//i.test(src || "") || /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src || "");
// X 사진은 ?name=orig 를 붙이면 원본 크기
function fullSrc(src) {
  if (!/^https:\/\/pbs\.twimg\.com\/media\//i.test(src || "")) return src;
  try { const url = new URL(src); url.searchParams.set("name", "orig"); return url.href; } catch { return src; }
}
// 첨부 하나 (사진 또는 동영상) — 누르면 원본 팝업
function mediaTag(src, alt, attrs = "") {
  return isVideoSrc(src)
    ? `<video src="${escHtml(src)}" controls playsinline preload="metadata" data-media ${attrs}></video>`
    : `<img src="${escHtml(src)}" alt="${alt}" loading="lazy" data-media ${attrs}>`;
}
// 여러 장이면 옆으로 넘기는 슬라이드 (화살표 · 점 · n/N)
function mediaHtml(list, alt, cls) {
  if (!list?.length) return "";
  if (list.length === 1) return `<div class="${cls}" data-media-group>${mediaTag(list[0], alt)}</div>`;
  return `<div class="media-slider" data-media-group>
    <div class="media-track">${list.map((src, n) => `<div class="media-slide">${mediaTag(src, alt)}<span class="media-count">${n + 1}/${list.length}</span></div>`).join("")}</div>
    <button type="button" class="media-arrow prev" aria-label="이전" hidden>‹</button><button type="button" class="media-arrow next" aria-label="다음">›</button>
    <div class="media-dots">${list.map((_, n) => `<i${n ? "" : ' class="on"'}></i>`).join("")}</div>
  </div>`;
}
function bindSliders(root) {
  root.querySelectorAll(".media-slider").forEach((slider) => {
    const track = slider.querySelector(".media-track");
    const slides = [...track.children];
    const dots = [...slider.querySelectorAll(".media-dots i")];
    const prev = slider.querySelector(".prev"), next = slider.querySelector(".next");
    const current = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    const update = () => {
      const index = current();
      dots.forEach((dot, n) => dot.classList.toggle("on", n === index));
      prev.hidden = index <= 0;
      next.hidden = index >= slides.length - 1;
    };
    const go = (step) => track.scrollTo({ left: (current() + step) * track.clientWidth, behavior: "smooth" });
    prev.onclick = () => go(-1);
    next.onclick = () => go(1);
    dots.forEach((dot, n) => { dot.onclick = () => track.scrollTo({ left: n * track.clientWidth, behavior: "smooth" }); });
    track.addEventListener("scroll", () => requestAnimationFrame(update), { passive: true });
    update();
  });
}
const DEFAULT_MAIN = "#0f1419"; // 기본: 흰 배경 · 검정 글씨
const OLD_DEFAULT_MAIN = "#9b8f7f";
const isStoredUrl = (url) => url.startsWith(GH_PUBLIC_PREFIX) || url.startsWith(OLD_SUPABASE_PREFIX);

async function sha256Hex(blob) {
  try {
    const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
  }
}
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
// 같은 이미지는 해시가 같아서 중복 업로드되지 않음. 잠깐 사이 여러 장은 커밋 하나로 묶어서 올림
let ghRepo = null, ghPending = {}, ghWaiters = [], ghTimer = null;
function flushGhImages() {
  const files = ghPending, waiters = ghWaiters;
  ghPending = {}; ghWaiters = []; ghTimer = null;
  ghRepo.commit("twtbackup: 이미지 " + Object.keys(files).length + "장", files)
    .then(() => waiters.forEach((w) => w.resolve()), (e) => waiters.forEach((w) => w.reject(e)));
}
async function uploadImageBlob(blob) {
  if (!window.ghdb || !ghdb.hasToken()) throw new Error("GitHub 토큰 없음");
  ghRepo = ghRepo || ghdb.repo();
  const type = blob.type || "image/png";
  if (type.startsWith("video/") && blob.size > MAX_VIDEO_BYTES) throw new Error("동영상이 너무 큼");
  const name = `${await sha256Hex(blob)}.${EXT_BY_TYPE[type] || (type.startsWith("video/") ? "mp4" : "png")}`;
  const url = GH_PUBLIC_PREFIX + name;
  try { if ((await fetch(url, { method: "HEAD", cache: "no-store" })).ok) return url; } catch {}
  const sha = await ghRepo.putBlob(new Uint8Array(await blob.arrayBuffer()), null, true); // 공개 이미지라 암호화 안 함
  await new Promise((resolve, reject) => {
    ghPending[GH_IMG_DIR + name] = sha;
    ghWaiters.push({ resolve, reject });
    clearTimeout(ghTimer);
    ghTimer = setTimeout(flushGhImages, 600);
  });
  return url;
}
// =================================

const tweets = [
  { name: "백업하는 사람", handle: "@backup_note", date: "2026. 08. 19. 오후 5:42", text: "언젠가 사라질지도 모르는 기록을 위해, 오늘의 이야기를 남겨 둡니다.\n\n이 타래는 BackUp-X의 예시예요.", media: [] },
  { name: "백업하는 사람", handle: "@backup_note", date: "2026. 08. 19. 오후 5:44", text: "본문을 직접 수정한 뒤 티스토리용 서식이나 이미지로 저장할 수 있습니다.", media: [] }
];
const $ = (selector) => document.querySelector(selector);
const view = $("#textView");
let avatarData = "";
let avatarRemoteUrl = "";
let avatarImage = null;
let saveTimer = null;

// 자동 저장 없음: 새로고침하면 트윗은 처음부터 (예전에 기기에 쌓아 둔 작업 저장소는 지워서 용량 비움)
try { indexedDB.deleteDatabase("BackUpXDB"); } catch {}
// 폰트·글자 크기·색 같은 설정만 기억 (작음)
const SETTING_IDS = ["mainColor", "bg", "bg2", "bgMode", "gradientAngle", "card", "textSize", "font"];
function saveSettings() {
  try {
    const data = { recommendColors: $("#recommendColors").checked };
    SETTING_IDS.forEach((id) => { data[id] = $("#" + id).value; });
    localStorage.setItem("backupXSettings", JSON.stringify(data));
  } catch {}
}
// 실행 취소: 바뀔 때마다 (타자는 잠깐 멈췄을 때) 그 전 상태를 쌓아 둠
const undoStack = [], redoStack = [];
const snapshot = () => JSON.stringify({ tweets, avatarData, avatarRemoteUrl });
let lastSnapshot = "";
function updateHistoryButtons() {
  $("#undo").disabled = !undoStack.length;
  $("#redo").disabled = !redoStack.length;
}
function commitHistory() {
  const current = snapshot();
  if (current === lastSnapshot) return;
  if (lastSnapshot) undoStack.push(lastSnapshot);
  if (undoStack.length > 40) undoStack.shift();
  redoStack.length = 0; // 새로 고치면 되돌리기 기록은 사라짐
  lastSnapshot = current;
  updateHistoryButtons();
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; commitHistory(); saveSettings(); }, 500);
}
function flushHistory() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; commitHistory(); saveSettings(); }
}
function restoreSnapshot(text) {
  const state = JSON.parse(text);
  tweets.splice(0, tweets.length, ...state.tweets);
  avatarData = state.avatarData || "";
  avatarRemoteUrl = state.avatarRemoteUrl || "";
  avatarImage = null;
  if (avatarData) {
    avatarImage = new Image();
    if (!avatarData.startsWith("data:") && !avatarData.startsWith("blob:")) avatarImage.crossOrigin = "anonymous";
    avatarImage.onload = draw;
    avatarImage.onerror = () => { avatarImage = null; draw(); };
    avatarImage.src = avatarData;
  }
  lastSnapshot = text;
  updateHistoryButtons();
  render(); draw();
  if (!$("#imageView").hidden) renderImagePreview();
}
function undo() {
  flushHistory();
  if (!undoStack.length) return;
  redoStack.push(lastSnapshot);
  restoreSnapshot(undoStack.pop());
}
function redo() {
  flushHistory();
  if (!redoStack.length) return;
  undoStack.push(lastSnapshot);
  restoreSnapshot(redoStack.pop());
}
$("#undo").onclick = undo;
$("#redo").onclick = redo;
document.addEventListener("keydown", (event) => {
  // 글 고치는 칸 안에서는 브라우저 기본 되돌리기
  if (!(event.ctrlKey || event.metaKey) || event.target.closest?.("textarea,input")) return;
  const key = event.key.toLowerCase();
  if (key === "z" && !event.shiftKey) { event.preventDefault(); undo(); }
  else if ((key === "z" && event.shiftKey) || key === "y") { event.preventDefault(); redo(); }
});
function loadWorkspace() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("backupXSettings") || "null"); } catch {}
  if (saved) {
    for (const id of SETTING_IDS) if (saved[id] != null) $("#" + id).value = saved[id];
    if (saved.recommendColors != null) $("#recommendColors").checked = saved.recommendColors;
  }
  if (!$("#bgMode").value) $("#bgMode").value = "gradient";
  $("#gradientStart").value = $("#bg").value;
  $("#gradientAngleValue").textContent = $("#gradientAngle").value + "°";
  updateLoadButton();
  applySiteTheme($("#mainColor").value);
  $("#textSizeValue").textContent = $("#textSize").value + "px";
  applyTypography();
  updateBackgroundControls();
  render();
  lastSnapshot = snapshot();
}

async function ensureFontLoaded(font = $("#font").value) {
  if (!document.fonts) return;
  try {
    await document.fonts.load(`400 16px "${font}"`, "한글 폰트 적용 확인");
    await document.fonts.ready;
  } catch (error) {
    console.warn("웹폰트를 불러오지 못했습니다.", error);
  }
}

const FONT_STACKS = {
  "온글잎 박다현체": '"온글잎 박다현체","Ownglyph PDH",sans-serif',
  "Pretendard Variable": '"Pretendard Variable",sans-serif',
  "Noto Sans KR": '"Noto Sans KR",sans-serif',
  "KoPub Dotum Light": '"KoPub Dotum Light",sans-serif',
  "KoPub Dotum Medium": '"KoPub Dotum Medium",sans-serif',
  "KoPub Dotum Bold": '"KoPub Dotum Bold",sans-serif',
  "KoPub Batang Light": '"KoPub Batang Light",serif',
  "KoPub Batang Medium": '"KoPub Batang Medium",serif',
  "KoPub Batang Bold": '"KoPub Batang Bold",serif',
  "system-ui": 'system-ui,sans-serif',
  "Apple SD Gothic Neo": '"Apple SD Gothic Neo",sans-serif',
  "Malgun Gothic": '"Malgun Gothic",sans-serif',
  "Arial": 'Arial,sans-serif',
  "Georgia": 'Georgia,serif'
};

async function applyTypography() {
  const font = $("#font").value;
  document.documentElement.style.setProperty("--active-font", FONT_STACKS[font] || `"${font}", sans-serif`);
  document.documentElement.style.setProperty("--tweet-font-size", $("#textSize").value + "px");
  await ensureFontLoaded(font);
  document.body.dataset.activeFont = font;
}
function resizeTweetArea(area) {
  const minimumHeight = 120;
  area.style.height = "0px";
  area.style.height = Math.max(minimumHeight, area.scrollHeight + 2) + "px";
}
function resizeAllTweetAreas() {
  view.querySelectorAll("textarea").forEach(resizeTweetArea);
}
function settleTweetLayout() {
  requestAnimationFrame(() => requestAnimationFrame(resizeAllTweetAreas));
  document.fonts.ready.then(resizeAllTweetAreas);
}
window.addEventListener("resize", settleTweetLayout);
const escHtml = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[char]));
// 인용 트윗 카드 (X 화면처럼: 작은 프사 · 이름 · @아이디 · 날짜 / 본문 / 사진)
function quoteHtml(quote) {
  if (!quote) return "";
  return `<div class="tweet-quote">
    <div class="quote-head">${quote.avatar ? `<img class="quote-avatar" src="${escHtml(quote.avatar)}" alt="">` : ""}<b>${escHtml(quote.name)}</b><span>${escHtml(quote.handle)}${quote.date ? ` · ${escHtml(quote.date)}` : ""}</span></div>
    ${quote.text ? `<div class="quote-text">${escHtml(quote.text)}</div>` : ""}
    ${mediaHtml(quote.media, "인용 트윗 이미지", "quote-media")}
  </div>`;
}
// 동영상 저장: 받아서 파일로 내려받기 (다른 사이트 주소라 막히면 새 창으로 열기 → 길게 눌러/우클릭 저장)
async function saveVideo(src, button) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "받는 중…";
  try {
    const response = await fetch(src, { mode: "cors" });
    if (!response.ok) throw new Error(response.status);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const handle = String(tweets[0]?.handle || "").replace(/^@/, "");
    anchor.download = `${handle ? handle + "-" : ""}${Date.now()}.${EXT_BY_TYPE[blob.type] || "mp4"}`;
    anchor.href = objectUrl;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
    button.textContent = "✓ 저장됨";
  } catch (error) {
    console.warn("동영상 받기 실패, 새 창으로 엽니다", error);
    window.open(src, "_blank", "noopener");
    button.textContent = label;
  } finally {
    setTimeout(() => { button.disabled = false; button.textContent = label; }, 1500);
  }
}
function render() {
  view.innerHTML = tweets.map((tweet, index) => `
    <article class="tweet">
      <div class="avatar">${avatarData ? `<img src="${avatarData}" alt="프로필 사진">` : "BU"}</div>
      <div class="tweet-body">
        <div class="tweet-head"><div class="meta"><b class="meta-name">${tweet.name}</b><span class="meta-sub">${tweet.handle}<i>·</i>${tweet.date}</span></div></div>
        <textarea data-i="${index}">${tweet.text}</textarea>
        ${mediaHtml(tweet.media, "트윗 첨부 이미지", "tweet-media")}
        ${quoteHtml(tweet.quote)}
        <div class="tweet-media-tools"><label>원본 사진·동영상 ${tweet.media?.length ? "교체" : "추가"}<input type="file" accept="image/*,video/*" multiple data-media-i="${index}"></label>${tweet.media?.length ? `<button type="button" data-clear-media="${index}">사진 모두 지우기</button>` : ""}${tweet.quote ? `<button type="button" data-clear-quote="${index}">인용 지우기</button>` : ""}${[...(tweet.media || []), ...(tweet.quote?.media || [])].filter(isVideoSrc).map((src, n, list) => `<button type="button" data-save-video="${escHtml(src)}">동영상 저장${list.length > 1 ? " " + (n + 1) : ""}</button>`).join("")}</div>
        <div class="tweet-actions"><button type="button" class="insert-toggle" data-open-insert="${index}" aria-label="이 게시글 다음에 트윗 추가">+</button>${index > 0 ? `<button type="button" class="delete-tweet" data-delete-tweet="${index}" aria-label="이 게시글 삭제">×</button>` : ""}</div>
        <div class="thread-insert" data-insert-box="${index}" hidden><input data-insert-url="${index}" placeholder="이 다음에 넣을 트윗 링크 (여기서부터 최대 40개)"><button type="button" data-insert-go="${index}">추가</button></div>
      </div>
    </article>`).join("");
  view.querySelectorAll("textarea").forEach((area) => {
    resizeTweetArea(area);
    area.oninput = (event) => { tweets[Number(event.target.dataset.i)].text = event.target.value; resizeTweetArea(event.target); draw(); scheduleSave(); };
  });
  settleTweetLayout();
  view.querySelectorAll("[data-media-i]").forEach((input) => {
    input.onchange = async (event) => {
      const files = [...event.target.files];
      if (!files.length) return;
      const images = await Promise.all(files.map((file) => blobToDataUrl(file))); // GitHub엔 서식 복사할 때 올림
      tweets[Number(event.target.dataset.mediaI)].media = images;
      render(); draw(); scheduleSave();
    };
  });
  view.querySelectorAll("[data-save-video]").forEach((button) => {
    button.onclick = () => saveVideo(button.dataset.saveVideo, button);
  });
  view.querySelectorAll("[data-clear-quote]").forEach((button) => {
    button.onclick = () => { delete tweets[Number(button.dataset.clearQuote)].quote; render(); draw(); scheduleSave(); };
  });
  view.querySelectorAll("[data-clear-media]").forEach((button) => {
    button.onclick = () => { tweets[Number(button.dataset.clearMedia)].media = []; render(); draw(); scheduleSave(); };
  });
  view.querySelectorAll("[data-open-insert]").forEach((button) => {
    button.onclick = () => {
      const box = view.querySelector(`[data-insert-box="${button.dataset.openInsert}"]`);
      box.hidden = !box.hidden;
      if (!box.hidden) box.querySelector("input").focus();
    };
  });
  view.querySelectorAll("[data-delete-tweet]").forEach((button) => {
    button.onclick = () => {
      tweets.splice(Number(button.dataset.deleteTweet), 1);
      render(); draw(); scheduleSave();
      setImportStatus("done", `게시글 삭제 완료 · 총 ${tweets.length}개`, 100);
    };
  });
  view.querySelectorAll("[data-insert-go]").forEach((button) => {
    button.onclick = async () => {
      const index = Number(button.dataset.insertGo);
      const input = view.querySelector(`[data-insert-url="${index}"]`);
      try { await importLinkedTweet(input.value.trim(), index); }
      catch (error) { setImportStatus("error", error.message === "different author" ? "첫 트윗과 같은 계정의 링크만 추가할 수 있어요" : error.message === "nothing new" ? "이미 목록에 있는 트윗이에요" : error.message === "invalid url" ? "올바른 누락 트윗 링크를 입력해 주세요" : "트윗을 불러오지 못했습니다"); }
    };
  });
  bindSliders(view);
  applyTypography();
  settleTweetLayout();
}
render();

// 사진·동영상 누르면 원본 팝업 (× · 바깥 · Esc 로 닫기, 여러 장이면 ‹ › · 방향키)
const lightbox = { list: [], index: 0 };
function openLightbox(list, index) {
  lightbox.list = list; lightbox.index = index;
  let box = $("#lightbox");
  if (!box) {
    box = document.createElement("div");
    box.id = "lightbox";
    box.innerHTML = `<button type="button" class="lb-close" aria-label="닫기">×</button><button type="button" class="lb-nav lb-prev" aria-label="이전">‹</button><div class="lb-stage"></div><button type="button" class="lb-nav lb-next" aria-label="다음">›</button><div class="lb-count"></div>`;
    document.body.appendChild(box);
    box.onclick = (event) => {
      if (event.target.closest(".lb-prev")) return showLightbox(-1);
      if (event.target.closest(".lb-next")) return showLightbox(1);
      if (event.target === box || event.target.closest(".lb-close") || event.target.classList.contains("lb-stage")) closeLightbox();
    };
  }
  box.hidden = false;
  document.body.style.overflow = "hidden";
  showLightbox(0);
}
function showLightbox(step) {
  const { list } = lightbox;
  lightbox.index = Math.max(0, Math.min(list.length - 1, lightbox.index + step));
  const src = list[lightbox.index];
  const box = $("#lightbox");
  const stage = box.querySelector(".lb-stage");
  stage.replaceChildren();
  if (isVideoSrc(src)) {
    const video = document.createElement("video");
    Object.assign(video, { src, controls: true, autoplay: true, playsInline: true });
    stage.appendChild(video);
  } else {
    const image = document.createElement("img");
    image.alt = "원본 이미지";
    image.onerror = () => { if (image.src !== src) image.src = src; };
    image.src = fullSrc(src);
    stage.appendChild(image);
  }
  box.querySelector(".lb-prev").hidden = lightbox.index <= 0;
  box.querySelector(".lb-next").hidden = lightbox.index >= list.length - 1;
  box.querySelector(".lb-count").textContent = list.length > 1 ? `${lightbox.index + 1} / ${list.length}` : "";
}
function closeLightbox() {
  const box = $("#lightbox");
  if (!box || box.hidden) return;
  box.hidden = true;
  box.querySelector(".lb-stage").replaceChildren();
  document.body.style.overflow = "";
}
document.addEventListener("click", (event) => {
  const media = event.target.closest?.("#textView [data-media], #imageCapture [data-media]");
  if (!media || media.tagName === "VIDEO") return; // 동영상은 재생 버튼 그대로 (팝업은 사진만)
  event.preventDefault();
  const group = media.closest("[data-media-group]");
  const items = group ? [...group.querySelectorAll("[data-media]")] : [media];
  openLightbox(items.map((item) => item.getAttribute("src")), items.indexOf(media));
}, true);
document.addEventListener("keydown", (event) => {
  const box = $("#lightbox");
  if (!box || box.hidden) return;
  if (event.key === "Escape") closeLightbox();
  else if (event.key === "ArrowLeft") showLightbox(-1);
  else if (event.key === "ArrowRight") showLightbox(1);
});
window.applyImportedThread = (items) => {
  tweets.splice(0, tweets.length, ...items.map((item) => ({
    name: item.name || item.author?.name || "이름 없음",
    handle: item.handle || (item.username ? "@" + item.username : item.author?.username ? "@" + item.author.username : "@unknown"),
    date: item.date || item.created_at || "",
    text: item.text || "",
    media: (item.media || []).map((media) => media.original_url || media.url).filter(Boolean)
  })));
  const author = items[0]?.author || items[0] || {};
  const profileImage = author.profile_image_data || author.profile_image_url;
  avatarRemoteUrl = author.profile_image_url || (!String(profileImage || "").startsWith("data:") ? profileImage || "" : "");
  if (profileImage) {
    avatarData = profileImage;
    avatarImage = new Image();
    if (!profileImage.startsWith("data:")) avatarImage.crossOrigin = "anonymous";
    avatarImage.src = profileImage;
  }
  render();
  draw();
  setImportStatus("done", "불러오기 완료", 100);
  scheduleSave();
};
const helpBackdrop = $("#copyHelpBackdrop");
$("#copyHelp").onclick = () => { helpBackdrop.hidden = false; };
$("#copyHelpClose").onclick = () => { helpBackdrop.hidden = true; };
helpBackdrop.onclick = (event) => { if (event.target === helpBackdrop) helpBackdrop.hidden = true; };
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !helpBackdrop.hidden) helpBackdrop.hidden = true; });


function setImportStatus(type, label, percent = "") {
  const status = $("#status");
  status.hidden = false;
  status.className = "import-status" + (type ? " " + type : "");
  status.querySelector("span").textContent = label;
  status.querySelector("b").textContent = percent === "" ? "" : percent + "%";
}
function isTweetUrl(value) {
  return /^https?:\/\/(x\.com|twitter\.com)\/[^/]+\/status\/\d+/i.test(value.trim());
}
function updateLoadButton() {
  $("#load").disabled = !isTweetUrl($("#url").value);
}

function loadOEmbed(url) {
  return new Promise((resolve, reject) => {
    const callback = "backupXOembed" + Date.now() + Math.random().toString(36).slice(2);
    const script = document.createElement("script");
    const cleanup = () => { delete window[callback]; script.remove(); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("timeout")); }, 12000);
    window[callback] = (data) => { clearTimeout(timer); cleanup(); resolve(data); };
    script.onerror = () => { clearTimeout(timer); cleanup(); reject(new Error("load failed")); };
    script.src = `https://publish.x.com/oembed?omit_script=1&dnt=1&callback=${callback}&url=${encodeURIComponent(url)}`;
    document.head.appendChild(script);
  });
}
function parseOEmbed(data) {
  const doc = new DOMParser().parseFromString(data.html, "text/html");
  const paragraph = doc.querySelector("blockquote p");
  if (!paragraph) throw new Error("post unavailable");
  const canonicalUrl = data.url.split("?")[0];
  const linkedPosts = [...paragraph.querySelectorAll('a[href*="/status/"]')]
    .map((anchor) => anchor.href.split("?")[0])
    .filter((url, index, all) => url !== canonicalUrl && all.indexOf(url) === index);
  paragraph.querySelectorAll("a").forEach((anchor) => {
    if (/pic\.twitter\.com|t\.co/i.test(anchor.textContent)) anchor.remove();
  });
  const authorUrl = new URL(data.author_url);
  const dateLink = [...doc.querySelectorAll("blockquote > a")].pop();
  return {
    name: data.author_name || authorUrl.pathname.slice(1),
    username: authorUrl.pathname.split("/").filter(Boolean)[0],
    date: dateLink?.textContent?.trim() || "",
    text: paragraph.textContent.trim(),
    media: [],
    linkedPosts
  };
}
function tweetIdFromUrl(url) {
  return url.match(/status\/(\d+)/)?.[1] || "";
}
function formatTweetDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value || "" : new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
function fxStatusToItem(status, nested = false) {
  const author = status.author || {};
  const media = status.media?.all || status.media?.photos || [];
  const item = {
    name: author.name || author.screen_name || "이름 없음",
    handle: "@" + (author.screen_name || "unknown"),
    date: formatTweetDate(status.created_at),
    text: status.text || "",
    media: [...new Set(media.filter((item) => ["photo", "gif", "video"].includes(item.type)).map((item) => item.url).filter(Boolean))]
  };
  if (nested) item.avatar = author.avatar_url || "";
  else if (status.quote?.author) item.quote = fxStatusToItem(status.quote, true);
  return item;
}
async function loadFxThread(url) {
  const id = tweetIdFromUrl(url);
  const response = await fetch(`https://api.fxtwitter.com/2/thread/${id}`);
  if (!response.ok) throw new Error("thread failed");
  const data = await response.json();
  if (data.code && data.code !== 200) throw new Error("thread unavailable");
  const statuses = (data.thread?.length ? data.thread : [data.status]).filter((item) => item?.type === "status");
  if (!statuses.length) throw new Error("thread unavailable");
  return { statuses, status: data.status || statuses[0], author: data.author || data.status?.author || statuses[0]?.author };
}

// GitHub에 올리기 (서식 복사할 때만). 실패하면 원래 주소 그대로
async function uploadToGithub(url) {
  if (!url || url.startsWith("blob:") || isStoredUrl(url)) return url;
  try {
    const response = await fetch(url, url.startsWith("data:") ? {} : { mode: "cors", cache: "force-cache" });
    if (!response.ok) return url;
    let blob = await response.blob();
    if (!blob.type && isVideoSrc(url)) blob = new Blob([blob], { type: "video/mp4" });
    return await uploadImageBlob(blob);
  } catch (error) {
    console.warn("GitHub 업로드 실패, 원래 주소 사용", error);
    return url;
  }
}
// 서식 복사 전에 아직 안 올린 사진·동영상·프사를 전부 올리고 주소를 바꿔 둠
async function uploadAllMedia(onProgress) {
  if (!window.ghdb || !ghdb.hasToken()) return;
  const sources = new Set();
  const add = (src) => { if (src && !isStoredUrl(src) && !src.startsWith("blob:")) sources.add(src); };
  add(avatarData);
  tweets.forEach((tweet) => {
    (tweet.media || []).forEach(add);
    if (tweet.quote) { add(tweet.quote.avatar); (tweet.quote.media || []).forEach(add); }
  });
  if (!sources.size) return;
  const map = new Map();
  let done = 0;
  await Promise.all([...sources].map(async (src) => {
    map.set(src, await uploadToGithub(src));
    onProgress?.(++done, sources.size);
  }));
  const swap = (src) => map.get(src) || src;
  avatarData = swap(avatarData);
  tweets.forEach((tweet) => {
    tweet.media = (tweet.media || []).map(swap);
    if (tweet.quote) { tweet.quote.avatar = swap(tweet.quote.avatar); tweet.quote.media = (tweet.quote.media || []).map(swap); }
  });
  render();
  scheduleSave();
}

async function importLinkedTweet(url, insertAfter = null) {
  if (!isTweetUrl(url)) throw new Error("invalid url");
  const inserting = Number.isInteger(insertAfter);
  setImportStatus("", inserting ? "누락 트윗 불러오는 중" : "첫 트윗 불러오는 중", 25);
  let imported;
  let importedAuthor;
  try {
    setImportStatus("", inserting ? "누락 트윗 확인 중" : "이어지는 타래 확인 중", 55);
    const fx = await loadFxThread(url);
    importedAuthor = fx.author;
    if (inserting) {
      // 입력한 링크의 트윗부터 아래로 이어지는 같은 계정의 트윗을 최대 40개까지 가져옴
      const startIndex = fx.statuses.findIndex((status) => status.id === tweetIdFromUrl(url));
      const baseHandle = String(tweets[0]?.handle || "").replace(/^@/, "").toLowerCase();
      const startAuthor = (startIndex >= 0 ? fx.statuses[startIndex] : fx.status)?.author?.screen_name?.toLowerCase();
      if (startIndex < 0 || !baseHandle || startAuthor !== baseHandle) {
        imported = [fxStatusToItem(startIndex >= 0 ? fx.statuses[startIndex] : fx.status)];
      } else {
        imported = fx.statuses.slice(startIndex)
          .filter((status) => status.author?.screen_name?.toLowerCase() === baseHandle)
          .slice(0, MAX_THREAD_ITEMS)
          .map(fxStatusToItem);
      }
    } else {
      const rootAuthor = fx.statuses[0]?.author?.screen_name?.toLowerCase();
      imported = fx.statuses.filter((status) => status.author?.screen_name?.toLowerCase() === rootAuthor).slice(0, MAX_THREAD_ITEMS).map(fxStatusToItem);
    }
  } catch {
    const tweet = parseOEmbed(await loadOEmbed(url));
    imported = [{ name: tweet.name, handle: "@" + tweet.username, date: tweet.date, text: tweet.text, media: [] }];
  }
  if (inserting && tweets.length && tweets[0].handle.toLowerCase() !== imported[0].handle.toLowerCase()) throw new Error("different author");
  if (inserting) {
    // 이미 목록에 있는 트윗은 중복 추가하지 않음
    const exists = (tweet) => tweets.some((item) => item.handle === tweet.handle && item.date === tweet.date && item.text === tweet.text);
    imported = imported.filter((tweet) => !exists(tweet));
    if (!imported.length) throw new Error("nothing new");
  }
  if (inserting) tweets.splice(insertAfter + 1, 0, ...imported);
  else tweets.splice(0, tweets.length, ...imported);
  if (importedAuthor?.avatar_url) {
    avatarRemoteUrl = importedAuthor.avatar_url;
    avatarData = importedAuthor.avatar_url;
    avatarImage = new Image();
    if (!avatarData.startsWith("data:") && !avatarData.startsWith("blob:")) avatarImage.crossOrigin = "anonymous";
    avatarImage.onload = draw;
    avatarImage.onerror = () => { avatarImage = null; draw(); };
    avatarImage.src = avatarData;
  }
  render();
  draw();
  setImportStatus("done", inserting ? `트윗 ${imported.length}개 추가 완료 · 총 ${tweets.length}개` : `타래 불러오기 완료 · ${tweets.length}개`, 100);
  scheduleSave();
}
$("#load").onclick = async () => {
  try { await importLinkedTweet($("#url").value.trim()); }
  catch (error) { setImportStatus("error", error.message === "invalid url" ? "올바른 공개 트윗 링크를 입력해 주세요" : "트윗을 불러오지 못했습니다"); }
};

function hexToRgb(hex) {
  const value = hex.replace("#", "");
  return { r: parseInt(value.slice(0, 2), 16), g: parseInt(value.slice(2, 4), 16), b: parseInt(value.slice(4, 6), 16) };
}
function rgbToHex(r, g, b) {
  const format = (value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return "#" + format(r) + format(g) + format(b);
}
function mixColors(first, second, amount) {
  const a = hexToRgb(first), b = hexToRgb(second);
  return rgbToHex(a.r + (b.r - a.r) * amount, a.g + (b.g - a.g) * amount, a.b + (b.b - a.b) * amount);
}
function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const values = [r, g, b].map((value) => { value /= 255; return value <= .03928 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; });
  return .2126 * values[0] + .7152 * values[1] + .0722 * values[2];
}
function recommendedPalette(main) {
  if (main.toLowerCase() === DEFAULT_MAIN) return { background: "#ffffff", card: "#ffffff" };
  const lightness = luminance(main);
  return {
    background: mixColors(main, "#ffffff", lightness < .3 ? .68 : .56),
    card: mixColors(main, "#ffffff", .78)
  };
}
function sitePalette(main) {
  if (main.toLowerCase() === DEFAULT_MAIN) return { background: "#ffffff", panel: "#ffffff", soft: "#f7f9f9", line: "#eff3f4", hover: "#f7f9f9", strong: "#cfd9de" };
  return {
    background: mixColors(main, "#ffffff", .91),
    panel: mixColors(main, "#ffffff", .975),
    soft: mixColors(main, "#ffffff", .86),
    line: mixColors(main, "#ffffff", .73),
    hover: mixColors(main, "#ffffff", .9)
  };
}
function applySiteTheme(main) {
  const site = sitePalette(main);
  const root = document.documentElement;
  root.style.setProperty("--theme", main);
  root.style.setProperty("--theme-soft", site.soft);
  root.style.setProperty("--theme-text", luminance(main) < .38 ? "#ffffff" : "#0f1419");
  root.style.setProperty("--work", site.background);
  root.style.setProperty("--panel", site.panel);
  root.style.setProperty("--soft", site.soft);
  root.style.setProperty("--hover", site.hover);
  root.style.setProperty("--line", site.line);
  root.style.setProperty("--line-strong", site.strong || mixColors(main, "#ffffff", .61));
  document.body.style.background = site.background;
}
function applyRecommendedColors() {
  const main = $("#mainColor").value;
  const palette = recommendedPalette(main);
  $("#bg").value = palette.background;
  $("#gradientStart").value = palette.background;
  $("#bg2").value = main.toLowerCase() === DEFAULT_MAIN ? "#ffffff" : mixColors(main, "#ffffff", .68);
  $("#card").value = palette.card;
  applySiteTheme(main);
  updateGradientPreview();
  draw();
  scheduleSave();
}
$("#recommendColors").onchange = () => {
  if ($("#recommendColors").checked) applyRecommendedColors();
  else scheduleSave();
};
$("#resetColors").onclick = () => {
  $("#mainColor").value = DEFAULT_MAIN;
  $("#bg").value = "#ffffff";
  $("#bg2").value = "#ffffff";
  $("#gradientStart").value = "#ffffff";
  $("#gradientAngle").value = "135";
  $("#gradientAngleValue").textContent = "135°";
  $("#card").value = "#ffffff";
  $("#bgMode").value = "gradient";
  $("#recommendColors").checked = true;
  updateBackgroundControls();
  applySiteTheme(DEFAULT_MAIN);
  draw();
  scheduleSave();
};
function updateBackgroundControls() {
  const mode = $("#bgMode").value;
  $("#gradientPanel").hidden = mode !== "gradient";
  updateGradientPreview();
}
function updateGradientPreview() {
  const angle = $("#gradientAngle").value + "deg";
  const first = $("#bg").value;
  const second = $("#bg2").value;
  const root = document.documentElement;
  $("#gradientPreview").style.background = `linear-gradient(${angle}, ${first}, ${second})`;
  root.style.setProperty("--image-angle", angle);
  root.style.setProperty("--image-bg-1", first);
  root.style.setProperty("--image-bg-2", second);
  root.style.setProperty("--image-card", $("#card").value);
}
$("#gradientStart").oninput = () => {
  $("#bg").value = $("#gradientStart").value;
  $("#recommendColors").checked = false;
  updateGradientPreview(); draw(); scheduleSave();
};
$("#gradientAngle").oninput = () => {
  $("#gradientAngleValue").textContent = $("#gradientAngle").value + "°";
  updateGradientPreview(); draw(); scheduleSave();
};
$("#bgMode").onchange = () => { updateBackgroundControls(); draw(); scheduleSave(); };

// 서식 복사(티스토리 HTML) — GRAVITY 스킨 본문 디자인에 맞춤. 태그 사이 공백·줄바꿈 없이 한 줄로 (티스토리에서 빈 칸 안 생기게)
const SKIN = { font: "#534F5E", sub: "#AAB2B9", border: "#EDEFF3", soft: "#F8F8F8", link: "#3190FF", round: "6px", gap: "8px", size: 13, lh: 1.7, family: "'Inter','Pretendard Variable','Pretendard',sans-serif" };
function exportHtml(includeEmbeddedAvatar = false, forImage = false) {
  const safe = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[char]));
  // 트윗 안 줄바꿈은 그대로, 빈 줄은 최대 한 줄까지만, 앞뒤 공백 줄은 지움
  const lineBreaks = (value) => safe(String(value ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()).replace(/\n/g, "<br>");
  const small = SKIN.size - 2;
  const originalUrl = ($("#url").value || "").split("?")[0];
  const httpUrl = (value) => /^https?:\/\//i.test(value || "") ? value : "";
  const avatarSrc = (isStoredUrl(avatarData || "") && avatarData) || httpUrl(avatarRemoteUrl) || httpUrl(avatarData) || (includeEmbeddedAvatar && /^data:image\//i.test(avatarData) ? avatarData : "");
  const avatarImg = (src, size) => src ? `<img src="${safe(src)}" width="${size}" height="${size}" alt="" referrerpolicy="no-referrer" style="display:block;flex:none;width:${size}px;height:${size}px;margin:0;border:0;border-radius:50%;object-fit:cover">` : "";
  const head = (src, size, name, handle, date) => `<div style="display:flex;align-items:center;gap:8px;margin:0;line-height:1.3">${avatarImg(src, size)}<div style="min-width:0;line-height:1.35"><b style="color:${SKIN.font};font-weight:600">${safe(name)}</b> <span style="color:${SKIN.sub};font-size:${small}px">${safe(handle)}${date ? ` · ${safe(date)}` : ""}</span></div></div>`;
  // 사진·동영상: 1장은 그대로(누르면 원본) / 여러 장은 옆으로 넘기는 슬라이드 (이미지 저장용은 2칸 격자)
  const one = (src, style) => isVideoSrc(src)
    ? `<video src="${safe(src)}" controls playsinline preload="metadata" data-media style="display:block;width:100%;max-width:100%;${style};border-radius:${SKIN.round};background:#000"></video>`
    : `<a href="${safe(fullSrc(src))}" target="_blank" rel="noopener" style="display:block;line-height:0"><img src="${safe(src)}" alt="" data-media style="display:block;width:100%;max-width:100%;${style};border-radius:${SKIN.round}"></a>`;
  const mediaBlock = (list) => {
    list = list || [];
    if (!list.length) return "";
    if (list.length === 1) return `<div data-media-group style="margin:${SKIN.gap} 0 0">${one(list[0], "height:auto")}</div>`;
    if (forImage) return `<div data-media-group style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:${SKIN.gap} 0 0">${list.map((src) => one(src, "aspect-ratio:1/1;height:auto;object-fit:cover")).join("")}</div>`;
    return `<div data-media-group style="display:flex;align-items:flex-start;gap:6px;margin:${SKIN.gap} 0 0;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;border-radius:${SKIN.round}">${list.map((src, n) => `<div style="position:relative;flex:0 0 86%;scroll-snap-align:start">${one(src, "height:auto;max-height:480px;object-fit:cover")}<span style="position:absolute;top:8px;right:8px;padding:1px 8px;border-radius:999px;background:rgba(0,0,0,.55);color:#fff;font-size:11px;line-height:1.6">${n + 1}/${list.length}</span></div>`).join("")}</div>`;
  };
  const quoteBlock = (q) => q ? `<div style="margin:${SKIN.gap} 0 0;padding:10px 14px;border:1px solid ${SKIN.border};border-radius:${SKIN.round};background-color:${SKIN.soft}">${head(httpUrl(q.avatar), 18, q.name, q.handle, q.date)}${q.text ? `<div style="margin:4px 0 0">${lineBreaks(q.text)}</div>` : ""}${mediaBlock(q.media)}</div>` : "";
  const posts = tweets.map((tweet, index) => `<div style="padding:14px 16px;${index ? `border-top:1px solid ${SKIN.border};` : ""}">${head(avatarSrc, 32, tweet.name, tweet.handle, tweet.date)}<div style="margin:8px 0 0">${lineBreaks(tweet.text)}</div>${mediaBlock(tweet.media)}${quoteBlock(tweet.quote)}</div>`).join("");
  const source = originalUrl ? `<div style="padding:9px 16px;border-top:1px solid ${SKIN.border};background-color:${SKIN.soft};font-size:${small}px;line-height:1.5"><a href="${safe(originalUrl)}" target="_blank" rel="noopener" style="color:${SKIN.link};font-weight:500;text-decoration:none">원문 트윗 보기 ›</a></div>` : "";
  return `<div style="max-width:100%;margin:12px 0;border:1px solid ${SKIN.border};border-radius:${SKIN.round};overflow:hidden;background-color:#fff;color:${SKIN.font};font-family:${SKIN.family};font-size:${SKIN.size}px;line-height:${SKIN.lh};text-align:left;word-break:break-word;overflow-wrap:anywhere">${posts}${source}</div>`;
}

$("#rich").onclick = async () => {
  const button = $("#rich");
  button.disabled = true;
  button.textContent = "서식 복사 중…";
  button.classList.remove("copied", "copy-error");
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
    const html = uploadAllMedia((done, total) => { button.textContent = `이미지 올리는 중… ${done}/${total}`; }).then(() => exportHtml(true));
    // Safari는 버튼 누른 순간에 복사를 시작해야 해서 ClipboardItem에 약속(Promise)으로 넘김
    if (window.ClipboardItem && navigator.clipboard.write) {
      try { await navigator.clipboard.write([new ClipboardItem({ "text/plain": html.then((text) => new Blob([text], { type: "text/plain" })) })]); }
      catch { await navigator.clipboard.writeText(await html); }
    } else await navigator.clipboard.writeText(await html);
    button.classList.add("copied");
    button.textContent = "✓ HTML 서식 복사 완료";
  } catch (error) {
    console.warn("서식 복사 실패", error);
    button.classList.add("copy-error");
    button.textContent = "복사 실패 · 다시 시도";
  } finally {
    setTimeout(() => {
      button.disabled = false;
      button.classList.remove("copied", "copy-error");
      button.textContent = "서식 복사";
    }, 2000);
  }
};

// 글 복사: 트윗 본문만. 트윗 안 줄바꿈은 그대로, 트윗과 트윗 사이는 한 줄 띄움
$("#plain").onclick = async () => {
  const button = $("#plain");
  button.disabled = true;
  button.classList.remove("copied", "copy-error");
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
    await navigator.clipboard.writeText(tweets.map((tweet) => String(tweet.text || "").replace(/\r\n/g, "\n").trim()).filter(Boolean).join("\n\n"));
    button.classList.add("copied");
    button.textContent = "✓ 글 복사 완료";
  } catch (error) {
    console.warn("글 복사 실패", error);
    button.classList.add("copy-error");
    button.textContent = "복사 실패 · 다시 시도";
  } finally {
    setTimeout(() => {
      button.disabled = false;
      button.classList.remove("copied", "copy-error");
      button.textContent = "글 복사";
    }, 2000);
  }
};

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  text.split("\n").forEach((paragraph) => {
    if (!paragraph) { lines.push(""); return; }
    let line = "";
    for (const character of paragraph) {
      if (ctx.measureText(line + character).width > maxWidth && line) {
        lines.push(line);
        line = character;
      } else line += character;
    }
    if (line) lines.push(line);
  });
  return lines;
}

function circleImage(ctx, image, x, y, size) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  const ratio = Math.max(size / image.width, size / image.height);
  const width = image.width * ratio;
  const height = image.height * ratio;
  ctx.drawImage(image, x + (size - width) / 2, y + (size - height) / 2, width, height);
  ctx.restore();
}

function loadMediaImage(source) {
  return new Promise((resolve) => {
    if (isVideoSrc(source)) return resolve(null);
    const image = new Image();
    if (!source.startsWith("data:")) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = source;
  });
}
function mediaGridLayout(images, width) {
  const valid = images.filter(Boolean);
  if (!valid.length) return { height: 0, rows: [] };
  if (valid.length === 1) {
    const height = Math.min(420, Math.max(120, width * valid[0].naturalHeight / valid[0].naturalWidth));
    return { height: height + 22, rows: [{ y: 22, height, items: [{ image: valid[0], x: 0, width }] }] };
  }
  const gap = 6, tileWidth = (width - gap) / 2;
  const rows = [];
  let y = 22;
  for (let index = 0; index < valid.length; index += 2) {
    const pair = valid.slice(index, index + 2);
    const height = Math.min(320, Math.max(120, ...pair.map((image) => tileWidth * image.naturalHeight / image.naturalWidth)));
    rows.push({ y, height, items: pair.map((image, itemIndex) => ({ image, x: itemIndex * (tileWidth + gap), width: tileWidth })) });
    y += height + gap;
  }
  return { height: y, rows };
}

function drawContainedImage(ctx, image, x, y, width, height, radius = 10) {
  ctx.save();
  ctx.fillStyle = mixColors($("#mainColor").value, "#ffffff", .82);
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fill(); ctx.clip();
  const ratio = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * ratio, drawHeight = image.naturalHeight * ratio;
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  ctx.restore();
}

async function draw() {
  const canvas = $("#canvas");
  const ctx = canvas.getContext("2d");
  const width = 720;
  const cardX = 28;
  const cardPadding = 30;
  const avatarSize = 44;
  const columnGap = 14;
  const fontSize = Number($("#textSize").value);
  const lineHeight = fontSize * 1.62;
  const imageScale = 1;
  const pixelScale = 2;
  const font = $("#font").value;
  const canvasFont = FONT_STACKS[font] || `"${font}",sans-serif`;
  await ensureFontLoaded(font);
  const showProfile = true;
  const showDate = true;
  const showLink = false;
  const url = ($("#url").value || "https://x.com/backup_note/status/example").split("?")[0];
  const avatarColumn = showProfile ? avatarSize + columnGap : 0;
  const contentX = cardX + cardPadding + avatarColumn;
  const contentWidth = width - (cardX + cardPadding) * 2 - avatarColumn;
  ctx.font = `${fontSize}px ${canvasFont}`;
  const wrapped = tweets.map((tweet) => wrapText(ctx, tweet.text, contentWidth));
  const mediaImages = await Promise.all(tweets.map((tweet) => Promise.all((tweet.media || []).map(loadMediaImage))));
  const layouts = wrapped.map((lines, index) => {
    const headerHeight = showProfile ? 48 : 6;
    const textHeight = Math.max(lineHeight, lines.length * lineHeight);
    const mediaLayout = mediaGridLayout(mediaImages[index], contentWidth);
    return { headerHeight, textHeight, mediaHeight: mediaLayout.height, mediaLayout, height: headerHeight + textHeight + mediaLayout.height + 28 };
  });
  const cardTop = 28;
  const cardBottom = 28;
  const linkHeight = showLink ? 56 : 0;
  const cardHeight = cardPadding + layouts.reduce((sum, layout) => sum + layout.height, 0) + linkHeight + cardPadding;
  const logicalHeight = Math.max(420, cardTop + cardHeight + cardBottom);
  canvas.width = Math.round(width * pixelScale);
  canvas.height = Math.round(logicalHeight * pixelScale);
  canvas.style.width = `min(100%, ${Math.round(width * imageScale)}px)`;
  ctx.scale(pixelScale, pixelScale);
  if ($("#bgMode").value === "gradient") {
    const radians = (Number($("#gradientAngle").value) - 90) * Math.PI / 180;
    const centerX = width / 2, centerY = logicalHeight / 2;
    const radius = Math.abs(width * Math.cos(radians)) / 2 + Math.abs(logicalHeight * Math.sin(radians)) / 2;
    const gradient = ctx.createLinearGradient(centerX - Math.cos(radians) * radius, centerY - Math.sin(radians) * radius, centerX + Math.cos(radians) * radius, centerY + Math.sin(radians) * radius);
    gradient.addColorStop(0, $("#bg").value);
    gradient.addColorStop(1, $("#bg2").value);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, logicalHeight);
  } else {
    ctx.fillStyle = $("#bg").value;
    ctx.fillRect(0, 0, width, logicalHeight);
  }
  ctx.save();
  ctx.shadowColor = "rgba(43,37,31,.14)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = $("#card").value;
  ctx.beginPath();
  ctx.roundRect(cardX, cardTop, width - cardX * 2, cardHeight, 20);
  ctx.fill();
  ctx.restore();
  let y = cardTop + cardPadding;
  tweets.forEach((tweet, index) => {
    const layout = layouts[index];
    const tweetTop = y;
    if (showProfile) {
      if (index < tweets.length - 1) {
        ctx.strokeStyle = mixColors($("#mainColor").value, $("#card").value, .68);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cardX + cardPadding + avatarSize / 2, y + avatarSize + 5);
        ctx.lineTo(cardX + cardPadding + avatarSize / 2, y + layout.height + 8);
        ctx.stroke();
      }
      if (avatarImage && avatarImage.complete && avatarImage.naturalWidth) circleImage(ctx, avatarImage, cardX + cardPadding, y, avatarSize);
      else {
        ctx.fillStyle = $("#mainColor").value;
        ctx.beginPath();
        ctx.arc(cardX + cardPadding + avatarSize / 2, y + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = luminance($("#mainColor").value) < .45 ? "#ffffff" : "#0f1419";
        ctx.font = `700 12px ${canvasFont}`;
        ctx.textAlign = "center";
        ctx.fillText("BU", cardX + cardPadding + avatarSize / 2, y + 27);
        ctx.textAlign = "left";
      }
      ctx.fillStyle = "#0f1419";
      ctx.font = `700 ${fontSize}px ${canvasFont}`;
      ctx.fillText(tweet.name, contentX, y + 16);
      ctx.fillStyle = "#536471";
      ctx.font = `${Math.max(10, fontSize - 2)}px ${canvasFont}`;
      const meta = tweet.handle + (showDate ? "  ·  " + tweet.date : "");
      ctx.fillText(meta, contentX, y + 36);
      y += layout.headerHeight;
    } else {
      y += layout.headerHeight;
    }
    ctx.fillStyle = "#0f1419";
    ctx.font = `${fontSize}px ${canvasFont}`;
    wrapped[index].forEach((line) => {
      y += lineHeight;
      if (line) ctx.fillText(line, contentX, y);
    });
    const mediaTop = y;
    layout.mediaLayout.rows.forEach((row) => row.items.forEach((item) => {
      drawContainedImage(ctx, item.image, contentX + item.x, mediaTop + row.y, item.width, row.height);
    }));
    y = tweetTop + layout.height;
    if (index < tweets.length - 1) {
      ctx.strokeStyle = mixColors($("#card").value, "#6f675f", .14);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(contentX, y - 4);
      ctx.lineTo(width - cardX - cardPadding, y - 4);
      ctx.stroke();
    }
  });
  if (showLink) {
    const pillY = y + 8;
    ctx.fillStyle = mixColors($("#mainColor").value, $("#card").value, .78);
    ctx.beginPath();
    ctx.roundRect(cardX + cardPadding, pillY, width - (cardX + cardPadding) * 2, 36, 18);
    ctx.fill();
    ctx.fillStyle = "#716b64";
    ctx.font = `${Math.max(10, fontSize - 2)}px ${canvasFont}`;
    const maxLink = url.length > 72 ? url.slice(0, 69) + "…" : url;
    ctx.fillText("원문  " + maxLink, cardX + cardPadding + 16, pillY + 22);
  }
}

// 이미지 미리보기(=PNG)도 서식 복사와 똑같은 디자인으로
function renderImagePreview() {
  const capture = $("#imageCapture");
  const measuredWidth = Math.ceil(view.getBoundingClientRect().width);
  if (measuredWidth > 0) view.dataset.previewWidth = String(measuredWidth);
  const previewWidth = measuredWidth || Number(view.dataset.previewWidth) || Math.ceil($(".editor").getBoundingClientRect().width);
  const box = document.createElement("div");
  box.id = "imagePreviewContent";
  box.className = "skin-preview";
  box.style.width = Math.min(previewWidth, 680) + "px";
  box.innerHTML = exportHtml(true, true);
  if (box.firstElementChild) box.firstElementChild.style.margin = "0";
  capture.replaceChildren(box);
  capture.style.setProperty("--capture-angle", $("#gradientAngle").value + "deg");
  capture.style.setProperty("--capture-bg-1", $("#bg").value);
  capture.style.setProperty("--capture-bg-2", $("#bg2").value);
}

document.querySelectorAll("nav button[data-tab]").forEach((button) => button.onclick = () => {
  document.querySelectorAll("nav button[data-tab]").forEach((item) => item.classList.remove("on"));
  button.classList.add("on");
  const imageMode = button.dataset.tab === "image";
  if (imageMode) renderImagePreview();
  view.hidden = imageMode;
  $("#imageView").hidden = !imageMode;
  $("#rich").hidden = imageMode;
  $("#plain").hidden = imageMode;
  $("#png").hidden = !imageMode;
  $("#pngCopy").hidden = !imageMode;
});
async function sourceToDataUrl(source) {
  if (!source || source.startsWith("data:") || source.startsWith("blob:")) return source;
  try {
    const response = await fetch(source, { mode: "cors", cache: "force-cache" });
    if (!response.ok) return "";
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}

// 동영상의 한 장면을 그림으로 (PNG에 넣을 용도). 못 그리면 ""
async function videoFrameDataUrl(video) {
  try {
    if (video.readyState < 2) {
      if (!video.crossOrigin && !video.src.startsWith(location.origin)) { video.crossOrigin = "anonymous"; video.src = video.src; }
      video.preload = "auto";
      await new Promise((resolve) => { video.onloadeddata = resolve; video.onerror = resolve; setTimeout(resolve, 4000); video.load(); });
    }
    if (!video.videoWidth) return "";
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    return canvas.toDataURL("image/jpeg", .9);
  } catch { return ""; }
}
async function capturePreviewCanvas(element, scale = 2) {
  const width = Math.ceil(element.scrollWidth);
  const height = Math.ceil(element.scrollHeight);
  const clone = element.cloneNode(true);
  const originals = [element, ...element.querySelectorAll("*")];
  const copies = [clone, ...clone.querySelectorAll("*")];
  originals.forEach((original, index) => {
    const computed = getComputedStyle(original);
    for (const property of computed) {
      copies[index].style.setProperty(property, computed.getPropertyValue(property), computed.getPropertyPriority(property));
    }
  });
  const originalImages = [...element.querySelectorAll("img")];
  const clonedImages = [...clone.querySelectorAll("img")];
  await Promise.all(originalImages.map(async (image, index) => {
    const localSource = await sourceToDataUrl(image.currentSrc || image.src);
    if (localSource) clonedImages[index].src = localSource;
    else clonedImages[index].remove();
  }));
  const originalVideos = [...element.querySelectorAll("video")];
  const clonedVideos = [...clone.querySelectorAll("video")];
  await Promise.all(originalVideos.map(async (video, index) => {
    const frame = await videoFrameDataUrl(video);
    const still = document.createElement("img");
    still.setAttribute("style", clonedVideos[index].getAttribute("style") || "");
    if (frame) still.src = frame;
    clonedVideos[index].replaceWith(still);
  }));
  clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const markup = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
  const svgUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  const image = await new Promise((resolve, reject) => {
    const output = new Image();
    output.onload = () => resolve(output);
    output.onerror = () => reject(new Error("미리보기를 이미지로 변환하지 못했습니다."));
    output.src = svgUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d");
  context.scale(scale, scale);
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

async function makePngBlob() {
  await document.fonts.ready;
  renderImagePreview();
  await Promise.all([...$("#imageCapture").querySelectorAll("img")].map((image) => image.complete ? Promise.resolve() : new Promise((resolve) => {
    image.onload = image.onerror = resolve;
  })));
  const canvas = await capturePreviewCanvas($("#imagePreviewContent"), 2);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error("PNG 변환에 실패했습니다.")), "image/png");
  });
  return blob;
}
$("#pngCopy").onclick = async () => {
  const button = $("#pngCopy");
  button.disabled = true;
  button.textContent = "복사 중…";
  try {
    if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("clipboard unavailable");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": makePngBlob() })]);
    button.textContent = "✓ 이미지 복사 완료";
  } catch (error) {
    console.error(error);
    button.textContent = "복사 실패";
  } finally {
    setTimeout(() => { button.disabled = false; button.textContent = "복사"; }, 2000);
  }
};
$("#png").onclick = async () => {
  const button = $("#png");
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "PNG 만드는 중…";
  try {
    const blob = await makePngBlob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.download = "backup-x-thread.png";
    anchor.href = objectUrl;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    button.textContent = "PNG 저장 완료";
  } catch (error) {
    console.error(error);
    button.textContent = "PNG 저장 실패";
  } finally {
    setTimeout(() => {
      button.disabled = false;
      button.textContent = originalLabel;
    }, 1200);
  }
};
["mainColor", "bg", "bg2", "card", "textSize", "font"].forEach((id) => {
  $("#" + id).oninput = () => {
    if (id === "mainColor" && $("#recommendColors").checked) { applyRecommendedColors(); return; }
    if ((id === "bg" || id === "bg2" || id === "card") && $("#recommendColors").checked) $("#recommendColors").checked = false;
    if (id === "bg") $("#gradientStart").value = $("#bg").value;
    if (id === "bg" || id === "bg2" || id === "card") updateGradientPreview();
    if (id === "mainColor") applySiteTheme($("#mainColor").value);
    if (id === "font" || id === "textSize") {
      applyTypography();
      view.querySelectorAll("textarea").forEach(resizeTweetArea);
    }
    if (id === "textSize") $("#textSizeValue").textContent = $("#textSize").value + "px";
    draw();
    if (!$("#imageView").hidden) renderImagePreview();
    scheduleSave();
  };
});
$("#url").addEventListener("input", () => { updateLoadButton(); scheduleSave(); });
applySiteTheme($("#mainColor").value);
updateGradientPreview();
loadWorkspace();
