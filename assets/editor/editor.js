/*
  財金之夜 網頁編輯模式
  開啟：網址加 #edit、在頁尾「© 2026 財金之夜」連點三下，或按 Ctrl／⌘ + Shift + E。
  原理：拿頁面載入時的原始 HTML，關掉裡面的程式後放進一個可編輯的框（iframe）。
  改完按「匯出」下載新的 index.html；草稿會自動存在這台裝置的瀏覽器裡。
*/
const DRAFT_KEY = 'fn-night-editor-draft-v1';
const RUNTIME_CLASSES = ['m-enter', 'm-enter-done', 'mo-js', 'mo-safe', 'fx-fade'];
let opened = false;

export function open(source) {
  if (opened) return;
  opened = true;
  const src = source || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);
  new Editor(src);
}

/* ---------- HTML in and out ---------- */
function neutralize(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.documentElement;
  RUNTIME_CLASSES.forEach(c => root.classList.remove(c));
  if (!root.getAttribute('class')) root.removeAttribute('class');
  root.setAttribute('data-ed', '');
  doc.querySelectorAll('script').forEach(s => {
    s.setAttribute('data-ed-type', s.getAttribute('type') || '');
    s.setAttribute('type', 'text/plain');
  });
  const base = doc.createElement('base');
  base.href = location.href.split('#')[0];
  base.setAttribute('data-ed-only', '');
  doc.head.prepend(base);
  const st = doc.createElement('style');
  st.setAttribute('data-ed-only', '');
  st.textContent = `
    html[data-ed] { scroll-behavior: auto; }
    html[data-ed] body { cursor: text; }
    html[data-ed] [data-ed-hover] { outline: 1px dashed rgba(90,170,255,.8); outline-offset: 2px; }
    html[data-ed] [data-ed-sel] { outline: 2px solid #5aaaff !important; outline-offset: 3px; }
    html[data-ed] img { cursor: pointer; }
    html[data-ed] [data-hidden] { display: revert !important; opacity: .28; }
    html[data-ed] [data-hidden]::before { content: "（這個區段已隱藏，訪客看不到）"; display: block; padding: 8px 0; color: #ffb4a8; font: 14px/1.4 system-ui, sans-serif; }
    html[data-ed] .actionbar { display: none !important; }
    html[data-ed] #qz:empty::before { content: "（測驗題目由程式產生，請在「測驗題目」面板修改）"; color: #a39b8f; font: 14px/1.5 system-ui, sans-serif; }
  `;
  doc.head.append(st);
  return '<!DOCTYPE html>\n' + root.outerHTML;
}

function serialize(doc, { live = false } = {}) {
  const root = doc.documentElement.cloneNode(true);
  root.removeAttribute('data-ed');
  root.querySelectorAll('[data-ed-only]').forEach(n => n.remove());
  root.querySelectorAll('[data-ed-hover]').forEach(n => n.removeAttribute('data-ed-hover'));
  root.querySelectorAll('[data-ed-sel]').forEach(n => n.removeAttribute('data-ed-sel'));
  root.querySelectorAll('[data-ed-show]').forEach(n => n.removeAttribute('data-ed-show'));
  root.querySelectorAll('[contenteditable]').forEach(n => n.removeAttribute('contenteditable'));
  root.querySelectorAll('script[data-ed-type]').forEach(s => {
    const t = s.getAttribute('data-ed-type');
    if (t) s.setAttribute('type', t); else s.removeAttribute('type');
    s.removeAttribute('data-ed-type');
  });
  if (live) {
    const base = doc.createElement('base');
    base.href = location.href.split('#')[0];
    root.querySelector('head').prepend(base);
  }
  return '<!DOCTYPE html>\n' + root.outerHTML;
}

/* ---------- photographs: resize, darken and vignette like the rest of the site ---------- */
function loadPhoto(file, grade) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error);
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error('這個檔案不是可以讀的圖片'));
      im.onload = () => {
        const max = 1600, k = Math.min(1, max / Math.max(im.width, im.height));
        const w = Math.round(im.width * k), h = Math.round(im.height * k);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d');
        g.drawImage(im, 0, 0, w, h);
        if (grade) {
          g.globalCompositeOperation = 'multiply';
          g.fillStyle = 'rgb(200,200,200)'; g.fillRect(0, 0, w, h);
          g.globalCompositeOperation = 'source-over';
          const r = Math.hypot(w, h) / 2;
          const v = g.createRadialGradient(w / 2, h / 2, r * 0.32, w / 2, h / 2, r);
          v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.62)');
          g.fillStyle = v; g.fillRect(0, 0, w, h);
        }
        resolve({ url: c.toDataURL('image/jpeg', 0.84), w, h });
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/* ---------- the editor ---------- */
const TEXT_SEL = 'h1,h2,h3,h4,p,li,dt,dd,a,button,small,address,label,summary,figcaption,.rows__name,.rows__value,.ly-float__row,.btn';
const UNIT_SEL = '.gallery__item,.faq__item,.dept,.mo-pc__step,.deck__img,li,figure,p,h3,h4,dt,dd,a.btn';
const COLORS = [['預設', ''], ['白', 'var(--ink)'], ['灰', 'var(--muted)'], ['紅', 'var(--accent)']];

