(function () {
  const { TYPES, TYPE_ORDER, CHARS, QUESTIONS, QUESTION_IDS, SCRIPT, Stats } = window;
  const LETTERS = "ABCDE";
  const SCENE_HOLD_MS = 1400;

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
      return `<img class="cover-char line-${l.line}" src="${dir + l.src}" alt="" style="${pos(l)};--d:${delay.toFixed(2)}s">`;
    }).join("");
    view.innerHTML = `
      <h1 class="sr-only">MIX OR NOT??? 怎麼拌</h1>
      <div class="cover-art">
        <img class="cover-bg cover-sky" src="${dir + C.bg}" alt="">
        <img class="cover-bg cover-sea" src="${dir + C.bg}" alt="" aria-hidden="true">
        ${chars}
        <button class="cover-start" type="button" aria-label="開始測驗" style="${pos(C.start)};height:${C.start.h}%">
          <img src="${dir + C.start.src}" alt="">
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

  function preloadNext() {
    const n = SCRIPT[state.step + 1];
    if (n && n.t === "vn") new Image().src = SCENE_DIR + n.bg + ".png";
    if (n && n.t === "hatch") new Image().src = SCENE_DIR + "egg.png";
  }

  // 場景特效（位置、圖檔都來自 js/scenes.js，由 tools/make_scenes.py 產生）
  function fxHtml(bg) {
    const F = (window.SCENE_GEO.fx || {})[bg] || {};
    const src = f => SCENE_DIR + f;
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

  // 蛋餅頁選完 Q2 的動作：A 醬油膏、B 兩種都加、C 兩瓶輪流跳一跳再隨機淋一種、D 兩瓶搖頭
  function sauceReact(choice) {
    const bottle = k => view.querySelector(`.fx-bottle[data-k="${k}"]`);
    const sauce = k => view.querySelector(`.fx-sauce[data-k="${k}"]`);
    if (!bottle("soy") || !bottle("ketchup") || !Element.prototype.animate) return Promise.resolve();
    function pour(k) {
      const b = bottle(k), sc = sauce(k);
      const br = b.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      const cx = br.left + br.width / 2, cy = br.top + br.height / 2;
      // 瓶子倒過來（瓶口朝下），瓶口沿著醬的方向從左下移到右上
      const at = (x, y) => `translate(${x - cx}px, ${y - br.height * 0.45 - cy}px) rotate(160deg)`;
      const p0 = at(sr.left + sr.width * 0.04, sr.bottom - sr.height * 0.3);
      const p1 = at(sr.right - sr.width * 0.04, sr.top + sr.height * 0.3);
      sc.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
                 { delay: 360, duration: 1200, fill: "both", easing: "steps(14)" });
      return b.animate([{ transform: "none" }, { transform: p0, offset: 0.18 }, { transform: p1, offset: 0.82 },
                        { transform: "none" }], { duration: 1900, easing: "ease-in-out" }).finished;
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

  function vnFrame(bgName, inner) {
    const G = window.SCENE_GEO;
    const progress = answeredCount() / QUESTION_IDS.length * 100;
    stage.className = "stage bg-vn";
    // 用完整網址：CSS 變數裡的相對路徑會被當成相對於 css/ 資料夾
    stage.style.setProperty("--vn-bg", `url("${new URL(SCENE_DIR + bgName + ".png", location.href).href}")`);
    return `
      <div class="vn-art">
        <img class="vn-bg" src="${SCENE_DIR + bgName}.png" alt="">
        ${fxHtml(bgName)}
        <div class="vn-dither" style="${geoStyle(G.box)};--tint:${((G.fx || {})[bgName] || {}).tint || "#c9d3dd"}"></div>
        <div class="vn-bar" style="${geoStyle(G.bar)}" role="progressbar" aria-label="作答進度"
             aria-valuenow="${answeredCount()}" aria-valuemax="${QUESTION_IDS.length}"><i style="clip-path:inset(0 ${(100 - progress).toFixed(2)}% 0 0)"></i></div>
        <button type="button" class="vn-hot vn-back" style="${geoStyle(G.back)}" aria-label="上一頁" ${hasPrevPage() ? "" : "disabled"}></button>
        <button type="button" class="vn-hot vn-music${Sound.enabled ? "" : " is-off"}" style="${geoStyle(G.music)}"
                aria-label="聲音開關" aria-pressed="${Sound.enabled}"></button>
        ${inner}
        <div class="vn-deco" style="${geoStyle(G.box)}" aria-hidden="true"><i class="vn-deco-l"></i><i class="vn-deco-r"></i></div>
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

  function renderVN(s) {
    const G = window.SCENE_GEO;
    const lines = s.lines || [];
    const q = s.id ? QUESTIONS[s.id] : null;
    if (!lines.length && !q) { nextStep(); return; }
    // i＝目前顯示到第幾句；i === lines.length 代表題目已出現
    const last = q ? lines.length : lines.length - 1;
    let i = state.skipLines ? last : 0;              // 從「上一頁」回來：直接顯示整頁
    state.skipLines = false;
    const actor = G.actors && G.actors[s.bg];

    view.innerHTML = vnFrame(s.bg, `
      ${actor ? `<img class="vn-actor" src="${SCENE_DIR}actor_${s.bg}.png" style="${geoStyle(actor)}" alt="">` : ""}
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
      if (asking) {
        const chosen = state.answers[s.id];
        html += `<div class="chat-q${isNew ? " is-new" : ""}"><p class="vn-q">${esc(q.prompt)}</p>
          <div class="vn-choices" role="group" aria-label="選項">
            ${q.options.map((o, k) => `<button type="button" class="vn-choice${chosen === k ? " is-chosen" : ""}" data-i="${k}">
              <span class="letter">[${LETTERS[k]}]</span>${esc(o[0])}</button>`).join("")}
          </div></div>`;
      }
      chat.innerHTML = html;
      tap.hidden = asking;
      backHot.disabled = i === 0 && !hasPrevPage();
      chat.querySelectorAll(".vn-choice").forEach(b => b.addEventListener("click", e => {
        e.stopPropagation();
        const k = Number(b.dataset.i);
        state.answers[s.id] = k;
        if (s.react === "sauce" && !state.noAnim) {     // 蛋餅頁：先演淋醬，再換頁
          const here = state.step;
          chat.querySelectorAll(".vn-choice").forEach(x => { x.disabled = true; x.classList.toggle("is-chosen", x === b); });
          sauceReact(k).then(() => setTimeout(() => { if (state.step === here) nextStep(); }, 350));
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
    stage.className = "stage bg-trans";
    view.innerHTML = `<div class="trans-card" role="status"><p>${esc(s.text)}</p><span class="trans-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
      <button type="button" class="scene-skip">跳過 ▶</button>`;
    const go2 = () => { clearTimeout(sceneTimer); nextStep(); };
    view.querySelector(".scene-skip").addEventListener("click", go2);
    view.querySelector(".trans-card").addEventListener("click", go2);
    sceneTimer = setTimeout(nextStep, state.noAnim ? 600 : 2200);
  }

  // ---------- 蛋裂開：孵出測驗結果的角色 ----------
  function renderHatch() {
    const res = computeResult(state.answers);
    const T = TYPES[res.type], C = T.character;
    view.innerHTML = vnFrame("eggstall", `
      <div class="hatch">
        <div class="hatch-stage">
          <img class="hatch-egg" src="${SCENE_DIR}egg.png" alt="精靈蛋">
          <img class="hatch-char" src="${esc(C ? C.img : "")}" alt="" hidden>
          <div class="hatch-flash" hidden></div>
        </div>
        <p class="hatch-text">咦？蛋在動……</p>
        <button type="button" class="btn-main hatch-go" hidden>看看我的結果 ▶</button>
      </div>`);
    view.querySelector(".vn-back").addEventListener("click", e => { e.stopPropagation(); goBackPage(); });
    view.querySelector(".vn-music").addEventListener("click", e => { e.stopPropagation(); toggleMusic(); });
    const egg = view.querySelector(".hatch-egg"), ch = view.querySelector(".hatch-char");
    const flash = view.querySelector(".hatch-flash"), text = view.querySelector(".hatch-text");
    const btn = view.querySelector(".hatch-go");
    let done = false;
    function reveal() {
      if (done) return;
      done = true;
      clearTimeout(sceneTimer);
      Sound.sfx("hatch");
      flash.hidden = false;
      egg.hidden = true;
      if (C) ch.hidden = false;
      text.textContent = `孵出來了！是「${C ? C.name : T.name}」！`;
      btn.hidden = false;
    }
    Sound.sfx("wobble");                               // 蛋在動
    sceneTimer = setTimeout(reveal, state.noAnim ? 400 : 2400);
    view.querySelector(".hatch").addEventListener("click", reveal);   // 點一下可以直接孵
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
  // 1. 最高分同分時，Q13 選的人格優先
  // 2. 仍同分，從 Q12 往前看每題選項給哪個同分人格較多分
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
    const maxScore = Math.max(...Object.values(res.scores), 1);
    const tieNote = res.tieBreak
      ? `<p class="tie-note">你的 ${res.tieBreak.tied.map(t => TYPES[t].emoji + TYPES[t].name).join("、")} 同分，依${res.tieBreak.by === "rank" ? "田調排名" : " " + res.tieBreak.by + " 的選擇"}決定。</p>`
      : "";

    view.innerHTML = `
      <section class="res-card" aria-labelledby="res-name">
        <p class="res-eyebrow">你的吃法人格是</p>
        <h2 id="res-name">${esc(T.name)}</h2>
        ${C ? `
        <div class="res-char"><img src="${esc(stillOnly() ? (C.still || C.img) : C.img)}" alt="${esc(C.name)}（${esc(C.pair)}）"></div>
        <p class="char-name">${esc(C.name)}<small>${esc(C.pair)}</small></p>
        <p class="char-quote">「${esc(C.quote)}」</p>` : `
        <div class="res-char is-empty" aria-hidden="true"><span>${T.emoji}</span><small>角色圖待定</small></div>`}
        <p class="res-kw">${(C ? C.traits : T.keywords).map(k => `<span>${esc(k)}</span>`).join("")}</p>
        <p class="res-desc">${esc(T.desc)}</p>
        ${C ? `
        <details class="char-more">
          <summary>看完整介紹</summary>
          <h4>你是這樣的人</h4><p>${esc(C.about)}</p>
          <h4>但有時候……</h4><p>${esc(C.flip)}</p>
          <h4>你的自然象徵</h4><p>${esc(C.nature)}</p>
        </details>` : ""}
        ${tieNote}
        <div class="bars">${TYPE_ORDER.map(t => `
          <div class="brow${t === res.type ? " is-top" : ""}">
            <span>${TYPES[t].emoji} ${TYPES[t].name}</span>
            <span class="track"><i style="width:${res.scores[t] / maxScore * 100}%"></i></span>
            <span class="num">${res.scores[t]}</span>
          </div>`).join("")}
        </div>
      </section>

      <section class="res-card label-card" aria-label="標籤與數據">
        <h3>別人可能這樣看你</h3>
        <button type="button" class="label-peel" aria-expanded="false">
          <span class="label-front">${esc(T.stereotype)}<small>點一下，撕開標籤</small></span>
          <span class="label-back" hidden><b>${esc(T.fact.num)}</b>${esc(T.fact.text)}<small>資料來源：本專題田野調查</small></span>
        </button>
      </section>

      <section class="res-card" aria-label="大家的選擇">
        <h3>大家的選擇</h3>
        <div id="stats" class="stats"><p class="muted">統計載入中…</p></div>
      </section>

      <div class="res-actions">
        <button type="button" class="btn-main" id="btn-save">存成圖片</button>
        <button type="button" class="btn-sub" id="btn-again">再玩一次</button>
      </div>`;

    const peel = view.querySelector(".label-peel");
    peel.addEventListener("click", () => {
      const open = peel.getAttribute("aria-expanded") === "true";
      peel.setAttribute("aria-expanded", String(!open));
      peel.querySelector(".label-front").hidden = !open;
      peel.querySelector(".label-back").hidden = open;
      peel.classList.toggle("is-peeled", !open);
    });
    $("#btn-again").addEventListener("click", () => { state.answers = {}; state.history = []; go(0, false); });
    $("#btn-save").addEventListener("click", () => saveImage(res));

    Stats.submit(answerList, res.type).finally(() =>
      Stats.load(answerList, res.type).then(st => renderStats(st, answerList, res.type)));
  }

  function renderStats(st, answerList, type) {
    const box = $("#stats");
    if (!box) return;
    if (st.error) {
      box.innerHTML = `<p class="muted">統計暫時讀取不到，請稍後再看看。</p>`;
      return;
    }
    const pct = (n, d) => d ? Math.round(n / d * 100) : 0;
    const typeShare = pct(st.types[type] || 0, st.total);
    const rows = QUESTION_IDS.map((id, i) => {
      const counts = st.questions[id] || [];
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
  async function saveImage(res) {
    const T = TYPES[res.type];
    const W = 1080, H = 1920;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    try { await document.fonts.ready; } catch (e) {}
    const font = (size, w = 400) => `${w} ${size}px "DotGothic16","Noto Sans TC",sans-serif`;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#1E8FE0"); sky.addColorStop(0.62, "#8FD3FF"); sky.addColorStop(0.62, "#6FB34A"); sky.addColorStop(1, "#2F7A24");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // 卡片
    g.fillStyle = "#10243A"; g.fillRect(96, 196, 900, 1440);
    g.fillStyle = "#FFFFFF"; g.fillRect(84, 184, 900, 1440);
    g.textAlign = "center"; g.fillStyle = "#10243A";
    g.font = font(44); g.fillText("你的吃法人格是", W / 2, 300);
    const C = T.character;
    const img = C ? await new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = C.still || C.img; }) : null;
    if (img) {
      g.imageSmoothingEnabled = false;   // 像素角色放大保持清晰
      const s = Math.min(380 / img.width, 330 / img.height);
      g.drawImage(img, W / 2 - img.width * s / 2, 325, img.width * s, img.height * s);
    } else {
      g.font = font(220); g.fillText(T.emoji, W / 2, 560);
    }
    g.font = font(96); g.fillText(T.name, W / 2, 740);
    g.font = font(44); g.fillStyle = "#51667A";
    g.fillText(C ? C.name + "｜" + C.traits.slice(0, 3).join("・") : T.keywords.join("・"), W / 2, 810);
    g.fillStyle = "#10243A"; g.font = font(42); g.fillText(T.desc, W / 2, 880);
    const maxS = Math.max(...Object.values(res.scores), 1);
    TYPE_ORDER.forEach((t, i) => {
      const y = 990 + i * 110;
      g.textAlign = "left"; g.font = font(40); g.fillStyle = "#10243A";
      g.fillText(TYPES[t].emoji + " " + TYPES[t].name, 150, y + 34);
      g.fillStyle = "#E3EDF5"; g.fillRect(500, y, 360, 40);
      g.fillStyle = t === res.type ? "#C9D400" : "#1E8FE0"; g.fillRect(500, y, 360 * res.scores[t] / maxS, 40);
      g.fillStyle = "#10243A"; g.textAlign = "right"; g.fillText(String(res.scores[t]), 940, y + 34);
    });
    g.textAlign = "center"; g.fillStyle = "#10243A"; g.font = font(40);
    g.fillText(T.fact.num + " " + T.fact.text, W / 2, 1580);
    g.fillStyle = "#FFFFFF"; g.font = font(64, 700); g.fillText("WHAT'S THE MIX ?", W / 2, 1780);
    g.font = font(40); g.fillText("怎麼拌！？", W / 2, 1850);

    const url = cv.toDataURL("image/png");
    const dlg = $("#save-dialog");
    dlg.querySelector("img").src = url;
    dlg.hidden = false;
    dlg.querySelector("button").focus();
  }
  $("#save-dialog button").addEventListener("click", () => { $("#save-dialog").hidden = true; });

  syncToggles();
  render();

  // 給檢查用：window.__mix.computeResult
  window.__mix = { computeResult, state };
})();
