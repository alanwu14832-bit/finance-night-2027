// Serves the site, plus two small routes for quiz question 6
// ("你最喜歡哪一位幹部的自我介紹？"):
//   POST /api/vote          {name}  -> stores one anonymous vote (no IP, no identity)
//   GET  /stats?key=<secret>        -> private results page for the organisers
// The password lives in the Cloudflare secret STATS_KEY, never in this public repo.

const PEOPLE = [
  ['吳藹倫', '召部・總召'], ['陳佳怡', '召部・副召'], ['黃張傑', '召部・副召'], ['許藝薰', '召部・舞台總監'],
  ['劉品辰', '場務部'], ['陳奎佑', '場務部'], ['張嘉晏', '場務部'],
  ['陳品璇', '美宣部'], ['王芷嫻', '美宣部'], ['吳妍箴', '美宣部'],
  ['魏瑞萱', '影像部'], ['陳芝新', '影像部'],
  ['陳冠霖', '企劃部'], ['嚴佩榆', '企劃部'], ['陳義臻', '企劃部'], ['王品心', '企劃部'],
  ['林思妤', '公關部'], ['陳晶均', '公關部'], ['吳玟諾', '公關部'],
];
const NAMES = new Set(PEOPLE.map(p => p[0]));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (url.pathname === '/api/vote') {
      if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
      let name;
      try { name = (await req.json()).name; } catch { return new Response('Bad request', { status: 400 }); }
      if (typeof name !== 'string' || !NAMES.has(name)) return new Response('Bad request', { status: 400 });
      // one key per vote, so two votes at the same moment never overwrite each other
      await env.VOTES.put(`v:${name}:${Date.now()}-${crypto.randomUUID().slice(0, 8)}`, '1');
      return new Response(null, { status: 204 });
    }

    if (url.pathname === '/stats') {
      const key = url.searchParams.get('key') || '';
      if (!env.STATS_KEY || key !== env.STATS_KEY) return new Response('Not found', { status: 404 });
      const counts = Object.fromEntries(PEOPLE.map(p => [p[0], 0]));
      let cursor;
      do {
        const page = await env.VOTES.list({ prefix: 'v:', cursor });
        for (const k of page.keys) { const n = k.name.split(':')[1]; if (n in counts) counts[n]++; }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return new Response(renderStats(counts), {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
      });
    }

    return env.ASSETS.fetch(req);
  },
};

function renderStats(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const rows = PEOPLE.map(([n, role]) => ({ n, role, c: counts[n] })).sort((a, b) => b.c - a.c);
  const max = Math.max(1, ...rows.map(r => r.c));
  const now = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
  const esc = s => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const tr = rows.map((r, i) => `<tr><td class="rk">${i + 1}</td><td><b>${esc(r.n)}</b><small>${esc(r.role)}</small></td>
    <td class="bar"><i style="width:${(r.c / max) * 100}%"></i></td><td class="num">${r.c}</td>
    <td class="num">${total ? Math.round((r.c / total) * 1000) / 10 : 0}%</td></tr>`).join('');
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>第 6 題統計｜財金之夜</title>
<style>
body{margin:0;background:#f1ede4;color:#1d1b17;font:16px/1.6 "Noto Serif TC","Songti TC",serif}
main{max-width:720px;margin:0 auto;padding:40px 20px 60px}
h1{font-size:26px;margin:0 0 4px}p{margin:0 0 24px;color:#6b665c}
table{width:100%;border-collapse:collapse}td{padding:10px 6px;border-top:1px solid #d8d1c3;vertical-align:middle}
td small{display:block;color:#8a8478;font-size:12px}.rk{width:28px;color:#8a8478}
.bar{width:40%}.bar i{display:block;height:10px;border-radius:5px;background:#c9772b;min-width:2px}
.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;width:56px}
</style></head><body><main>
<h1>你最喜歡哪一位幹部的自我介紹？</h1>
<p>共 ${total} 票・更新於 ${now}（重新整理就會更新）</p>
<table>${tr}</table></main></body></html>`;
}