class Editor {
  constructor(src) {
    this.source = src;
    this.history = [];
    this.sel = null;
    this.mode = 'edit';
    this.width = 'full';
    this.typing = 0;
    this.saveTimer = 0;
    this.build();
    let start = src;
    let draft = null;
    try { draft = localStorage.getItem(DRAFT_KEY); } catch (e) { /* storage blocked */ }
    if (draft && draft !== src && confirm('找到上次還沒匯出的草稿，要接著編輯嗎？\n\n按「取消」會從目前網站的版本重新開始（草稿會被覆蓋）。')) start = draft;
    this.load(start);
  }

  build() {
    document.documentElement.style.overflow = 'hidden';
    const host = document.createElement('div');
    host.id = 'fn-editor';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;';
    document.body.append(host);
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; }
  .shell { position: absolute; inset: 0; display: grid; grid-template-rows: auto 1fr; grid-template-columns: 1fr 340px; background: #1b1916; color: #f3eee6; font: 14px/1.5 system-ui, -apple-system, "PingFang TC", "Noto Sans TC", sans-serif; }
  .bar { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; background: #0e0c0a; border-bottom: 1px solid #2e2a25; }
  .bar .title { font-weight: 600; margin-right: 8px; }
  .bar .status { color: #a39b8f; font-size: 12px; margin-right: auto; }
  button, .file { font: inherit; color: #f3eee6; background: #2a2622; border: 1px solid #3b3631; border-radius: 6px; padding: 6px 10px; cursor: pointer; min-height: 34px; }
  button:hover, .file:hover { background: #36312b; }
  button.primary { background: #d23a26; border-color: #d23a26; color: #fff; }
  button.primary:hover { background: #e04a35; }
  button.on { background: #f3eee6; color: #0e0c0a; }
  button:disabled { opacity: .4; cursor: default; }
  .seg { display: inline-flex; gap: 0; }
  .seg button { border-radius: 0; }
  .seg button:first-child { border-radius: 6px 0 0 6px; }
  .seg button:last-child { border-radius: 0 6px 6px 0; }
  .stage { position: relative; background: #2a2622; overflow: auto; display: flex; justify-content: center; }
  iframe { border: 0; background: #0e0c0a; width: 100%; height: 100%; display: block; transition: width .25s ease; }
  .panel { overflow: auto; border-left: 1px solid #2e2a25; padding: 14px; background: #161411; }
  .panel h3 { font-size: 13px; font-weight: 600; color: #a39b8f; margin: 18px 0 8px; letter-spacing: .02em; }
  .panel h3:first-child { margin-top: 0; }
  .hint { color: #a39b8f; font-size: 13px; margin: 0 0 8px; }
  .row { display: grid; grid-template-columns: 64px 1fr 58px; align-items: center; gap: 8px; margin: 6px 0; }
  .row label { color: #cfc8bd; }
  input[type=range] { width: 100%; accent-color: #d23a26; }
  input[type=number], input[type=text], textarea { width: 100%; font: inherit; color: #f3eee6; background: #0e0c0a; border: 1px solid #3b3631; border-radius: 6px; padding: 5px 7px; }
  textarea { min-height: 70px; resize: vertical; }
  .btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
  .tag { display: inline-block; font-size: 12px; color: #0e0c0a; background: #5aaaff; border-radius: 4px; padding: 1px 6px; margin-left: 6px; }
  .secs { display: grid; gap: 6px; }
  .sec { display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: center; padding: 6px 8px; background: #211e1a; border: 1px solid #2e2a25; border-radius: 6px; }
  .sec .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sec.hid .nm { color: #7d756b; text-decoration: line-through; }
  .sec .ops { display: flex; gap: 4px; }
  .sec .ops button { min-height: 28px; padding: 2px 7px; }
  .thumbs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .thumbs figure { margin: 0; position: relative; border: 2px solid transparent; border-radius: 6px; overflow: hidden; cursor: pointer; aspect-ratio: 4/3; background: #000; }
  .thumbs figure.cur { border-color: #5aaaff; }
  .thumbs img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .file input { display: none; }
  .check { display: flex; gap: 6px; align-items: center; margin: 6px 0; color: #cfc8bd; }
  .modal { position: absolute; inset: 0; background: rgba(0,0,0,.6); display: none; align-items: center; justify-content: center; z-index: 5; }
  .modal.show { display: flex; }
  .modal .box { width: min(720px, 92vw); background: #161411; border: 1px solid #3b3631; border-radius: 10px; padding: 16px; }
  .modal textarea { height: 50vh; font: 12px/1.4 ui-monospace, monospace; }
  .quiz-q { border-top: 1px solid #2e2a25; padding-top: 8px; margin-top: 8px; }
  @media (max-width: 860px) {
    .shell { grid-template-columns: 1fr; grid-template-rows: auto 1fr 42vh; }
    .panel { border-left: 0; border-top: 1px solid #2e2a25; }
  }
</style>
<div class="shell">
  <div class="bar">
    <span class="title">編輯模式</span>
    <span class="status" data-status>點網頁上的文字就能直接改</span>
    <span class="seg" data-widths>
      <button data-w="full" class="on" title="電腦寬度">電腦</button><button data-w="820" title="平板寬度">平板</button><button data-w="390" title="手機寬度">手機</button>
    </span>
    <button data-act="undo" title="復原上一步（排版、搬移、換照片）">復原</button>
    <button data-act="preview">預覽動態效果</button>
    <button data-act="reset" title="丟掉所有修改，回到網站目前的版本">還原</button>
    <button data-act="copy">複製 HTML</button>
    <button data-act="export" class="primary">匯出 index.html</button>
    <button data-act="exit">離開</button>
  </div>
  <div class="stage" data-stage><iframe title="可編輯的網頁" data-frame></iframe></div>
  <div class="panel" data-panel></div>
  <div class="modal" data-modal><div class="box">
    <p class="hint">瀏覽器擋住了下載或複製。請全選下面的內容（Ctrl／⌘ + A）、複製，貼到文字檔存成 index.html，或直接貼給 Claude。</p>
    <textarea data-out readonly></textarea>
    <div class="btns"><button data-act="closemodal">關閉</button></div>
  </div></div>
</div>`;
    this.sh = sh;
    this.frame = sh.querySelector('[data-frame]');
    this.panel = sh.querySelector('[data-panel]');
    this.statusEl = sh.querySelector('[data-status]');
    sh.addEventListener('click', e => this.onShellClick(e));
    sh.addEventListener('input', e => this.onPanelInput(e));
    sh.addEventListener('change', e => this.onPanelChange(e));
  }

  status(t) { this.statusEl.textContent = t; }

  load(html) {
    this.mode = 'edit';
    this.frame.onload = () => this.ready();
    this.frame.srcdoc = neutralize(html);
  }

  ready() {
    const doc = this.doc = this.frame.contentDocument;
    if (this.mode !== 'edit') return;
    doc.designMode = 'on';
    try { doc.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older browsers */ }
    doc.addEventListener('click', e => this.onDocClick(e), true);
    doc.addEventListener('mouseover', e => {
      doc.querySelectorAll('[data-ed-hover]').forEach(n => n.removeAttribute('data-ed-hover'));
      const t = this.pick(e.target);
      if (t && t !== doc.body) t.setAttribute('data-ed-hover', '');
    });
    doc.addEventListener('beforeinput', () => this.beginTyping());
    doc.addEventListener('input', () => this.changed());
    doc.addEventListener('paste', e => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData('text/plain');
      doc.execCommand('insertText', false, t);
    });
    doc.addEventListener('dragstart', e => e.preventDefault());
    this.select(null);
    this.status('點網頁上的文字就能直接改；點照片可以換照片');
  }

  /* ----- history and saving ----- */
  snap() { return this.doc.body.innerHTML; }
  push() {
    this.history.push(this.snap());
    if (this.history.length > 40) this.history.shift();
    this.sh.querySelector('[data-act=undo]').disabled = false;
  }
  beginTyping() {
    if (!this.typing) this.push();
    clearTimeout(this.typing);
    this.typing = setTimeout(() => { this.typing = 0; }, 1200);
  }
  undo() {
    const h = this.history.pop();
    if (h == null) { this.status('沒有可以復原的步驟'); return; }
    this.doc.body.innerHTML = h;
    this.sel = null;
    this.select(null);
    this.changed();
    this.status('已復原上一步');
    if (!this.history.length) this.sh.querySelector('[data-act=undo]').disabled = true;
  }
  changed() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveDraft(), 700);
  }
  saveDraft() {
    if (this.mode !== 'edit') return;
    const html = serialize(this.doc);
    try { localStorage.setItem(DRAFT_KEY, html); this.status('草稿已自動存在這台裝置（' + new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }) + '）'); }
    catch (e) { this.status('草稿太大，這台裝置存不下：記得按「匯出」保存'); }
  }

  /* ----- picking what was clicked ----- */
  pick(t) {
    if (!t || t.nodeType !== 1) return null;
    if (t.tagName === 'IMG') return t;
    const el = t.closest(TEXT_SEL);
    if (el && this.doc.body.contains(el)) return el;
    return t.closest('section, footer, header, figure, div') || null;
  }
  onDocClick(e) {
    const a = e.target.closest && e.target.closest('a');
    if (a) e.preventDefault();
    const t = this.pick(e.target);
    this.select(t);
  }
  select(el) {
    if (this.doc) this.doc.querySelectorAll('[data-ed-sel]').forEach(n => n.removeAttribute('data-ed-sel'));
    this.sel = el && el !== this.doc.body ? el : null;
    if (this.sel) this.sel.setAttribute('data-ed-sel', '');
    this.renderPanel();
  }

  /* ----- the side panel ----- */
  renderPanel() {
    const el = this.sel;
    let html = '';
    if (!el) {
      html += `<h3>怎麼用</h3><p class="hint">直接點網頁上的任何文字就能打字修改。點一下某段文字或照片，這裡會出現排版、搬移和換照片的工具。</p>`;
    } else if (el.tagName === 'IMG') {
      html += this.imgPanel(el);
    } else {
      html += this.textPanel(el);
    }
    html += this.unitPanel(el);
    html += this.sectionPanel();
    html += this.quizPanel();
    this.panel.innerHTML = html;
  }

  label(el) {
    const names = { H1: '大標題', H2: '區段標題', H3: '小標題', P: '段落', LI: '清單項目', A: '連結／按鈕', BUTTON: '按鈕', DT: '項目名稱', DD: '項目內容', SMALL: '小字', ADDRESS: '地址', IMG: '照片' };
    return names[el.tagName] || '區塊';
  }

  textPanel(el) {
    const cs = this.doc.defaultView.getComputedStyle(el);
    const fs = Math.round(parseFloat(el.dataset.edFs || cs.fontSize));
    const lh = cs.lineHeight === 'normal' ? 1.5 : (parseFloat(cs.lineHeight) / parseFloat(cs.fontSize));
    const ls = (parseFloat(cs.letterSpacing) || 0) / parseFloat(cs.fontSize);
    const fw = String(cs.fontWeight);
    const ta = cs.textAlign === 'start' ? 'left' : cs.textAlign;
    const color = el.style.color || '';
    let h = `<h3>排版<span class="tag">${this.label(el)}</span></h3>
      <div class="row"><label>字級</label><input type="range" min="10" max="140" step="1" value="${fs}" data-ty="fs"><input type="number" min="8" max="200" value="${fs}" data-ty="fs"></div>
      <div class="row"><label>行距</label><input type="range" min="0.9" max="2.6" step="0.05" value="${lh.toFixed(2)}" data-ty="lh"><input type="number" min="0.8" max="3" step="0.05" value="${lh.toFixed(2)}" data-ty="lh"></div>
      <div class="row"><label>字距</label><input type="range" min="-0.08" max="0.3" step="0.005" value="${ls.toFixed(3)}" data-ty="ls"><input type="number" min="-0.1" max="0.5" step="0.005" value="${ls.toFixed(3)}" data-ty="ls"></div>
      <p class="hint">字級是電腦版的大小，手機上會自動等比例縮小。</p>
      <div class="btns">粗細：${[['300', '細'], ['400', '一般'], ['500', '中'], ['700', '粗']].map(([v, n]) => `<button data-fw="${v}" class="${fw === v ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="btns">對齊：${[['left', '靠左'], ['center', '置中'], ['right', '靠右']].map(([v, n]) => `<button data-ta="${v}" class="${ta === v ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="btns">顏色：${COLORS.map(([n, v]) => `<button data-color="${v}" class="${color === v ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="btns"><button data-act="clearstyle">清除這段的排版設定</button></div>`;
    if (el.tagName === 'A') {
      h += `<h3>連結網址</h3><input type="text" value="${(el.getAttribute('href') || '').replace(/"/g, '&quot;')}" data-href>`;
    }
    return h;
  }

  imgPanel(img) {
    const deck = img.closest('.deck');
    const pos = (img.style.objectPosition || '50% 50%').split(' ').map(v => parseFloat(v));
    let h = `<h3>照片<span class="tag">照片</span></h3>
      <div class="thumbs" style="grid-template-columns:1fr"><figure class="cur"><img src="${img.currentSrc || img.src}" alt=""></figure></div>
      <label class="check"><input type="checkbox" data-grade checked> 換照片時套用網站的暗調＋暈邊</label>
      <div class="btns"><label class="file">換這張照片<input type="file" accept="image/*" data-replace></label></div>
      <h3>照片描述（給看不到圖片的人）</h3>
      <input type="text" value="${(img.getAttribute('alt') || '').replace(/"/g, '&quot;')}" data-alt>
      <h3>裁切位置（照片被裁時，要露出哪一部分）</h3>
      <div class="row"><label>左右</label><input type="range" min="0" max="100" value="${isNaN(pos[0]) ? 50 : pos[0]}" data-pos="x"><span>${isNaN(pos[0]) ? 50 : pos[0]}%</span></div>
      <div class="row"><label>上下</label><input type="range" min="0" max="100" value="${isNaN(pos[1]) ? 50 : pos[1]}" data-pos="y"><span>${isNaN(pos[1]) ? 50 : pos[1]}%</span></div>`;
    if (deck) {
      const imgs = [...deck.querySelectorAll('.deck__img')];
      h += `<h3>這個部門的照片（${imgs.length} 張，會輪流顯示）</h3>
        <div class="thumbs">${imgs.map((x, i) => `<figure data-deckpick="${i}" class="${x === img ? 'cur' : ''}"><img src="${x.currentSrc || x.src}" alt=""></figure>`).join('')}</div>
        <div class="btns"><label class="file">新增照片到這個部門<input type="file" accept="image/*" data-deckadd></label>
        <button data-act="deckfirst">設成第一張</button><button data-act="deckdel" ${imgs.length < 2 ? 'disabled' : ''}>刪除這張</button></div>`;
    } else if (img.closest('.gallery')) {
      h += `<h3>去年照片牆</h3><div class="btns"><label class="file">在這張後面新增一張<input type="file" accept="image/*" data-galleryadd></label></div>`;
    }
    return h;
  }

  units(el) {
    if (!el || el.closest('header.nav')) return {};
    const inDeck = !!el.closest('.deck');
    const small = inDeck ? null : el.closest('li:not(.mo-pc__step), p, h3, dt, dd, figure, a.btn');
    const big = el.closest('.gallery__item, .faq__item, .dept, .mo-pc__step');
    const ok = n => n && n !== this.doc.body && this.doc.body.contains(n);
    return { s: ok(small) && small !== big && !(small.tagName === 'FIGURE' && small.classList.contains('gallery__item')) ? small : null, b: ok(big) ? big : null };
  }

  unitPanel(el) {
    const { s, b } = this.units(el);
    if (!s && !b) return '';
    const bigName = b ? (b.classList.contains('gallery__item') ? '這張照片' : b.classList.contains('faq__item') ? '這題問答'
      : b.classList.contains('dept') ? '整個部門欄' : '整個部門介紹') : '';
    const ops = lv => `<div class="btns"><button data-act="up" data-lv="${lv}">往前移</button><button data-act="down" data-lv="${lv}">往後移</button>
      <button data-act="dup" data-lv="${lv}">複製一份</button>${lv === 's' && /^(P|LI|H3)$/.test(s.tagName) ? '<button data-act="addp" data-lv="s">在後面加一段</button>' : ''}
      <button data-act="del" data-lv="${lv}">刪除</button></div>`;
    let h = '<h3>搬移／新增／刪除</h3>';
    if (s) h += `<p class="hint">這一段（${this.label(s)}）</p>` + ops('s');
    if (b) h += `<p class="hint">${bigName}</p>` + ops('b');
    return h;
  }

  sections() {
    return [...this.doc.querySelectorAll('main > section, body > footer')];
  }
  secName(s) {
    const h = s.querySelector('h1, h2');
    return (h ? h.textContent : s.id || '區段').replace(/\s+/g, ' ').trim();
  }
  sectionPanel() {
    if (!this.doc) return '';
    const list = this.sections();
    return `<h3>區段順序（由上到下）</h3><div class="secs">${list.map((s, i) => `
      <div class="sec ${s.hasAttribute('data-hidden') ? 'hid' : ''}"><span class="nm" title="${this.secName(s)}">${i + 1}. ${this.secName(s)}</span>
      <span class="ops">${s.tagName === 'FOOTER' ? '' : `<button data-sec="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="往上移">↑</button><button data-sec="down" data-i="${i}" ${i >= list.length - 2 ? 'disabled' : ''} title="往下移">↓</button>`}
      <button data-sec="hide" data-i="${i}">${s.hasAttribute('data-hidden') ? '顯示' : '隱藏'}</button><button data-sec="go" data-i="${i}" title="捲到這個區段">看</button></span></div>`).join('')}</div>
      <p class="hint">頁尾固定在最後。隱藏的區段訪客看不到，之後可以再打開。上方選單的連結不會跟著換順序。</p>`;
  }

  quizScript() {
    return [...this.doc.querySelectorAll('script[data-ed-type="module"]')].find(s => s.textContent.includes('const qs=['));
  }
  quizData() {
    const sc = this.quizScript();
    if (!sc) return null;
    const m = sc.textContent.match(/const qs=\[([\s\S]*?)\n\];/);
    const dm = sc.textContent.match(/const depts=(\[[\s\S]*?\]);/);
    if (!m) return null;
    const un = t => t.replace(/\\(.)/g, '$1');
    const qs = [...m[1].matchAll(/\{q:'((?:[^'\\]|\\.)*)',o:\[((?:\['(?:[^'\\]|\\.)*','\w+'\],?)*)\]\}/g)].map(x => ({
      q: un(x[1]), o: [...x[2].matchAll(/\['((?:[^'\\]|\\.)*)','(\w+)'\]/g)].map(y => [un(y[1]), y[2]])
    }));
    let depts = null;
    try { depts = dm ? JSON.parse(dm[1]) : null; } catch (e) { depts = null; }
    return { m, dm, qs, depts };
  }
  quizPanel() {
    if (!this.doc) return '';
    const d = this.quizData();
    if (!d || !d.qs.length) return '';
    const names = { plan: '企劃', art: '美宣', film: '影像', stage: '場務' };
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    let h = `<h3>測驗題目</h3><p class="hint">改完按 Enter 或點到別處就會存。選項右邊是它加分的部門。</p>${d.qs.map((q, i) => `
      <div class="quiz-q"><input type="text" value="${esc(q.q)}" data-qq="${i}">
      ${q.o.map((o, j) => `<div class="row" style="grid-template-columns:1fr 44px"><input type="text" value="${esc(o[0])}" data-qo="${i}-${j}"><span class="hint" style="margin:0">${names[o[1]] || o[1]}</span></div>`).join('')}</div>`).join('')}`;
    if (d.depts) h += `<h3>測驗結果的部門介紹</h3>${d.depts.map((x, i) => `<p class="hint" style="margin:8px 0 4px">${x.n}部</p><textarea data-dl="${i}">${esc(x.line)}</textarea>`).join('')}`;
    return h;
  }
  writeQuiz(mut) {
    const d = this.quizData();
    if (!d) return;
    this.push();
    mut(d);
    const sc = this.quizScript();
    const body = d.qs.map(q => `  {q:${this.jsStr(q.q)},o:[${q.o.map(o => `[${this.jsStr(o[0])},'${o[1]}']`).join(',')}]}`).join(',\n');
    let t = sc.textContent.replace(d.m[0], () => 'const qs=[\n' + body + '\n];');
    if (d.dm && d.depts) t = t.replace(d.dm[0], () => 'const depts=' + JSON.stringify(d.depts) + ';');
    sc.textContent = t;
    this.changed();
    this.status('測驗內容已更新（按「預覽動態效果」可以實際測一次）');
  }
  jsStr(t) { return "'" + String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' ') + "'"; }

  /* ----- panel events ----- */
  onPanelInput(e) {
    const t = e.target;
    const el = this.sel;
    if (t.dataset.ty && el) {
      if (!this.styling) { this.push(); this.styling = true; }
      clearTimeout(this.styleT); this.styleT = setTimeout(() => { this.styling = false; }, 800);
      const v = parseFloat(t.value);
      this.panel.querySelectorAll(`[data-ty="${t.dataset.ty}"]`).forEach(x => { if (x !== t) x.value = t.value; });
      if (t.dataset.ty === 'fs') { el.dataset.edFs = v; el.style.fontSize = v > 20 ? `clamp(${Math.round(v * 0.62)}px, ${(v / 14.4).toFixed(2)}vw, ${v}px)` : `${v}px`; }
      if (t.dataset.ty === 'lh') el.style.lineHeight = String(v);
      if (t.dataset.ty === 'ls') el.style.letterSpacing = `${v}em`;
      this.changed();
    } else if (t.dataset.pos && el && el.tagName === 'IMG') {
      if (!this.styling) { this.push(); this.styling = true; }
      clearTimeout(this.styleT); this.styleT = setTimeout(() => { this.styling = false; }, 800);
      const x = this.panel.querySelector('[data-pos=x]').value, y = this.panel.querySelector('[data-pos=y]').value;
      el.style.objectPosition = `${x}% ${y}%`;
      t.nextElementSibling.textContent = t.value + '%';
      this.changed();
    }
  }
  onPanelChange(e) {
    const t = e.target, el = this.sel;
    if (t.matches('[data-alt]') && el) { this.push(); el.setAttribute('alt', t.value); this.changed(); }
    else if (t.matches('[data-href]') && el) { this.push(); el.setAttribute('href', t.value); this.changed(); }
    else if (t.matches('[data-qq]')) { const i = +t.dataset.qq; this.writeQuiz(d => { d.qs[i].q = t.value; }); }
    else if (t.matches('[data-qo]')) { const [i, j] = t.dataset.qo.split('-').map(Number); this.writeQuiz(d => { d.qs[i].o[j][0] = t.value; }); }
    else if (t.matches('[data-dl]')) { const i = +t.dataset.dl; this.writeQuiz(d => { if (d.depts) d.depts[i].line = t.value; }); }
    else if (t.matches('[data-replace]') && t.files[0] && el) this.replaceImg(el, t.files[0]);
    else if (t.matches('[data-deckadd]') && t.files[0] && el) this.deckAdd(el, t.files[0]);
    else if (t.matches('[data-galleryadd]') && t.files[0] && el) this.galleryAdd(el, t.files[0]);
  }
  grade() { const c = this.panel.querySelector('[data-grade]'); return !c || c.checked; }
  setImg(img, p) {
    img.src = p.url;
    img.removeAttribute('srcset'); img.removeAttribute('sizes');
    img.setAttribute('width', p.w); img.setAttribute('height', p.h);
    img.classList.toggle('deck__img--tall', img.classList.contains('deck__img') && p.h > p.w);
  }
  async replaceImg(img, file) {
    this.status('處理照片中…');
    try { const p = await loadPhoto(file, this.grade()); this.push(); this.setImg(img, p); this.changed(); this.select(img); this.status('照片已換好'); }
    catch (err) { this.status('換照片失敗：' + err.message); }
  }
  async deckAdd(img, file) {
    this.status('處理照片中…');
    try {
      const p = await loadPhoto(file, this.grade());
      this.push();
      const deck = img.closest('.deck');
      const n = img.cloneNode(false);
      n.classList.remove('is-on'); n.alt = '';
      this.setImg(n, p);
      const imgs = deck.querySelectorAll('.deck__img');
      imgs[imgs.length - 1].after(n);
      this.syncDots(deck);
      this.changed(); this.select(n); this.status('已新增，記得填照片描述');
    } catch (err) { this.status('新增失敗：' + err.message); }
  }
  async galleryAdd(img, file) {
    this.status('處理照片中…');
    try {
      const p = await loadPhoto(file, this.grade());
      this.push();
      const fig = img.closest('.gallery__item');
      const n = fig.cloneNode(true);
      const ni = n.querySelector('img'); ni.alt = '';
      this.setImg(ni, p);
      fig.after(n);
      this.changed(); this.select(ni); this.status('已新增，記得填照片描述');
    } catch (err) { this.status('新增失敗：' + err.message); }
  }
  syncDots(deck) {
    const imgs = deck.querySelectorAll('.deck__img');
    let dots = deck.querySelector('.deck__dots');
    if (imgs.length < 2) { dots?.remove(); return; }
    if (!dots) { dots = this.doc.createElement('div'); dots.className = 'deck__dots'; deck.append(dots); }
    dots.innerHTML = [...imgs].map((_, i) => `<button type="button" class="deck__dot" aria-label="第 ${i + 1} 張，共 ${imgs.length} 張"${i === 0 ? ' aria-current="true"' : ''}><span></span></button>`).join('');
  }

  onShellClick(e) {
    const b = e.target.closest('button, figure[data-deckpick]');
    if (!b) return;
    const el = this.sel;
    if (b.dataset.w) { this.width = b.dataset.w; this.sh.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', x === b)); this.frame.style.width = this.width === 'full' ? '100%' : this.width + 'px'; return; }
    if (b.dataset.fw && el) { this.push(); el.style.fontWeight = b.dataset.fw; this.changed(); this.renderPanel(); return; }
    if (b.dataset.ta && el) { this.push(); el.style.textAlign = b.dataset.ta; this.changed(); this.renderPanel(); return; }
    if ('color' in b.dataset && el) { this.push(); el.style.color = b.dataset.color; this.changed(); this.renderPanel(); return; }
    if (b.dataset.deckpick != null && el) { const imgs = el.closest('.deck').querySelectorAll('.deck__img'); this.showDeck(imgs[+b.dataset.deckpick]); return; }
    if (b.dataset.sec) { this.secOp(b.dataset.sec, +b.dataset.i); return; }
    switch (b.dataset.act) {
      case 'undo': this.undo(); break;
      case 'preview': this.togglePreview(b); break;
      case 'reset':
        if (confirm('確定要丟掉所有修改、回到網站目前的版本嗎？')) { try { localStorage.removeItem(DRAFT_KEY); } catch (err) { /* blocked */ } this.history = []; this.load(this.source); }
        break;
      case 'copy': this.copy(); break;
      case 'export': this.download(); break;
      case 'exit': if (this.mode === 'edit') this.saveDraft(); location.hash = ''; location.reload(); break;
      case 'closemodal': this.sh.querySelector('[data-modal]').classList.remove('show'); break;
      case 'clearstyle': if (el) { this.push(); ['fontSize', 'lineHeight', 'letterSpacing', 'fontWeight', 'textAlign', 'color'].forEach(p => { el.style[p] = ''; }); delete el.dataset.edFs; if (!el.getAttribute('style')) el.removeAttribute('style'); this.changed(); this.renderPanel(); } break;
      case 'up': case 'down': case 'dup': case 'del': case 'addp': this.unitOp(b.dataset.act, b.dataset.lv || 's'); break;
      case 'deckfirst': if (el) { this.push(); const d = el.closest('.deck'); d.prepend(el); this.syncDots(d); this.changed(); this.showDeck(el); } break;
      case 'deckdel': if (el && confirm('刪除這張照片？')) { this.push(); const d = el.closest('.deck'); el.remove(); this.syncDots(d); this.changed(); this.showDeck(d.querySelector('.deck__img')); } break;
    }
  }
  showDeck(img) {
    const d = img.closest('.deck');
    // keep the picked photo visible while editing (an editor-only attribute, removed on export)
    d.querySelectorAll('.deck__img').forEach(x => x.toggleAttribute('data-ed-show', x === img));
    this.ensureDeckStyle();
    this.select(img);
  }
  ensureDeckStyle() {
    if (this.doc.querySelector('style[data-ed-deck]')) return;
    const s = this.doc.createElement('style');
    s.setAttribute('data-ed-only', ''); s.setAttribute('data-ed-deck', '');
    s.textContent = '.deck:has([data-ed-show]) .deck__img { opacity: 0 !important; } .deck .deck__img[data-ed-show] { opacity: 1 !important; }';
    this.doc.head.append(s);
  }

  unitOp(op, lv) {
    const u = this.units(this.sel)[lv];
    if (!u) return;
    this.push();
    if (op === 'up' && u.previousElementSibling) u.previousElementSibling.before(u);
    else if (op === 'down' && u.nextElementSibling) u.nextElementSibling.after(u);
    else if (op === 'dup') { const c = u.cloneNode(true); c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); c.removeAttribute('id'); u.after(c); }
    else if (op === 'addp') { const n = this.doc.createElement(u.tagName === 'LI' ? 'li' : 'p'); n.textContent = '新的一段文字'; u.after(n); this.changed(); this.select(n); return; }
    else if (op === 'del') { if (!confirm('刪除這個項目？（可以按「復原」救回來）')) { this.history.pop(); return; } u.remove(); this.changed(); this.select(null); return; }
    this.changed();
    this.select(this.sel);
    u.scrollIntoView({ block: 'nearest' });
  }

  secOp(op, i) {
    const list = this.sections(), s = list[i];
    if (!s) return;
    if (op === 'go') { s.scrollIntoView({ block: 'start' }); return; }
    this.push();
    if (op === 'up' && i > 0) list[i - 1].before(s);
    else if (op === 'down' && list[i + 1] && list[i + 1].tagName !== 'FOOTER') list[i + 1].after(s);
    else if (op === 'hide') s.toggleAttribute('data-hidden');
    this.changed();
    this.renderPanel();
    if (op !== 'hide') s.scrollIntoView({ block: 'start' });
  }

  togglePreview(b) {
    if (this.mode === 'edit') {
      this.saveDraft();
      this.editHTML = serialize(this.doc);
      this.mode = 'preview';
      b.textContent = '回到編輯'; b.classList.add('on');
      this.panel.innerHTML = '<h3>預覽中</h3><p class="hint">這是訪客看到的樣子，動畫和淡入都會跑。要繼續改字請按上方「回到編輯」。</p>';
      this.frame.onload = null;
      this.frame.srcdoc = serialize(new DOMParser().parseFromString(neutralize(this.editHTML), 'text/html'), { live: true });
    } else {
      b.textContent = '預覽動態效果'; b.classList.remove('on');
      this.load(this.editHTML);
    }
  }

  exportHTML() { return this.mode === 'edit' ? serialize(this.doc) : this.editHTML; }
  download() {
    const html = this.exportHTML();
    try {
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'index.html';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      this.status('已匯出 index.html（如果沒有開始下載，請改用「複製 HTML」）');
    } catch (err) { this.showOut(html); }
  }
  async copy() {
    const html = this.exportHTML();
    try { await navigator.clipboard.writeText(html); this.status('HTML 已複製，可以貼給 Claude 或存成 index.html'); }
    catch (err) { this.showOut(html); }
  }
  showOut(html) {
    const m = this.sh.querySelector('[data-modal]');
    const ta = m.querySelector('[data-out]');
    ta.value = html; m.classList.add('show'); ta.focus(); ta.select();
  }
}
