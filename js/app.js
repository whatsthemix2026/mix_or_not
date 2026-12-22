(function () {
  const { TYPES, TYPE_ORDER, CHARS, QUESTIONS, QUESTION_IDS, SCRIPT, Stats } = window;
  const LETTERS = "ABCDE";
  const SCENE_HOLD_MS = 1400;
  // 圖片網址加上跟 app.js 一樣的版本號（index.html 的 ?v=），換圖後手機（尤其 LINE 內建瀏覽器）才不會一直用舊的暫存
  const ASSET_V = document.currentScript ? new URL(document.currentScript.src).searchParams.get("v") : "";
  const asset = p => (ASSET_V && !/^(data:|blob:|https?:)/.test(p) ? `${p}${p.includes("?") ? "&" : "?"}v=${ASSET_V}` : p);

  // 封面背景：CSS 也用同一個（帶版本號的）網址，才不會同一張圖下載兩次
  document.documentElement.style.setProperty("--cover-bg", `url("${new URL(asset("assets/cover/bg.png"), location.href).href}")`);

  const $ = sel => document.querySelector(sel);
  const stage = $("#stage");
  const view = $("#view");
  const bar = $("#progress-bar");
  const progressText = $("#progress-text");
  const backBtn = $("#btn-back");
  const hud = $("#hud");

  const state = {
    step: 0,
    history: [],     // 走過的步驟（返回上一題用）
    answers: {},     // { Q1: 選項索引 }
    noAnim: false
  };
  const Sound = window.Sound;
  let sceneTimer = null;

  // ---------- 設定（動畫、音樂） ----------
  try {
    state.noAnim = localStorage.getItem("mix_noanim") === "1";
  } catch (e) {}
  const animBtn = $("#btn-anim");
  const musicBtn = $("#btn-music");

  function syncToggles() {
    document.body.classList.toggle("no-anim", state.noAnim);
    animBtn.setAttribute("aria-pressed", String(!state.noAnim));
    animBtn.textContent = state.noAnim ? "動畫 關" : "動畫 開";
    musicBtn.setAttribute("aria-pressed", String(Sound.enabled));
    musicBtn.textContent = Sound.enabled ? "♪ 開" : "♪ 關";
  }
  animBtn.addEventListener("click", () => {
    state.noAnim = !state.noAnim;
    try { localStorage.setItem("mix_noanim", state.noAnim ? "1" : "0"); } catch (e) {}
    syncToggles();
  });
  // 聲音開關：背景音樂和音效一起開關，記在瀏覽器裡
  function toggleMusic() {
    Sound.setEnabled(!Sound.enabled);
    syncToggles();
    const vm = view.querySelector(".vn-music");   // 視覺小說頁上的音符按鈕
    if (vm) { vm.classList.toggle("is-off", !Sound.enabled); vm.setAttribute("aria-pressed", String(Sound.enabled)); }
  }
  musicBtn.addEventListener("click", toggleMusic);
  syncToggles();

  // 按鈕音效：按下＝點擊聲；電腦上滑鼠移到按鈕上＝滑過聲
  document.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (b && !b.disabled) Sound.sfx("click");
  }, true);
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    const b = e.target.closest("button");
    if (b && !b.disabled && !(e.relatedTarget && b.contains(e.relatedTarget))) Sound.sfx("hover");
  });


  // ---------- 流程控制 ----------
  function go(next, push = true) {
    clearTimeout(sceneTimer);
    Sound.stopSfx();                                   // 換頁時停掉還在響的音效（例如煎台）
    if (push) state.history.push(state.step);
    state.step = next;
    render();
  }
  const nextStep = () => go(state.step + 1);

  // 「頁」：上一頁會停的步驟（轉場、封面、沒台詞也沒題目的頁跳過）
  const isPage = st => st.t === "hatch" || ["q", "dialog", "scene"].includes(st.t) ||
    (st.t === "vn" && ((st.lines || []).length > 0 || !!st.id));
  const hasPrevPage = () => state.history.some(h => isPage(SCRIPT[h]));

  function goBackPage() {
    // 回到上一頁（顯示到該頁最後一句／題目），並清掉那頁之後才回答的答案
    while (state.history.length) {
      const prev = state.history.pop();
      const st = SCRIPT[prev];
      if (!isPage(st)) continue;
      QUESTION_IDS.forEach(id => {
        if (id === st.id || !state.history.some(h => SCRIPT[h].id === id)) delete state.answers[id];
      });
      state.skipLines = true;
      go(prev, false);
      return;
    }
  }
  backBtn.addEventListener("click", goBackPage);

  function answeredCount() { return Object.keys(state.answers).length; }

  function updateHud(s) {
    // 視覺小說頁、轉場、孵蛋用客戶畫的進度條，隱藏網站原本的
    const ownHud = ["dialog", "scene", "q"].includes(s.t);
    hud.hidden = !ownHud;
    const n = answeredCount();
    bar.style.width = (n / QUESTION_IDS.length * 100) + "%";
    progressText.textContent = `${n} / ${QUESTION_IDS.length}`;
    backBtn.disabled = !hasPrevPage();
  }

  // ---------- 畫面 ----------
  function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  function bubble(who, text, i) {
    const c = CHARS[who] || CHARS.narr;
    const cls = who === "me" ? "bubble me" : who === "narr" ? "bubble narr" : "bubble";
    const tag = c.name ? `<span class="speaker">${c.icon} ${esc(c.name)}</span>` : "";
    return `<div class="${cls}" style="--i:${i}">${tag}<p>${esc(text)}</p></div>`;
  }
  function setBg(bg) {
    stage.className = "stage bg-" + (bg || "sky");
  }

  function render() {
    const s = SCRIPT[state.step];
    updateHud(s);
    setBg(s.bg);
    Sound.music(s.t === "cover" ? "title" : "game");   // 封面放「主畫面」，其他頁放「遊戲中」
    view.scrollTop = 0;
    ({ cover: renderCover, dialog: renderDialog, scene: renderScene, q: renderQuestion, result: renderResult,
       vn: renderVN, trans: renderTrans, hatch: renderHatch })[s.t](s);
    preloadNext();
    if (!warmAssets.done) {                           // 等目前畫面的圖都載完再開始，不跟封面搶頻寬
      const start = () => window.requestIdleCallback ? requestIdleCallback(warmAssets, { timeout: 1500 }) : setTimeout(warmAssets, 200);
      if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
    }
    const focusEl = view.querySelector("[data-autofocus]");
    if (focusEl) focusEl.focus({ preventScroll: true });
  }

  function renderCover() {
    stage.className = "stage bg-cover";
    // 封面圖層位置來自 js/cover.js（tools/make_cover.py 產生）；每一行的字依序延遲，跳成波浪
    const C = window.COVER, dir = "assets/cover/";
    const pos = o => `left:${o.x}%;top:${o.y}%;width:${o.w}%`;
    const order = { mix: 0, kanji: 0 };
    const chars = C.layers.map(l => {
      const i = order[l.line]++;
      const delay = (l.line === "kanji" ? 0.9 : 0) + i * 0.09;   // 先跳 MIX OR NOT???，再跳 [怎麼拌]
      return `<img class="cover-char line-${l.line}" src="${asset(dir + l.src)}" alt="" style="${pos(l)};--d:${delay.toFixed(2)}s">`;
    }).join("");
    view.innerHTML = `
      <h1 class="sr-only">MIX OR NOT??? 怎麼拌</h1>
      <div class="cover-art">
        <img class="cover-bg" src="${asset(dir + C.bg)}" alt="">
        ${Object.entries(C.bands || {}).map(([k, b]) =>
          `<div class="cover-band ${k}" style="top:${b.y}%;height:${b.h}%"><img src="${asset(dir + b.src)}" alt=""></div>`).join("")}
        ${chars}
        <button class="cover-start" type="button" aria-label="開始測驗" style="${pos(C.start)};height:${C.start.h}%">
          <img src="${asset(dir + C.start.src)}" alt="">
        </button>
      </div>`;
    view.querySelector(".cover-start").addEventListener("click", () => {
      state.answers = {};
      state.history = [];
      nextStep();
    });
  }

  function renderDialog(s) {
    const choices = s.choices || ["繼續 ▶"];
    view.innerHTML = `
      <div class="talk">${s.lines.map((l, i) => bubble(l.who, l.text, i)).join("")}</div>
      <div class="choices" style="--i:${s.lines.length}">
        ${choices.map((c, i) => `<button type="button" class="choice"><span class="letter">[${LETTERS[i]}]</span>${esc(c)}</button>`).join("")}
      </div>`;
    view.querySelectorAll(".choice").forEach(b => b.addEventListener("click", nextStep));
  }

  function renderScene(s) {
    view.innerHTML = `<div class="scene-card" role="status"><span>${esc(s.name)}</span></div>
      <button type="button" class="scene-skip">跳過 ▶</button>`;
    view.querySelector(".scene-skip").addEventListener("click", nextStep);
    sceneTimer = setTimeout(nextStep, state.noAnim ? 350 : SCENE_HOLD_MS);
  }

  // ---------- 視覺小說頁（客戶新版：9:16 場景、上方進度條、下方對話框） ----------
  const SCENE_DIR = "assets/scenes/";
  const geoStyle = g => `left:${g.x}%;top:${g.y}%;width:${g.w}%;height:${g.h}%`;

  // 停在封面／讀對話時，在背景依劇情順序把所有圖先下載並解碼，換頁時就不用再等
  const warmed = [];
  function warmAssets() {
    if (warmAssets.done) return; warmAssets.done = true;
    const list = [], add = u => { if (u && !list.includes(u)) list.push(u); };
    const files = o => (JSON.stringify(o || {}).match(/[\w\-]+\.(?:png|gif)(?=")/g) || []);
    SCRIPT.forEach(s => {
      if (!s.bg) return;
      const G = sceneGeo(s.bg);
      add(asset(SCENE_DIR + s.bg + ".png"));
      if (G.actors && G.actors[s.bg]) add(asset(SCENE_DIR + "actor_" + s.bg + ".png"));
      [(G.fx || {})[s.bg], (G.rise || {})[s.bg], (window.SCENE_ANIM || {})[s.bg]].forEach(o => files(o).forEach(f => add(asset(SCENE_DIR + f))));
    });
    ["egg.png", "fx_puff.png", "fx_bubble.png"].forEach(f => add(asset(SCENE_DIR + f)));
    ["bar_fill_m.png", "bar_fill.png", "dither.png", "trans_day.png", "trans_night.png"].forEach(f => add(SCENE_DIR + f));  // CSS 用的（沒有 ?v）
    Object.values(TYPES).forEach(T => { const C = T.character; if (C) { add(asset(C.img)); if (C.still) add(asset(C.still)); } });
    let i = 0;
    const next = () => {
      if (i >= list.length) return;
      const im = new Image(); im.src = list[i++]; warmed.push(im);
      (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(next);
    };
    for (let k = 0; k < 4; k++) next();                // 同時 4 個
  }

  function preloadNext() {
    const n = SCRIPT[state.step + 1];
    if (n && n.t === "vn") new Image().src = asset(SCENE_DIR + n.bg + ".png");
    if (n && n.t === "hatch") new Image().src = asset(SCENE_DIR + "egg.png");
  }

  // 場景特效（位置、圖檔都來自 js/scenes.js，由 tools/make_scenes.py 產生）
  function fxHtml(bg) {
    const F = (sceneGeo(bg).fx || {})[bg] || {};
    const src = f => asset(SCENE_DIR + f);
    let h = "";
    if (F.clouds) {                                   // 雲：一條可以左右接起來的雲層，慢慢往右飄
      const c = F.clouds;
      h += `<div class="fx-clouds" style="top:${c.y}%;height:${c.h}%"><i style="background-image:url('${src(c.src)}')"></i></div>`;
      if (c.fg) h += `<img class="fx-layer" src="${src(c.fg)}" style="left:0;width:100%;top:${c.y}%;height:${c.h}%" alt="">`;
    }
    if (F.lamps) {                                    // CLOSED 窗裡的吊燈
      h += F.lamps.map((p, i) => `<i class="fx-lamp" style="left:${p.x}%;top:${p.y}%;--d:${(i * 0.43).toFixed(2)}s"></i>`).join("");
    }
    if (F.swing) h += `<img class="fx-layer fx-swing" src="${src(F.swing.src)}" style="${geoStyle(F.swing)}" alt="">`;
    if (F.leds) h += `<img class="fx-layer fx-leds" src="${src(F.leds.src)}" style="${geoStyle(F.leds)}" alt="">`;
    if (F.sauce) {                                    // 蛋餅：淋上去的醬（先藏起來）和兩瓶醬
      Object.entries(F.sauce.sauces).forEach(([k, g]) => {
        h += `<img class="fx-layer fx-sauce" data-k="${k}" src="${src(g.src)}" style="${geoStyle(g)}" alt="">`;
      });
      Object.entries(F.sauce.bottles).forEach(([k, g]) => {
        h += `<img class="fx-layer fx-bottle" data-k="${k}" src="${src(g.src)}" style="${geoStyle(g)}" alt="">`;
      });
    }
    return h;
  }

  // 12/18 核對圖的場景動畫（js/anims.js，tools/make_anims.py 產生）：白煙、沸騰泡泡、星星、眨眼、主角走過來…
  function animHtml(bg) {
    const A = (window.SCENE_ANIM || {})[bg];
    if (!Array.isArray(A)) return "";
    const src = f => asset(SCENE_DIR + f);
    return A.map(it => {
      const after = it.after || 0;
      if (it.t === "img") return `<img class="an ${it.cls}" src="${src(it.src)}" style="${geoStyle(it)};--d:${it.d || 0}s" alt="">`;
      if (it.t === "seq") return `<i class="an ${it.cls}" style="${geoStyle(it)};background-image:url('${src(it.src)}');background-size:${it.frames * 100}% 100%"></i>`;
      if (it.t === "puff") return Array.from({ length: it.n }, (_, i) =>
        `<img class="an an-puff" src="${src("fx_puff.png")}" alt="" style="left:${it.x}%;top:${it.y}%;width:${it.w}%;` +
        `--dur:${it.dur}s;--d:${(after + it.dur / it.n * i).toFixed(2)}s;--rise:${-it.rise * 100}%;--dx:${((i % 3) - 1) * it.spread * 40}%">`).join("");
      if (it.t === "bubble") return it.pts.map((p, i) =>
        `<img class="an an-bub" src="${src("fx_bubble.png")}" alt="" style="left:${p[0]}%;top:${p[1]}%;width:${it.w}%;--d:${(after + (i * 0.37) % 1.6).toFixed(2)}s">`).join("");
      return "";
    }).join("");
  }

  // 冰淇淋頁：作答後從中間出口擠出冰淇淋（分格圖播一次）
  function iceReact() {
    const el = view.querySelector(".an-ice");
    if (!el) return Promise.resolve();
    el.classList.add("is-go");
    return new Promise(r => setTimeout(r, 1900));
  }

  // 蛋餅頁的淋醬動作（choice）：0 醬油膏、1 兩種都加、2 兩瓶輪流跳一跳再隨機淋一種、3 兩瓶搖頭；data.js 的 sauce 決定選項對應哪一種
  function sauceReact(choice) {
    const bottle = k => view.querySelector(`.fx-bottle[data-k="${k}"]`);
    const sauce = k => view.querySelector(`.fx-sauce[data-k="${k}"]`);
    if (!bottle("soy") || !bottle("ketchup") || !Element.prototype.animate) return Promise.resolve();
    function pour(k) {
      const b = bottle(k), sc = sauce(k);
      const br = b.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      const cx = br.left + br.width / 2, cy = br.top + br.height / 2;
      // 瓶子倒過來（瓶口朝下），瓶口沿著 S 型的醬從左下走到右上（路線來自 js/anims.js）
      // 12/22：瓶口要剛好落在醬上。瓶子的旋轉中心是底部中間（.fx-bottle 的 transform-origin，跳一跳用的），
      // 轉 160° 後瓶口（圖最上緣中間）在旋轉中心的 (h·sin, −h·cos) → 扣掉這段位移；
      // 醬是由左往右露出來，所以每個點到達的時間照它的橫向位置排，瓶口跟著醬的前緣走
      const ANG = 160 * Math.PI / 180;
      const tipX = br.height * Math.sin(ANG), tipY = -br.height * Math.cos(ANG);
      const at = (x, y) => `translate(${x - tipX - cx}px, ${y - tipY - br.bottom}px) rotate(160deg)`;
      const path = (((window.SCENE_ANIM || {}).eggroll || {}).path || {})[k] || [[0.04, 0.7], [0.96, 0.3]];
      let last = 0.1;
      const pts = path.map(([fx, fy]) => {
        last = Math.max(last + 0.001, 0.18 + 0.64 * fx);
        return { transform: at(sr.left + sr.width * fx, sr.top + sr.height * fy), offset: Math.min(last, 0.86) };
      });
      sc.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
                 { delay: 400, duration: 1400, fill: "both", easing: "steps(18)" });
      return b.animate([{ transform: "none" }, ...pts, { transform: "none" }],
                       { duration: 2200, easing: "linear" }).finished;
    }
    const hop = k => bottle(k).animate([{ transform: "none" }, { transform: "translateY(-28%)" }, { transform: "none" }],
                                       { duration: 300, easing: "ease-out" }).finished;
    const shake = k => bottle(k).animate(
      [0, -14, 14, -10, 8, 0].map(d => ({ transform: `rotate(${d}deg)` })), { duration: 700 }).finished;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    if (choice === 0) return pour("soy");
    if (choice === 1) return pour("ketchup").then(() => pour("soy"));
    if (choice === 2) {
      let p = Promise.resolve();
      ["soy", "ketchup", "soy", "ketchup", "soy", "ketchup"].forEach(k => { p = p.then(() => hop(k)); });
      return p.then(() => pour(Math.random() < 0.5 ? "soy" : "ketchup"));
    }
    return Promise.all([shake("soy"), wait(120).then(() => shake("ketchup"))]);
  }

  // 12/12 手機版設計稿畫的場景（js/scenes_m.js）進度條、對話框位置不同
  function sceneGeo(bg) {
    const G = window.SCENE_GEO, M = window.SCENE_GEO_M;
    return M && M.scenes.includes(bg) ? Object.assign({}, G, M, { mobile: true }) : G;
  }

  // 12/22 客戶：進度條目前這格用淺色標出（不閃、不顯示數字）
  function barMarks() {
    const n = answeredCount(), N = QUESTION_IDS.length, w = 100 / N;
    return n < N ? `<b class="bar-now" style="left:${(n * w).toFixed(3)}%;width:${w.toFixed(3)}%"></b>` : "";
  }

  function vnFrame(bgName, inner) {
    const G = sceneGeo(bgName);
    const rise = G.mobile && G.rise[bgName];
    const progress = answeredCount() / QUESTION_IDS.length * 100;
    stage.className = "stage bg-vn";
    // 用完整網址：CSS 變數裡的相對路徑會被當成相對於 css/ 資料夾
    stage.style.setProperty("--vn-bg", `url("${new URL(asset(SCENE_DIR + bgName + ".png"), location.href).href}")`);
    return `
      <div class="vn-art${G.mobile ? " is-m" : ""}">
        <img class="vn-bg" src="${asset(SCENE_DIR + bgName + ".png")}" alt="">
        ${fxHtml(bgName)}
        ${rise ? `<img class="vn-rise" src="${asset(SCENE_DIR + rise.src)}" style="${geoStyle(rise)}" alt="">` : ""}
        ${animHtml(bgName)}
        ${G.mobile ? "" : `<div class="vn-dither" style="${geoStyle(G.box)};--tint:${((G.fx || {})[bgName] || {}).tint || "#c9d3dd"}"></div>`}
        <div class="vn-bar" style="${geoStyle(G.bar)}" role="progressbar" aria-label="作答進度"
             aria-valuenow="${answeredCount()}" aria-valuemax="${QUESTION_IDS.length}"><i style="clip-path:inset(0 ${(100 - progress).toFixed(2)}% 0 0)"></i>${barMarks()}</div>
        <button type="button" class="vn-hot vn-back" style="${geoStyle(G.back)}" aria-label="上一頁" ${hasPrevPage() ? "" : "disabled"}></button>
        <button type="button" class="vn-hot vn-music${Sound.enabled ? "" : " is-off"}" style="${geoStyle(G.music)}"
                aria-label="聲音開關" aria-pressed="${Sound.enabled}"></button>
        ${inner}
      </div>`;
  }

  // LINE 聊天樣式：主角在右邊（綠泡泡），其他人在左邊（頭像＋名字），旁白／音效置中，路牌是木牌
  function chatHtml(l, isNew) {
    const n = isNew ? " is-new" : "";
    const who = l.who;
    if (who === "sign") return `<div class="chat-sign px-box${n}">${esc(l.text)}</div>`;
    if (who === "sfx" || who === "narr") return `<div class="chat-note chat-${who}${n}"><span class="px-box">${esc(l.text)}</span></div>`;
    if (who === "主角") return `<div class="chat-row me${n}"><p class="chat-bubble px-box">${esc(l.text)}</p></div>`;
    return `<div class="chat-row${n}"><span class="chat-ava px-box" aria-hidden="true">${esc([...who][0] || "")}</span>
      <span class="chat-name">${esc(who)}</span><p class="chat-bubble px-box">${esc(l.text)}</p></div>`;
  }

  function askHtml(id, isNew) {
    const q = QUESTIONS[id], chosen = state.answers[id];
    return `<div class="chat-q${isNew ? " is-new" : ""}"><p class="vn-q">${esc(q.prompt)}</p>
      <div class="vn-choices" role="group" aria-label="選項">
        ${q.options.map((o, k) => `<button type="button" class="vn-choice${chosen === k ? " is-chosen" : ""}" data-i="${k}">
          <span class="letter">[${LETTERS[k]}]</span>${esc(o[0])}</button>`).join("")}
      </div></div>`;
  }

  function renderVN(s) {
    const G = sceneGeo(s.bg);
    const lines = s.lines || [];
    const q = s.id ? QUESTIONS[s.id] : null;
    if (!lines.length && !q) { nextStep(); return; }
    // i＝目前顯示到第幾句；i === lines.length 代表題目已出現
    const last = q ? lines.length : lines.length - 1;
    let i = state.skipLines ? last : 0;              // 從「上一頁」回來：直接顯示整頁
    state.skipLines = false;
    const actor = G.actors && G.actors[s.bg];

    view.innerHTML = vnFrame(s.bg, `
      ${actor ? `<img class="vn-actor" src="${asset(SCENE_DIR + "actor_" + s.bg + ".png")}" style="${geoStyle(actor)}" alt="">` : ""}
      ${s.todo ? `<span class="vn-todo">插圖待補：${esc(s.todo)}</span>` : ""}
      <div class="vn-box" style="${geoStyle(G.text)}">
        <div class="vn-chat" role="log" aria-live="polite"></div>
        <span class="vn-tap" aria-hidden="true">點一下繼續</span>
      </div>`);
    const backHot = view.querySelector(".vn-back");
    const chat = view.querySelector(".vn-chat"), tap = view.querySelector(".vn-tap");
    const actorEl = view.querySelector(".vn-actor");
    view.querySelector(".vn-music").addEventListener("click", e => { e.stopPropagation(); toggleMusic(); });

    function jump() {                                 // 講下一句時蛋跳一下
      if (!actorEl) return;
      actorEl.classList.remove("is-jump");
      void actorEl.offsetWidth;                       // 重新觸發動畫
      actorEl.classList.add("is-jump");
    }

    function draw(isNew) {
      let html = lines.slice(0, Math.min(i + 1, lines.length))
        .map((l, k) => chatHtml(l, isNew && k === i)).join("");
      const asking = q && i >= lines.length;
      if (asking) html += askHtml(s.id, isNew);
      chat.innerHTML = html;
      tap.hidden = asking;
      backHot.disabled = i === 0 && !hasPrevPage();
      chat.querySelectorAll(".vn-choice").forEach(b => b.addEventListener("click", e => {
        e.stopPropagation();
        const k = Number(b.dataset.i);
        state.answers[s.id] = k;
        const react = state.noAnim ? null                 // 蛋餅頁先演淋醬、冰淇淋頁先擠冰淇淋，再換頁
          : s.react === "sauce" ? () => sauceReact(s.sauce ? s.sauce[k] : k)
          : s.react === "icecream" ? iceReact : null;
        if (react) {
          const here = state.step;
          chat.querySelectorAll(".vn-choice").forEach(x => { x.disabled = true; x.classList.toggle("is-chosen", x === b); });
          react().then(() => setTimeout(() => { if (state.step === here) nextStep(); }, 350));
        } else {
          nextStep();
        }
      }));
      // 超過對話框就捲到最新一句（往上滑可以看前面的）
      chat.scrollTo({ top: chat.scrollHeight, behavior: isNew && !state.noAnim ? "smooth" : "auto" });
      if (isNew) {
        Sound.sfx("line");                              // 每出現一句（或題目）
        if (i < lines.length && lines[i].sound) Sound.sfx(lines[i].sound);   // 台詞附帶的音效，例如煎台
        if (i < lines.length) jump();
      }
    }

    // 點畫面任何地方（按鈕以外）＝下一句；最後一句之後出題目或換頁
    view.querySelector(".vn-art").addEventListener("click", () => {
      if (i < last) { i++; draw(true); }
      else if (!q) nextStep();
    });
    // 上一頁：先一句一句退回，退到第一句再回到上一頁
    backHot.addEventListener("click", e => {
      e.stopPropagation();
      if (i > 0) { i--; draw(false); } else goBackPage();
    });
    draw(true);
  }

  // ---------- 小轉場 ----------
  function renderTrans(s) {
    stage.className = "stage bg-trans" + (s.night ? " is-night" : "");
    view.innerHTML = `<div class="trans-card" role="status"><p>${esc(s.text)}</p><span class="trans-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
      <button type="button" class="scene-skip">跳過 ▶</button>`;
    const go2 = () => { clearTimeout(sceneTimer); nextStep(); };
    view.querySelector(".scene-skip").addEventListener("click", go2);
    view.querySelector(".trans-card").addEventListener("click", go2);
    sceneTimer = setTimeout(nextStep, state.noAnim ? 600 : 2200);
  }

  // ---------- 蛋裂開：蛋搖晃時出最後一題，答完孵出測驗結果的角色 ----------
  function renderHatch(s) {
    const id = s.id && QUESTIONS[s.id] ? s.id : null;
    const G = sceneGeo("eggstall");
    view.innerHTML = vnFrame("eggstall", `
      <div class="hatch${id ? " is-asking" : ""}">
        <div class="hatch-stage">
          <img class="hatch-egg" src="${asset(SCENE_DIR + "egg.png")}" alt="精靈蛋">
          <img class="hatch-char" alt="" hidden>
          <div class="hatch-flash" hidden></div>
        </div>
        <p class="hatch-text">咦？蛋在動……</p>
        <button type="button" class="btn-main hatch-go" hidden>看看我的結果 ▶</button>
      </div>
      ${id ? `<div class="vn-box hatch-ask" style="${geoStyle(G.text)}"><div class="vn-chat">${askHtml(id, true)}</div></div>` : ""}`);
    view.querySelector(".vn-back").addEventListener("click", e => { e.stopPropagation(); goBackPage(); });
    view.querySelector(".vn-music").addEventListener("click", e => { e.stopPropagation(); toggleMusic(); });
    const hatch = view.querySelector(".hatch"), ask = view.querySelector(".hatch-ask");
    const egg = view.querySelector(".hatch-egg"), ch = view.querySelector(".hatch-char");
    const flash = view.querySelector(".hatch-flash"), text = view.querySelector(".hatch-text");
    const btn = view.querySelector(".hatch-go");
    let done = false;
    function reveal() {
      if (done || (id && state.answers[id] === undefined)) return;
      done = true;
      clearTimeout(sceneTimer);
      const T = TYPES[computeResult(state.answers).type], C = T.character;
      if (ask) ask.remove();
      hatch.classList.remove("is-asking");
      Sound.sfx("hatch");
      flash.hidden = false;
      egg.hidden = true;
      if (C) { ch.src = asset(C.img); ch.hidden = false; }
      text.textContent = `孵出來了！是「${C ? C.name : T.name}」！`;
      btn.hidden = false;
    }
    Sound.sfx("wobble");                               // 蛋在動
    if (id) {
      Sound.sfx("line");
      ask.querySelectorAll(".vn-choice").forEach(b => b.addEventListener("click", e => {
        e.stopPropagation();
        state.answers[id] = Number(b.dataset.i);
        reveal();
      }));
    } else {
      sceneTimer = setTimeout(reveal, state.noAnim ? 400 : 2400);
    }
    hatch.addEventListener("click", reveal);           // 沒有題目時，點一下可以直接孵
    btn.addEventListener("click", e => { e.stopPropagation(); nextStep(); });
  }

  function renderQuestion(s) {
    const q = QUESTIONS[s.id];
    const num = QUESTION_IDS.indexOf(s.id) + 1;
    const lines = [];
    if (s.pre) lines.push(bubble(s.who, s.pre, 0));
    lines.push(bubble(s.who, q.prompt, lines.length));
    const chosen = state.answers[s.id];
    view.innerHTML = `
      <p class="qnum">第 ${num} 題</p>
      <div class="talk">${lines.join("")}</div>
      <div class="choices" style="--i:${lines.length}" role="group" aria-label="選項">
        ${q.options.map((o, i) => `<button type="button" class="choice${chosen === i ? " is-chosen" : ""}" data-i="${i}">
          <span class="letter">[${LETTERS[i]}]</span>${esc(o[0])}</button>`).join("")}
      </div>`;
    view.querySelectorAll(".choice").forEach(b => b.addEventListener("click", () => {
      state.answers[s.id] = Number(b.dataset.i);
      nextStep();
    }));
  }

  // ---------- 計分與同分規則 ----------
  // 1. 最高分同分時，最後一題（Q12）選的人格優先
  // 2. 仍同分，從 Q11 往前看每題選項給哪個同分人格較多分
  function computeResult(answers) {
    const scores = Object.fromEntries(TYPE_ORDER.map(t => [t, 0]));
    QUESTION_IDS.forEach(id => {
      const pts = QUESTIONS[id].options[answers[id]][1];
      for (const t in pts) scores[t] += pts[t];
    });
    const top = Math.max(...Object.values(scores));
    let cand = TYPE_ORDER.filter(t => scores[t] === top);
    let tieBreak = null;
    if (cand.length > 1) {
      const lastId = QUESTION_IDS[QUESTION_IDS.length - 1];
      const lastPts = QUESTIONS[lastId].options[answers[lastId]][1];
      const lastType = Object.keys(lastPts)[0];
      if (cand.includes(lastType)) {
        tieBreak = { tied: cand.slice(), by: lastId };
        cand = [lastType];
      } else {
        const tied = cand.slice();
        for (let k = QUESTION_IDS.length - 2; k >= 0 && cand.length > 1; k--) {
          const id = QUESTION_IDS[k];
          const pts = QUESTIONS[id].options[answers[id]][1];
          const best = Math.max(...cand.map(t => pts[t] || 0));
          if (best > 0) {
            cand = cand.filter(t => (pts[t] || 0) === best);
            if (cand.length === 1) tieBreak = { tied, by: id };
          }
        }
        // 理論上不會發生（已窮舉驗證），保險起見依田調排名
        if (cand.length > 1) {
          const rank = ["G", "E", "H", "R", "F"];
          cand.sort((a, b) => rank.indexOf(a) - rank.indexOf(b));
          tieBreak = { tied, by: "rank" };
          cand = [cand[0]];
        }
      }
    }
    return { type: cand[0], scores, tieBreak };
  }

  // ---------- 結果頁 ----------
  // 系統要求減少動態時，角色用靜態圖。
  // 網站的「動畫」開關只管轉場和對話框，不管角色（關掉時角色也停住，會讓人以為壞了）
  function stillOnly() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function renderResult() {
    const answerList = QUESTION_IDS.map(id => state.answers[id]);
    const res = computeResult(state.answers);
    const T = TYPES[res.type];
    const C = T.character;
    stage.className = "stage bg-result";
    const tags = (C ? C.traits : T.keywords).map(k => "#" + k);
    // 12/23 客戶只要求這三隻（層次守護者、融合創造者、共感協調者）照新規則斷句，另外兩隻維持原樣
    const words = ["G", "F", "H"].includes(res.type) ? wordsSmart : wordsPlain;

    view.innerHTML = `
      <section class="rs" aria-labelledby="rs-type-name">
        <div class="rs-top">
          ${C ? `<p class="rs-quote">${esc(C.quote).replace(/，(?=.)/g, "，<br>")}</p>` : ""}
          <div class="rs-figure">
            ${C ? `<img src="${esc(asset(stillOnly() ? (C.still || C.img) : C.img))}" alt="${esc(C.name)}（${esc(C.pair)}）">` : ""}
          </div>
          <div class="rs-wins">
            <div class="rs-win rs-win-back" aria-hidden="true"><span class="rs-ctl"><i></i><i></i><i></i></span></div>
            <div class="rs-win rs-win-front">
              <span class="rs-ctl" aria-hidden="true"><i></i><i></i><i></i></span>
              <p class="rs-char-name${C && [...C.name].length > 5 ? " is-long" : ""}">${esc(C ? C.name : T.emoji)}</p>
              ${C ? `<p class="rs-pair">${esc(C.pair)}</p>` : ""}
            </div>
          </div>
        </div>
        <div class="rs-body">
            <div class="rs-tabs" role="tablist" aria-label="結果分頁">
              <button type="button" class="rs-tab is-on" role="tab" id="rs-t1" aria-controls="rs-p1" aria-selected="true">你的人格</button>
              <button type="button" class="rs-tab" role="tab" id="rs-t2" aria-controls="rs-p2" aria-selected="false" tabindex="-1">大家的選擇</button>
            </div>
          <div class="rs-card">
            <div class="rs-scroll" tabindex="0" aria-label="人格介紹">
              <div class="rs-inner">
               <div class="rs-page" id="rs-p1" role="tabpanel" aria-labelledby="rs-t1">
                <div class="rs-title">
                  <h2 id="rs-type-name" class="rs-type">${esc(T.name)}</h2>
                  <p class="rs-tags">${esc(tags.join(" "))}</p>
                </div>
                ${C ? `
                <h3>你的自然象徵：</h3><p>${words(C.nature)}</p>
                <h3>你是這樣的人</h3><p>${words(C.about)}</p>
                <h3>但有時候……</h3><p>${words(C.flip)}</p>` : `<p>${words(T.desc)}</p>`}
                <h3>別人可能這樣看你</h3>
                <button type="button" class="label-peel" aria-expanded="false">
                  <span class="label-front">${esc(T.stereotype)}<small>點一下，撕開標籤</small></span>
                  <span class="label-back" hidden><b>${esc(T.fact.num)}</b>${esc(T.fact.text)}<small>資料來源：本專題田野調查</small></span>
                </button>
               </div>
               <div class="rs-page" id="rs-p2" role="tabpanel" aria-labelledby="rs-t2" hidden>
                <div class="rs-title" aria-hidden="true">
                  <p class="rs-type">${esc(T.name)}</p>
                  <p class="rs-tags">${esc(tags.join(" "))}</p>
                </div>
                <h3>大家的選擇</h3>
                <div id="stats" class="stats"><p class="muted">統計載入中…</p></div>
                <h3 id="fb-title">意見箱</h3>
                <form class="fb" aria-labelledby="fb-title" novalidate>
                  <div class="fb-win">
                    <div class="fb-bar"><span>寫給我們.txt</span><span class="rs-ctl" aria-hidden="true"><i></i><i></i><i></i></span></div>
                    <label class="sr-only" for="fb-text">想對我們說的話</label>
                    <textarea id="fb-text" maxlength="${FB_MAX}" rows="4"
                      placeholder="有什麼感想都可以告訴我們"></textarea>
                    <div class="fb-foot"><span class="fb-count" aria-hidden="true">0 / ${FB_MAX}</span>
                      <button type="submit" class="rs-btn fb-send" disabled>送出</button></div>
                  </div>
                  <p class="fb-msg" role="status" aria-live="polite"></p>
                </form>
               </div>
              </div>
            </div>
          </div>
          <div class="rs-sbar" aria-hidden="true">
            <button type="button" class="rs-sb-btn rs-sb-up" tabindex="-1"></button>
            <div class="rs-sb-track"><i class="rs-sb-thumb"></i></div>
            <button type="button" class="rs-sb-btn rs-sb-down" tabindex="-1"></button>
          </div>
        </div>
        <div class="rs-actions">
          <button type="button" class="rs-btn" id="btn-save">儲存圖片</button>
          <button type="button" class="rs-btn" id="btn-again">再玩一次</button>
        </div>
      </section>`;

    $("#btn-again").addEventListener("click", () => { state.answers = {}; state.history = []; go(0, false); });
    $("#btn-save").addEventListener("click", () => saveImage(res));
    const peel = view.querySelector(".label-peel");
    peel.addEventListener("click", () => {
      const open = peel.getAttribute("aria-expanded") === "true";
      peel.setAttribute("aria-expanded", String(!open));
      peel.querySelector(".label-front").hidden = !open;
      peel.querySelector(".label-back").hidden = open;
      peel.classList.toggle("is-peeled", !open);
    });
    setupScrollbar();
    setupTabs();
    setupFeedback(res.type);
    Stats.submit(answerList, res.type).finally(() =>
      Stats.load(answerList, res.type).then(st => renderStats(st, answerList, res.type)));
  }

  // 12/19 客戶：介紹卡上緣的兩個資料夾分頁＝第一頁人格介紹、第二頁大家的選擇＋意見箱
  function setupTabs() {
    const tabs = [...view.querySelectorAll(".rs-tab")], sc = view.querySelector(".rs-scroll");
    function show(i, focus) {
      tabs.forEach((t, k) => {
        const on = k === i;
        t.classList.toggle("is-on", on);
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        view.querySelector("#" + t.getAttribute("aria-controls")).hidden = !on;
      });
      sc.scrollTop = 0;
      sc.dispatchEvent(new Event("scroll"));
      if (focus) tabs[i].focus();
    }
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => show(i));
      t.addEventListener("keydown", e => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); show(1 - i, true); }
      });
    });
  }

  // 12/19 客戶：結果頁斷句。用瀏覽器的中文斷詞把每個詞包起來不讓它斷在中間（「柔／軟」「判／斷」），
  // 瀏覽器不支援就照原本的方式
  const segmenter = window.Intl && Intl.Segmenter ? new Intl.Segmenter("zh-Hant", { granularity: "word" }) : null;
  // 12/23 客戶：結果頁內文斷句。哪些字之間「不准換行」：
  // 1. 標點前不換行、開頭引號後不換行
  // 2. 「……」引號裡 14 字以內整句一起換行（例如「如果換一個方法呢？」）
  // 3. 7 字以內的短子句（兩個標點之間）不拆開（例如「不只是適應世界，」）
  // 4. 一句話開頭至少 3 個字黏在一起，不會只剩「你」掛在行尾
  // 5. 「的、或、與、和、及」黏住前後的詞（自己的痕跡、做法或可能性）；「而、某、不、是、很、更」黏住後面的詞
  // 黏成一組超過 16 字時，退回只在詞與詞之間換行，避免一整組塞不進一行
  const P_CLOSE = /^[，。、；：！？」』）〉》…—,.!?;:)]+$/, P_OPEN = /^[「『（〈《(]+$/, P_END = /[。！？]」?$|」$/;
  const GLUE2 = new Set(["的", "或", "與", "和", "及"]);
  const GLUE_NEXT = new Set(["而", "某", "不", "是", "很", "更", "和"]);           // 黏住後面的詞：而不可預測、某個人、不代表、是對的
  function wordsPlain(text) {                      // 原本的斷句：兩個字以上的詞不拆開
    if (!segmenter) return esc(text);
    let out = "";
    for (const { segment, isWordLike } of segmenter.segment(text))
      out += isWordLike && [...segment].length > 1 ? `<span class="nb">${esc(segment)}</span>` : esc(segment);
    return out;
  }
  function wordsSmart(text) {
    if (!segmenter) return esc(text);
    const tk = [...segmenter.segment(text)].map(x => x.segment);
    const len = x => [...x].length;
    const n = tk.length, keep = new Array(n).fill(false);    // keep[i]：第 i 個和第 i+1 個之間不換行
    // 2. 引號
    for (let i = 0; i < n; i++) if (/^[「『]/.test(tk[i])) {
      let j = i, L = 0;
      for (; j < n; j++) { L += len(tk[j]); if (/[」』]/.test(tk[j]) && j > i) break; }
      if (j < n && L <= 14) for (let k = i; k < j; k++) keep[k] = true;
    }
    // 3. 短子句
    let st = 0;
    for (let i = 0; i <= n; i++) if (i === n || P_CLOSE.test(tk[i])) {
      const L = tk.slice(st, i).reduce((a, x) => a + len(x), 0);
      if (L > 0 && L <= 7) for (let k = st; k < i - 1; k++) keep[k] = true;
      st = i + 1;
    }
    // 4. 句首
    let start = true, acc = 0;
    for (let i = 0; i < n; i++) {
      if (P_CLOSE.test(tk[i]) || P_OPEN.test(tk[i])) { if (P_END.test(tk[i])) { start = true; acc = 0; } continue; }
      if (start) { acc += len(tk[i]); if (acc < 3 && i < n - 1) keep[i] = true; else start = false; }
    }
    for (let i = 0; i < n - 1; i++) {
      if (P_CLOSE.test(tk[i + 1]) || P_OPEN.test(tk[i])) keep[i] = true;              // 1
      const pu = x => P_CLOSE.test(x) || P_OPEN.test(x);
      if (!pu(tk[i]) && !pu(tk[i + 1]) && (GLUE2.has(tk[i]) || GLUE2.has(tk[i + 1]))) keep[i] = true;  // 5（不跨標點）
      if (GLUE_NEXT.has(tk[i]) && !pu(tk[i + 1])) keep[i] = true;
    }
    // 組成一組一組；太長的組退回在詞之間可換行
    const groups = []; let g = [];
    for (let i = 0; i < n; i++) { g.push(i); if (!keep[i] || i === n - 1) { groups.push(g); g = []; } }
    let out = "";
    groups.forEach(gr => {
      const str = gr.map(i => tk[i]).join("");
      if (len(str) <= 16) { out += len(str) > 1 ? `<span class="nb">${esc(str)}</span>` : esc(str); return; }
      let piece = "";
      gr.forEach((i, k) => {
        piece += tk[i];
        const next = gr[k + 1];
        if (next === undefined || !(P_CLOSE.test(tk[next]) || P_OPEN.test(tk[i]))) {
          out += len(piece) > 1 ? `<span class="nb">${esc(piece)}</span>` : esc(piece); piece = "";
        }
      });
    });
    return out;
  }

  // 介紹卡右邊的像素捲軸（設計稿：▲、拉桿、▼）；手機上照樣可以直接滑內容
  function setupScrollbar() {
    const sc = view.querySelector(".rs-scroll"), bar = view.querySelector(".rs-sbar");
    if (!sc || !bar) return;
    const track = bar.querySelector(".rs-sb-track"), thumb = bar.querySelector(".rs-sb-thumb");
    function sync() {
      const max = sc.scrollHeight - sc.clientHeight;
      const room = track.clientHeight - thumb.offsetHeight;
      thumb.style.transform = `translateY(${max > 0 ? Math.round(sc.scrollTop / max * room) : 0}px)`;
      bar.classList.toggle("is-idle", max <= 0);
    }
    sc.addEventListener("scroll", sync, { passive: true });
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(sync);
      ro.observe(sc); ro.observe(sc.querySelector(".rs-inner"));
    }
    const step = dir => sc.scrollBy({ top: dir * sc.clientHeight * 0.6, behavior: state.noAnim ? "auto" : "smooth" });
    bar.querySelector(".rs-sb-up").addEventListener("click", () => step(-1));
    bar.querySelector(".rs-sb-down").addEventListener("click", () => step(1));
    track.addEventListener("pointerdown", e => {
      const max = sc.scrollHeight - sc.clientHeight, room = track.clientHeight - thumb.offsetHeight;
      if (max <= 0 || room <= 0) return;
      e.preventDefault();
      const r = track.getBoundingClientRect();
      const toScroll = y => { sc.scrollTop = Math.min(1, Math.max(0, (y - r.top - thumb.offsetHeight / 2) / room)) * max; };
      if (e.target !== thumb) toScroll(e.clientY);           // 點軌道：拉桿跳到那裡
      track.setPointerCapture(e.pointerId);
      const move = ev => toScroll(ev.clientY);
      const up = () => { track.removeEventListener("pointermove", move); track.removeEventListener("pointerup", up); track.removeEventListener("pointercancel", up); };
      track.addEventListener("pointermove", move);
      track.addEventListener("pointerup", up);
      track.addEventListener("pointercancel", up);
    });
    sync();
  }

  // 意見箱：送到統計後台的「意見」分頁（不記名；附上這次的人格）
  const FB_MAX = 300;
  function setupFeedback(type) {
    const form = view.querySelector(".fb");
    if (!form) return;
    const ta = form.querySelector("textarea"), btn = form.querySelector(".fb-send");
    const count = form.querySelector(".fb-count"), msg = form.querySelector(".fb-msg");
    ta.addEventListener("input", () => {
      count.textContent = `${[...ta.value].length} / ${FB_MAX}`;
      btn.disabled = !ta.value.trim();
      msg.textContent = "";
    });
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      btn.disabled = true; ta.readOnly = true;
      msg.className = "fb-msg"; msg.textContent = "送出中…";
      const ok = await Stats.feedback(text, type);
      if (ok) {
        form.classList.add("is-sent");
        ta.value = ""; count.textContent = `0 / ${FB_MAX}`;
        msg.className = "fb-msg is-ok"; msg.textContent = "收到了！謝謝你寫給我們 ♪";
      } else {
        btn.disabled = false;
        msg.className = "fb-msg is-err"; msg.textContent = "暫時送不出去，請稍後再試一次。";
      }
      ta.readOnly = false;
    });
  }

  function renderStats(st, answerList, type) {
    const box = $("#stats");
    if (!box) return;
    if (st.error) {
      box.innerHTML = `<p class="muted">統計暫時讀取不到，請稍後再看看。</p>`;
      return;
    }
    const pct = (n, d) => d ? Math.round(n / d * 100) : 0;
    const types = st.types || {}, questions = st.questions || {};   // 後台少欄位時不要整頁壞掉
    const typeShare = pct(types[type] || 0, st.total);
    const rows = QUESTION_IDS.map((id, i) => {
      const counts = questions[id] || [];
      const sum = counts.reduce((a, b) => a + b, 0);
      const mine = answerList[i];
      return `<li><span class="sq">${i + 1}. ${esc(QUESTIONS[id].options[mine][0])}</span>
        <span class="track"><i style="width:${pct(counts[mine] || 0, sum)}%"></i></span>
        <span class="num">${pct(counts[mine] || 0, sum)}%</span></li>`;
    }).join("");
    box.innerHTML = `
      ${st.demo ? `<p class="demo-tag">示範數據（統計後台尚未接上）</p>` : ""}
      <p class="stat-big">目前 <b>${st.total.toLocaleString()}</b> 人測驗<br>
        <b>${typeShare}%</b> 的人跟你一樣是 ${TYPES[type].emoji} ${TYPES[type].name}</p>
      <p class="muted">每一題跟你選一樣的人：</p>
      <ol class="qstats">${rows}</ol>`;
  }

  // ---------- 存成圖片（長按儲存） ----------
  // 儲存圖片（12/17 設計稿「儲存圖片2」，1080×1584）：台詞框、兩個視窗（前面的裝角色＋捲軸）、
  // 左下名字小視窗、右下大字人格名稱＋標籤
  async function saveImage(res) {
    const T = TYPES[res.type], C = T.character;
    const W = 1080, H = 1584;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    try { await document.fonts.load('40px "Cubic 11"'); await document.fonts.ready; } catch (e) {}
    const font = size => `${size}px "Cubic 11","Cubic 11 Full","PingFang TC","Microsoft JhengHei",sans-serif`;
    const BLUE = "#2D81B3", PEACH = "#F9AD7C", PEACH_TXT = "#F39A62";
    // 淡藍格子底
    g.fillStyle = "#C4E9F9"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#CDEDFB";
    for (let x = 0; x < W; x += 36) g.fillRect(x, 0, 2, H);
    for (let y = 0; y < H; y += 36) g.fillRect(0, y, W, 2);
    const ctl = (x, y, s) => {                         // 右上的 ＿ □ ×，x 是最右邊那顆的左緣
      [0, 1, 2].forEach(i => {
        const bx = x - i * (s + 8), by = y;
        g.fillStyle = "#333"; g.fillRect(bx - 3, by - 3, s + 6, s + 6);
        g.fillStyle = "#fff"; g.fillRect(bx, by, s, s);
        g.fillStyle = "#222";
        const u = s / 10;
        if (i === 2) g.fillRect(bx + 2 * u, by + 7 * u, 6 * u, 1.6 * u);
        if (i === 1) { g.fillRect(bx + 2 * u, by + 2 * u, 6 * u, 2 * u); g.fillRect(bx + 2 * u, by + 2 * u, 1.4 * u, 6 * u);
          g.fillRect(bx + 6.6 * u, by + 2 * u, 1.4 * u, 6 * u); g.fillRect(bx + 2 * u, by + 6.8 * u, 6 * u, 1.2 * u); }
        if (i === 0) { g.save(); g.translate(bx + s / 2, by + s / 2);
          [45, -45].forEach(d => { g.save(); g.rotate(d * Math.PI / 180); g.fillRect(-u * .8, -u * 3.6, u * 1.6, u * 7.2); g.restore(); }); g.restore(); }
      });
    };
    const win = (x, y, w, h, bar) => {                 // 桃色標題列＋白底的視窗
      g.fillStyle = PEACH; g.fillRect(x, y, w, h);
      g.fillStyle = "#fff"; g.fillRect(x + 4, y + bar, w - 8, h - bar - 4);
      ctl(x + w - bar + 4, y + bar * 0.18, bar * 0.64);
    };
    // 後面的視窗、前面的大視窗（裝角色）
    win(78, 286, 682, 448, 56);
    win(174, 414, 870, 868, 56);
    const RIGHT = 174 + 870;                           // 右邊的東西（台詞框、人格名稱、標籤）都對齊大視窗右緣
    // 大視窗右邊的捲軸
    const sx = 990, sy = 486, sh = 780;
    const btn = (y, up) => {
      g.fillStyle = "#333"; g.fillRect(sx - 3, y - 3, 46, 40);
      g.fillStyle = "#E7E3E4"; g.fillRect(sx, y, 40, 34);
      g.fillStyle = "#222"; g.beginPath();
      if (up) { g.moveTo(sx + 8, y + 24); g.lineTo(sx + 32, y + 24); g.lineTo(sx + 20, y + 10); }
      else { g.moveTo(sx + 8, y + 10); g.lineTo(sx + 32, y + 10); g.lineTo(sx + 20, y + 24); }
      g.fill();
    };
    btn(sy, true); btn(sy + sh - 34, false);
    g.fillStyle = "#777"; g.fillRect(sx - 3, sy + 44, 46, sh - 88);
    g.fillStyle = "#E7E3E4"; g.fillRect(sx, sy + 47, 40, sh - 94);
    g.fillStyle = "#333"; g.fillRect(sx - 3, sy + 50, 46, 62);
    g.fillStyle = "#F4F1F1"; g.fillRect(sx, sy + 53, 40, 56);
    g.fillStyle = "#333"; [0, 1, 2].forEach(i => g.fillRect(sx + 12, sy + 68 + i * 10, 16, 4));
    // 角色（像素圖放大不模糊）
    const img = C ? await new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = asset(C.still || C.img); }) : null;
    if (img) {
      g.imageSmoothingEnabled = false;
      const boxW = 740, boxH = 740;
      const sc = Math.min(boxW / img.width, boxH / img.height);
      const dw = img.width * sc, dh = img.height * sc;
      g.drawImage(img, 178 + (800 - dw) / 2, 486 + (790 - dh) / 2 + 20, dw, dh);
    }
    // 台詞框（右上，尾巴朝下指向角色）
    if (C) {
      g.font = font(40);
      // 12/22：跟模板一樣在逗號後換行
      const lines = C.quote.split(/(?<=，)(?=.)/).flatMap(part => wrapText(g, part, 880));
      const bw = Math.max(...lines.map(l => g.measureText(l).width)) + 80, bh = lines.length * 58 + 44;
      const bx = RIGHT - 8 - bw, by = Math.max(30, 84 - (lines.length - 2) * 58);   // 外框右緣對齊大視窗右緣   // 三行時往上移，不壓到視窗
      g.fillStyle = PEACH; g.fillRect(bx - 8, by - 8, bw + 16, bh + 16);
      g.fillStyle = "#fff"; g.fillRect(bx, by, bw, bh);
      g.fillStyle = PEACH; g.beginPath(); g.moveTo(bx + bw * 0.72, by + bh + 8); g.lineTo(bx + bw * 0.72 + 4, by + bh + 46); g.lineTo(bx + bw * 0.72 + 38, by + bh + 8); g.fill();
      g.fillStyle = BLUE; g.textAlign = "center";
      lines.forEach((l, i) => g.fillText(l, bx + bw / 2, by + 62 + i * 58));
    }
    // 左下名字小視窗
    win(30, 1162, 392, 244, 54);
    g.textAlign = "center"; g.fillStyle = PEACH_TXT;
    const nm = C ? C.name : T.emoji;
    g.font = font([...nm].length > 5 ? 50 : 66); g.fillText(nm, 226, 1300);
    if (C) { g.font = font(34); g.fillText(C.pair, 226, 1372); }
    // 右下人格名稱、標籤
    g.textAlign = "right"; g.fillStyle = BLUE;
    let ts = 128;                                      // 人格名稱不能壓到左邊的名字小視窗
    for (; ts > 70; ts -= 4) { g.font = font(ts); if (g.measureText(T.name).width <= RIGHT - 446) break; }
    // 用字實際的筆畫右緣對齊大視窗右緣（字型右側有留白，直接用 textAlign right 會凸出或內縮）
    const rText = (t, y) => { const m = g.measureText(t); g.fillText(t, RIGHT + 1 - m.actualBoundingBoxRight, y); };
    rText(T.name, 1418);
    g.font = font(42); rText((C ? C.traits : T.keywords).map(k => "#" + k).join(" "), 1500);
    g.textAlign = "left"; g.font = font(30); g.fillStyle = "#6FA7C9"; g.fillText("MIX OR NOT???  怎麼拌！？", 40, 1556);

    const url = cv.toDataURL("image/png");
    const dlg = $("#save-dialog");
    dlg.querySelector("img").src = url;
    dlg.hidden = false;
    dlg.querySelector("button").focus();
  }
  // 中文逐字斷行
  function wrapText(g, text, maxW) {
    const out = [];
    let line = "";
    for (const ch of String(text)) {
      if (g.measureText(line + ch).width > maxW && line) { out.push(line); line = ""; }
      line += ch;
    }
    if (line) out.push(line);
    return out;
  }
  $("#save-dialog button").addEventListener("click", () => { $("#save-dialog").hidden = true; });

  syncToggles();
  render();

  // 給檢查用：window.__mix.computeResult、go(第幾步) 直接跳頁
  window.__mix = { computeResult, state, go };
})();
