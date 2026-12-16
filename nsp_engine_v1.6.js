/**
 * NSP跟診醫師 一鍵鋪月 v1.6（我的最愛按鈕版，2026-12-16）
 *
 * 由 v1.2-r（115年10~12月實戰驗證）改出：加列／填值／渲染的做法沒改，
 * 只把「每個人、每個月不同的設定」抽到頁面外，改由 Copilot 代理程式產生的一行 window.NSP_CONFIG 提供，
 * 並在動手前先檢查設定。引擎本身不含任何人的員工序號或醫師名單，可以公開。
 * v1.5：放在 GitHub Pages，由我的最愛按鈕「NSP鋪月」載入（按鈕跳框讀設定，再附 SHA-384 指紋載入本檔），不用開 F12。
 *       訊息同時印在 Console 和網頁右下角的訊息框；程式出錯也會顯示在訊息框。
 * v1.6：用員工序號認人，並可修改已存檔的月份。
 *       - 只有員工序號＝設定行 empid 的列算「你的」。別人的列（組長的頁面會看到底下所有人）不比對、不修改、不刪除，
 *         動手前先記下來，每刪一列、鋪完、存檔後回讀都逐列核對；有任何不同就停或提醒。
 *       - 你的列對照計畫：對的不動；不對的直接改成計畫內容（同站同醫師優先）；不夠就加列；多的才刪。
 *       - 網頁的刪列鈕一按就直接從資料庫刪掉、不用存檔，所以要刪之前一定先跳確認框、列出要刪哪些列，本人按確定才刪。
 *
 * 用法（每月）：
 *   1. 已登入「NSP跟診醫師維護」頁、停在第一頁籤，已把年度月份改成目標月份並按「查詢」。
 *   2. 按我的最愛「NSP鋪月」，把 Copilot 小幫手給的那一行貼進跳出的框，按確定。
 *   3. 看到 ✅ 已鋪 N 列 → 按「存檔」→「確定」→「查詢」→ 再按一次「NSP鋪月」（框裡已帶上次的設定）直接確定，做回讀驗證。
 *   臨時請假要改已存檔的月份：跟小幫手講新的上班日，拿新的一行，照上面 1～3 再做一次。
 *
 * NSP_CONFIG 欄位：
 *   ym       民國年月 5 碼，例 '11601'
 *   empid    自己的員工序號（也是認人的依據：只動這個序號的列）
 *   stations 護理站，例 ['20','21','ICU']
 *   doctors  主治醫師代碼，例 ['D1234','D5678']（有些科別是純數字代碼）
 *   blocks   上班區段（民國 7 碼），例 [['1160101','1160115'],['1160120','1160131']]
 *   skip     （可省略）不鋪的「站×醫師」組合，例 [{nur:'ICU',doc:'D1234'}]
 *   extra    （可省略）額外列：幫顧醫師 {nur,kind:'主治醫師',doc,sdate,edate}、跟床 {nur,kind:'床位',doc:'062',sdate,edate}
 *
 * 行為：
 *   - 你的列與計畫完全一致 → 只做逐列比對驗證，不送出任何東西（存檔後回讀驗證就是再跑一次）
 *   - 不一致 → 先刪（要本人確認）、再改、再加列，一次 postback 渲染，最後逐列核對你的列＝計畫、別人的列沒變
 *   - 頁面有員工序號空白的列、找不到刪列鈕、刪列結果不對 → 停住
 *
 * NSP_CONFIG 會順手存進 sessionStorage：存檔（整頁重載）後回讀驗證時，不用再貼一次設定。
 * 頁面月份 ≠ NSP_CONFIG.ym 一律停住，所以舊月份的設定不會被誤用。
 *
 * ⚠️ 不會自動存檔。渲染完成後由本人檢查、按「存檔」（原生 alert 需真人按確定）。
 * ⚠️ 未存檔前按查詢/改月份/F5 = 改的和加的整批消失（也是重來的方法）；但已確認刪除的列不會回來。
 */
(() => {
  // ---- 訊息：同時印在 Console 和網頁右下角的訊息框（按我的最愛按鈕的人不會開 F12）----
  const PANEL_ID = 'nsp-fill-panel';
  const OUT = [];
  const draw = () => {
    const d = document;
    if (!d.body || !d.createElement) return;
    let p = d.getElementById(PANEL_ID);
    if (!p) {
      p = d.createElement('div');
      p.id = PANEL_ID;
      p.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:460px;max-width:calc(100vw - 32px);max-height:60vh;display:flex;flex-direction:column;background:#fff;color:#222;border:2px solid #1f6feb;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.3);font:15px/1.5 "Microsoft JhengHei",sans-serif;text-align:left;';
      const bar = d.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;background:#1f6feb;color:#fff;font-weight:bold;';
      const title = d.createElement('span');
      title.textContent = 'NSP 鋪月';
      title.style.flex = '1';
      const copy = d.createElement('button');
      copy.type = 'button';
      copy.textContent = '複製訊息';
      copy.onclick = () => {
        const text = OUT.map(m => m.text).join('\n');
        const done = () => { copy.textContent = '已複製'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => window.prompt('按 Ctrl+C 複製：', text));
        else window.prompt('按 Ctrl+C 複製：', text);
      };
      const close = d.createElement('button');
      close.type = 'button';
      close.textContent = '✕';
      close.title = '關閉訊息框';
      close.onclick = () => p.remove();
      for (const b of [copy, close]) b.style.cssText = 'cursor:pointer;border:0;border-radius:4px;padding:2px 10px;background:#fff;color:#1f6feb;font:inherit;font-weight:bold;';
      bar.append(title, copy, close);
      const body = d.createElement('div');
      body.className = 'nsp-fill-body';
      body.style.cssText = 'overflow:auto;padding:8px 10px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;';
      p.append(bar, body);
      d.body.append(p);
    }
    const body = p.querySelector('.nsp-fill-body');
    body.textContent = '';
    for (const m of OUT) {
      const line = d.createElement('div');
      line.textContent = m.text;
      if (m.err) line.style.color = '#c00';
      body.append(line);
    }
    body.scrollTop = body.scrollHeight;
  };
  const say = (isErr, args) => {
    (isErr ? console.error : console.log)(...args);
    OUT.push({ err: isErr, text: args.map(String).join(' ') });
    try { draw(); } catch (e) { /* 訊息框畫不出來不影響鋪月，Console 仍有訊息 */ }
  };
  const log = (...a) => say(false, a);
  const err = (...a) => say(true, a);
  try { const old = document.getElementById(PANEL_ID); if (old) old.remove(); } catch (e) { /* 舊訊息框清不掉不影響 */ }
  let DELETED = 0;  // 已刪除並核對過的列數
  let DEL_SENT = 0; // 已送出的刪除次數（網頁的刪列一送出就生效、不用存檔；回應失敗也可能已經刪掉）

  return (async function NSP鋪月() {
  // ---- 讀設定：先看本次貼的 window.NSP_CONFIG，沒有就用 sessionStorage 裡上次那份 ----
  const SS_KEY = 'NSP_CONFIG';
  let cfg = window.NSP_CONFIG, source = '本次貼上';
  if (!cfg) {
    try { cfg = JSON.parse(sessionStorage.getItem(SS_KEY) || 'null'); source = '上次存的（sessionStorage）'; } catch (e) { cfg = null; }
  }
  if (!cfg) return err('❌ 沒有設定。請按我的最愛「NSP鋪月」，把小幫手給的那一行貼進跳出的框，按確定。');
  try { sessionStorage.setItem(SS_KEY, JSON.stringify(cfg)); } catch (e) { /* 存不進去只影響回讀時要再貼一次 */ }

  // 站名、醫師代碼、床號一律去前後空白、英文轉大寫（網頁上存的是大寫，例 ICU、D1234）
  const norm = v => (typeof v === 'string' ? v.trim().toUpperCase() : v);
  const normList = a => (Array.isArray(a) ? a.map(norm) : a);
  const CONFIG = {
    ym: String(cfg.ym ?? ''),
    empid: String(cfg.empid ?? '').trim(),
    stations: normList(cfg.stations),
    doctors: normList(cfg.doctors),
    blocks: cfg.blocks,
    skip: Array.isArray(cfg.skip) ? cfg.skip.map(k => (k && typeof k === 'object' ? { ...k, nur: norm(k.nur), doc: norm(k.doc) } : k)) : (cfg.skip ?? []),
    extra: Array.isArray(cfg.extra) ? cfg.extra.map(x => (x && typeof x === 'object' ? { ...x, nur: norm(x.nur), doc: norm(x.doc) } : x)) : (cfg.extra ?? []),
  };
  const KIND = { '主治醫師': '0301', '床位': '0302' };
  const kindOk = k => typeof k === 'string' && Object.prototype.hasOwnProperty.call(KIND, k);

  // ---- 動手前檢查設定（擋掉漏填、日期打錯、跨月、重疊）----
  const errs = [];
  const isStrList = a => Array.isArray(a) && a.length > 0 && a.every(s => typeof s === 'string' && s.trim() !== '');
  if (!/^[A-Za-z0-9]+$/.test(CONFIG.empid)) errs.push(`empid（員工序號）「${CONFIG.empid}」空白或格式不對`);
  if (!isStrList(CONFIG.stations)) errs.push('stations（護理站）要是非空的文字陣列，例 ["20","ICU"]');
  if (!isStrList(CONFIG.doctors)) errs.push('doctors（主治醫師代碼）要是非空的文字陣列，例 ["D1234"]');
  if (isStrList(CONFIG.stations) && new Set(CONFIG.stations).size !== CONFIG.stations.length) errs.push('stations 有重複的站');
  if (isStrList(CONFIG.doctors) && new Set(CONFIG.doctors).size !== CONFIG.doctors.length) errs.push('doctors 有重複的代碼');
  if (!Array.isArray(CONFIG.skip)) errs.push('skip 要是陣列（沒有就寫 []）');
  else CONFIG.skip.forEach((k, i) => {
    if (!k || !k.nur || !k.doc) return errs.push(`skip 第 ${i + 1} 筆缺 nur 或 doc`);
    if (isStrList(CONFIG.stations) && isStrList(CONFIG.doctors) && !(CONFIG.stations.includes(k.nur) && CONFIG.doctors.includes(k.doc)))
      errs.push(`skip 第 ${i + 1} 筆（${k.nur}×${k.doc}）不在護理站×醫師的範圍內，檢查是否打錯`);
  });

  if (!/^\d{5}$/.test(CONFIG.ym)) errs.push(`ym「${CONFIG.ym}」不是民國年月 5 碼（例 11601）`);
  const mm = Number(CONFIG.ym.slice(3, 5));
  if (/^\d{5}$/.test(CONFIG.ym) && (mm < 1 || mm > 12)) errs.push(`ym「${CONFIG.ym}」月份不在 01~12`);
  const lastDay = new Date(Number(CONFIG.ym.slice(0, 3)) + 1911, mm, 0).getDate();
  const checkDate = (d, label) => {
    d = String(d ?? '');
    if (!/^\d{7}$/.test(d)) { errs.push(`${label}「${d}」不是民國 7 碼日期（例 1160105）`); return false; }
    if (d.slice(0, 5) !== CONFIG.ym) { errs.push(`${label}「${d}」不在 ${CONFIG.ym} 這個月`); return false; }
    const dd = Number(d.slice(5, 7));
    if (dd < 1 || dd > lastDay) { errs.push(`${label}「${d}」日期不存在（這個月只到 ${lastDay} 日）`); return false; }
    return true;
  };
  if (!Array.isArray(CONFIG.blocks) || !CONFIG.blocks.length) errs.push('blocks（上班區段）是空的，至少要一段');
  else CONFIG.blocks.forEach((b, i) => {
    if (!Array.isArray(b) || b.length !== 2) return errs.push(`blocks 第 ${i + 1} 段格式要是 ["起","訖"]`);
    const ok1 = checkDate(b[0], `blocks 第 ${i + 1} 段起日`);
    const ok2 = checkDate(b[1], `blocks 第 ${i + 1} 段訖日`);
    if (ok1 && ok2 && b[0] > b[1]) errs.push(`blocks 第 ${i + 1} 段起日 ${b[0]} 晚於訖日 ${b[1]}`);
    const prev = CONFIG.blocks[i - 1];
    if (ok1 && i > 0 && Array.isArray(prev) && String(prev[1]) >= b[0]) errs.push(`blocks 第 ${i} 段與第 ${i + 1} 段重疊或順序顛倒`);
  });
  if (!Array.isArray(CONFIG.extra)) errs.push('extra 要是陣列（沒有就寫 []）');
  else CONFIG.extra.forEach((x, i) => {
    if (!x || !x.nur || !x.doc) return errs.push(`extra 第 ${i + 1} 筆缺 nur 或 doc`);
    if (!kindOk(x.kind || '主治醫師')) errs.push(`extra 第 ${i + 1} 筆 kind「${x.kind}」只能是「主治醫師」或「床位」`);
    const ok1 = checkDate(x.sdate, `extra 第 ${i + 1} 筆起日`);
    const ok2 = checkDate(x.edate, `extra 第 ${i + 1} 筆訖日`);
    if (ok1 && ok2 && x.sdate > x.edate) errs.push(`extra 第 ${i + 1} 筆起日晚於訖日`);
  });
  if (errs.length) {
    errs.forEach(e => err('  ' + e));
    return err(`❌ NSP_CONFIG（${source}）有 ${errs.length} 個問題，什麼都沒動。按訊息框的「複製訊息」，貼回給 NSP 跟診鋪月小幫手改正。`);
  }

  // ---- 展開計畫列 ----
  const plan = [];
  for (const [sdate, edate] of CONFIG.blocks)
    for (const nur of CONFIG.stations)
      for (const doc of CONFIG.doctors) {
        if (CONFIG.skip.some(k => k.nur === nur && k.doc === doc)) continue;
        plan.push({ empid: CONFIG.empid, nur, kind: KIND['主治醫師'], remark: doc, sdate, edate });
      }
  for (const x of CONFIG.extra)
    plan.push({ empid: CONFIG.empid, nur: String(x.nur), kind: KIND[x.kind || '主治醫師'], remark: String(x.doc), sdate: String(x.sdate), edate: String(x.edate) });
  log(`📋 設定來源：${source}｜員工序號 ${CONFIG.empid}｜月份 ${CONFIG.ym}｜${CONFIG.blocks.length} 段｜extra ${CONFIG.extra.length} 筆｜計畫 ${plan.length} 列`);
  if (!plan.length) return err('❌ 計畫是 0 列（不鋪組合把所有站×醫師都排除了？），什麼都沒動。');

  // ---- 讀頁面現況 ----
  const FIELDS = ['TB_empid_doc', 'TB_nur', 'Ddl_kind', 'TB_remark', 'Tb_sdate', 'Tb_edate'];
  const PROP = { TB_empid_doc: 'empid', TB_nur: 'nur', Ddl_kind: 'kind', TB_remark: 'remark', Tb_sdate: 'sdate', Tb_edate: 'edate' };
  const KIND_NAME = { '0301': '主治醫師', '0302': '床位' };
  const rowCount = d => d.querySelectorAll('input[id^="GV_follow_doc_TB_empid_doc_"]').length;
  const readRows = d => Array.from({ length: rowCount(d) }, (_, x) => {
    const r = { x };
    for (const f of FIELDS) r[PROP[f]] = String(d.getElementById(`GV_follow_doc_${f}_${x}`)?.value ?? '').trim();
    return r;
  });

  // ---- v1.6 認人：員工序號＝設定行 empid 的列才是「你的」；別人的列只讀不動 ----
  const idOf = v => String(v ?? '').trim().toUpperCase();
  const ME = idOf(CONFIG.empid);
  const key = r => [idOf(r.empid), r.nur, r.kind, r.remark, r.sdate, r.edate].join('|');
  const desc = r => `站 ${r.nur}｜${KIND_NAME[r.kind] || r.kind}｜${r.remark}｜${r.sdate}～${r.edate}`;
  const split = rows => ({
    mine: rows.filter(r => idOf(r.empid) === ME),
    others: rows.filter(r => idOf(r.empid) !== ME && idOf(r.empid) !== ''),
    blank: rows.filter(r => idOf(r.empid) === ''),
  });
  // 多重集合：a 扣掉 b 之後剩下的（同一列內容出現兩次就算兩次）
  const minus = (a, b) => {
    const m = new Map();
    for (const k of b) m.set(k, (m.get(k) || 0) + 1);
    return a.filter(k => { const c = m.get(k); if (c) { m.set(k, c - 1); return false; } return true; });
  };
  const same = (a, b) => a.length === b.length && !minus(a, b).length;
  // 你的列對照計畫：對的留著（keep）；不對的是 stale；計畫有、頁面沒有的是 missing
  const reconcile = mine => {
    const want = new Set(plan.map(key)), used = new Set(), stale = [];
    for (const r of mine) { const k = key(r); if (want.has(k) && !used.has(k)) used.add(k); else stale.push(r); }
    return { keep: used.size, stale, missing: plan.filter(r => !used.has(key(r))) };
  };
  // stale 優先拿來改成 missing（同站同醫師先配，例如只改日期），不夠才加列，多的才刪
  const pair = (stale, missing) => {
    const left = stale.slice(), pairs = [], rest = [], add = [];
    for (const m of missing) {
      const i = left.findIndex(s => s.nur === m.nur && s.kind === m.kind && s.remark === m.remark);
      if (i >= 0) pairs.push([left.splice(i, 1)[0], m]); else rest.push(m);
    }
    for (const m of rest) { if (left.length) pairs.push([left.shift(), m]); else add.push(m); }
    return { pairs, add, del: left };
  };
  const delNote = () => (DEL_SENT ? `（已送出 ${DEL_SENT} 次刪除：刪除一送出就生效，按 F5 也不會回來）` : '');

  // 存檔後回讀時，核對別人的列和鋪之前一樣
  const SNAP_KEY = 'NSP_OTHERS_BEFORE';
  const checkSnapshot = others => {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(SNAP_KEY) || 'null'); } catch (e) { s = null; }
    if (!s || s.ym !== CONFIG.ym || s.me !== ME || !Array.isArray(s.keys)) return;
    try { sessionStorage.removeItem(SNAP_KEY); } catch (e) { /* 清不掉只影響下次多比一次 */ }
    const now = others.map(key), gone = minus(s.keys, now), added = minus(now, s.keys);
    if (!gone.length && !added.length) {
      if (s.keys.length) log(`👥 別人的 ${s.keys.length} 列和鋪之前完全相同。`);
      return;
    }
    err(`⚠️ 別人的列和鋪之前不一樣（少 ${gone.length} 列、多 ${added.length} 列）。可能是同事剛好自己改過；如果不是，按「複製訊息」貼給 Chris。`);
    gone.slice(0, 10).forEach(k => err('  少了:', k));
    added.slice(0, 10).forEach(k => err('  多了:', k));
  };

  // ---- 安全檢查 ----
  const ymEl = document.getElementById('Tb_ym');
  if (!ymEl) return err('❌ 找不到 Tb_ym——這不是「NSP跟診醫師維護」頁面？');
  if (ymEl.value.trim() !== CONFIG.ym)
    return err(`❌ 頁面月份 ${ymEl.value} ≠ NSP_CONFIG.ym ${CONFIG.ym}。先把年度月份改成 ${CONFIG.ym} 並按「查詢」，再按一次「NSP鋪月」（防鋪錯月）。`);

  const planKeys = new Set(plan.map(key));
  if (planKeys.size !== plan.length) return err('❌ NSP_CONFIG 展開後有重複列，先檢查 blocks/extra。');

  let dom = document;
  const first = split(readRows(dom));
  if (first.blank.length)
    return err(`❌ 頁面有 ${first.blank.length} 列員工序號是空白的（可能按了「新增明細」沒填），什麼都沒動。按 F5 歸零後，再按一次「NSP鋪月」。`);
  let othersBefore = first.others.map(key);
  if (othersBefore.length) log(`👥 頁面另有別人的 ${othersBefore.length} 列：不比對、不修改、不刪除，鋪完會逐列核對。`);

  // ---- 驗證模式：你的列和計畫完全一致就只比對 ----
  const r0 = reconcile(first.mine);
  if (!r0.stale.length && !r0.missing.length) {
    log(`✅ 驗證通過：${plan.length} 列，內容與計畫完全一致，這個月完成了。`);
    checkSnapshot(first.others);
    return;
  }
  let p0 = pair(r0.stale, r0.missing);
  log(`📋 計畫 ${plan.length} 列｜你的現有 ${first.mine.length} 列（對的 ${r0.keep} 列）｜要改 ${p0.pairs.length}、加 ${p0.add.length}、刪 ${p0.del.length} 列`);

  // ---- 表單序列化 + fetch POST 重放 ----
  const url = location.href;
  const serialize = (d, overrides = {}) => {
    const p = new URLSearchParams();
    for (const el of d.querySelectorAll('input, select, textarea')) {
      if (!el.name) continue;
      if (['submit', 'button', 'image', 'file'].includes(el.type)) continue;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
      p.append(el.name, el.value);
    }
    p.set('__EVENTTARGET', '');
    p.set('__EVENTARGUMENT', '');
    for (const [k, v] of Object.entries(overrides)) p.set(k, v);
    return p;
  };
  const post = async params => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`POST 失敗 HTTP ${res.status}`);
    return new DOMParser().parseFromString(await res.text(), 'text/html');
  };

  // ---- 刪列：網頁的刪列鈕一按就從資料庫刪掉（不用存檔），所以先問本人，而且每刪一列就核對一次 ----
  // 刪列鈕必須和該列的員工序號欄屬於同一列（name 前綴相同，例 GV_follow_doc$ctl05$），否則不刪
  const delParams = (d, x) => {
    const btn = d.getElementById(`GV_follow_doc_Ibt_delete_doc_${x}`);
    const emp = d.getElementById(`GV_follow_doc_TB_empid_doc_${x}`);
    if (!btn || btn.disabled || !emp || !emp.name || !emp.name.includes('$')) return null;
    const rowPrefix = emp.name.slice(0, emp.name.lastIndexOf('$') + 1);
    if (btn.type === 'image' && btn.name && btn.name.startsWith(rowPrefix)) return { [`${btn.name}.x`]: '1', [`${btn.name}.y`]: '1' };
    if (btn.type === 'submit' && btn.name && btn.name.startsWith(rowPrefix)) return { [btn.name]: btn.value || '' };
    const m = /__doPostBack\('([^']+)','([^']*)'\)/.exec((btn.getAttribute && btn.getAttribute('href')) || '');
    if (m && m[1].startsWith(rowPrefix)) return { '__EVENTTARGET': m[1], '__EVENTARGUMENT': m[2] };
    return null;
  };
  // 要刪列時先重新查詢一次：刪列鈕刪的是資料庫裡那個位置的列，畫面上若有沒存檔的修改（例如上次鋪完沒存檔），
  // 畫面和資料庫就對不上。重新查詢後畫面＝資料庫，要刪哪幾列、確認框列出的內容都以資料庫為準。
  if (p0.del.length) {
    for (const r of p0.del)
      if (!delParams(dom, r.x)) return err(`❌ 第 ${r.x + 1} 列（${desc(r)}）找不到可用的刪列鈕，什麼都沒動。按「複製訊息」貼給 Chris。`);
    const qb = dom.getElementById('BT_query_doc');
    if (!qb || !qb.name) return err('❌ 找不到「查詢」鈕，什麼都沒動。按「複製訊息」貼給 Chris。');
    log('🔄 要刪列，先重新查詢一次，以已存檔的資料為準…');
    const fresh = await post(serialize(dom, { [qb.name]: qb.value || '查詢' }));
    const fy = fresh.getElementById('Tb_ym');
    if (!fy || String(fy.value ?? '').trim() !== CONFIG.ym) return err('❌ 重新查詢後月份不對，什麼都沒動。按「查詢」後再按一次「NSP鋪月」。');
    const fq = split(readRows(fresh));
    if (fq.blank.length) return err(`❌ 重新查詢後有 ${fq.blank.length} 列員工序號是空白的，什麼都沒動。按「複製訊息」貼給 Chris。`);
    dom = fresh;
    othersBefore = fq.others.map(key);
    const rq = reconcile(fq.mine);
    p0 = pair(rq.stale, rq.missing);
    log(`📋 以已存檔的資料重算：你的列 ${fq.mine.length} 列｜要改 ${p0.pairs.length}、加 ${p0.add.length}、刪 ${p0.del.length} 列`);
  }
  if (p0.del.length) {
    for (const r of p0.del)
      if (!delParams(dom, r.x)) return err(`❌ 第 ${r.x + 1} 列（${desc(r)}）找不到可用的刪列鈕，什麼都沒動。按「複製訊息」貼給 Chris。`);
    const list = p0.del.slice(0, 12).map(desc).join('\n') + (p0.del.length > 12 ? `\n…另 ${p0.del.length - 12} 列` : '');
    const ok = window.confirm(`NSP 鋪月：要刪除員工序號 ${CONFIG.empid} 的 ${p0.del.length} 列\n（刪除會馬上生效、不能復原，不用按存檔）：\n\n${list}\n\n按「確定」刪除後繼續鋪；按「取消」什麼都不動。`);
    if (!ok) return err('已取消，什麼都沒動。設定不對的話，按「複製訊息」貼給小幫手重新產生。');
    for (const target of p0.del) {
      const now = split(readRows(dom));
      const tk = key(target);
      const hit = now.mine.find(r => key(r) === tk);
      const params = hit && delParams(dom, hit.x);
      if (!params) return err(`❌ 刪列途中找不到要刪的列（${desc(target)}），停止。${delNote()}先不要存檔，按「查詢」後再按一次「NSP鋪月」。`);
      DEL_SENT++;
      const next = await post(serialize(dom, params));
      const after = split(readRows(next));
      const expectMine = minus(now.mine.map(key), [tk]);
      if (after.blank.length || !same(after.others.map(key), othersBefore) || !same(after.mine.map(key), expectMine)) {
        err(`❌ 刪列後的結果不對（別人的列或你的其他列有變動），立刻停止。${delNote()}先不要存檔，按「複製訊息」貼給 Chris。`);
        minus(othersBefore, after.others.map(key)).slice(0, 10).forEach(k => err('  別人的列少了:', k));
        minus(after.others.map(key), othersBefore).slice(0, 10).forEach(k => err('  別人的列多了:', k));
        minus(expectMine, after.mine.map(key)).slice(0, 10).forEach(k => err('  你的列少了:', k));
        minus(after.mine.map(key), expectMine).slice(0, 10).forEach(k => err('  你的列多了:', k));
        return;
      }
      dom = next;
      DELETED++;
    }
    log(`🗑️ 已刪除你的 ${DELETED} 列（已生效）。`);
  }

  // ---- 改＋加：刪完重新讀一次頁面再算（刪列後網頁會重新排列）----
  const rows1 = readRows(dom);
  const s1 = split(rows1);
  const p1 = (() => { const r = reconcile(s1.mine); return pair(r.stale, r.missing); })();
  if (s1.blank.length || p1.del.length)
    return err(`❌ 刪列後頁面和預期不同（還多 ${p1.del.length} 列），停止。${delNote()}先不要存檔，按「查詢」後再按一次「NSP鋪月」。`);

  // 背景連發加列（每輪都用回應的新 __VIEWSTATE 續打）
  const base = rows1.length;
  for (let i = 0; i < p1.add.length; i++) {
    dom = await post(serialize(dom, { 'Bt_insert_doc': '新增明細' }));
    const n = rowCount(dom);
    if (n !== base + i + 1) return err(`❌ 加列失敗：第 ${i + 1} 次後列數=${n}（預期 ${base + i + 1}）。F5 歸零重來。${delNote()}`);
    if ((i + 1) % 10 === 0 || i === p1.add.length - 1) log(`  已加列 ${i + 1}/${p1.add.length}`);
  }
  // 加列不可以動到原有的列：要改的那幾列必須還在原位、內容沒變
  const rows2 = readRows(dom);
  for (const [s] of p1.pairs)
    if (!rows2[s.x] || key(rows2[s.x]) !== key(s)) return err(`❌ 加列後原有的列位置變了，停止。先不要存檔，F5 歸零重來。${delNote()}`);
  if (!same(split(rows2.slice(0, base)).others.map(key), othersBefore))
    return err(`❌ 加列後別人的列有變動，停止。先不要存檔，F5 歸零重來。${delNote()}`);

  // 填值：要改的列寫成計畫內容，新增的 slot 依序填（select 要同步 selected）
  const writes = [...p1.pairs.map(([s, m]) => [s.x, m]), ...p1.add.map((m, j) => [base + j, m])];
  for (const [x, row] of writes) {
    for (const f of FIELDS) {
      const el = dom.getElementById(`GV_follow_doc_${f}_${x}`);
      if (!el) throw new Error(`缺欄位 GV_follow_doc_${f}_${x}`);
      el.value = row[PROP[f]];
      if (el.tagName === 'SELECT')
        for (const o of el.options) o.selected = (o.value === row[PROP[f]]);
    }
  }

  // ---- 最後一次真正送出渲染（以你的第一列員工序號欄當 __EVENTTARGET；一般同事就是第一列，和 v1.5 相同）----
  log('⏳ 送出渲染中…');
  const tx = Math.max(0, readRows(dom).findIndex(r => idOf(r.empid) === ME));
  const tgt = dom.getElementById(`GV_follow_doc_TB_empid_doc_${tx}`);
  const rendered = await post(serialize(dom, { '__EVENTTARGET': (tgt && tgt.name) || 'GV_follow_doc$ctl02$TB_empid_doc' }));
  const fin = split(readRows(rendered));
  const rf = reconcile(fin.mine);
  const othersAfter = fin.others.map(key);
  const othersGone = minus(othersBefore, othersAfter), othersNew = minus(othersAfter, othersBefore);
  // 沿用 v1.2-r 實戰驗證過的做法：把同一個系統回傳的頁面整頁寫回（ASP.NET 表單要整頁替換才會帶新 __VIEWSTATE）
  document.open();
  document.write('<!DOCTYPE html>' + rendered.documentElement.outerHTML);
  document.close();
  // document.write 後 console 仍在；訊息框會在新頁面重畫；此後的驗證＝再按一次按鈕（會走驗證模式）
  if (rf.stale.length || rf.missing.length || othersGone.length || othersNew.length || fin.blank.length) {
    const o = (othersGone.length || othersNew.length) ? `；別人的列少 ${othersGone.length}／多 ${othersNew.length}` : '';
    err(`❌ 渲染結果與計畫不符（你的列缺 ${rf.missing.length}／多 ${rf.stale.length}${o}），別存檔！F5 歸零重來。${delNote()}`);
    rf.missing.forEach(r => err('  缺:', key(r)));
    rf.stale.forEach(r => err('  多:', key(r)));
    othersGone.slice(0, 10).forEach(k => err('  別人的列少了:', k));
    othersNew.slice(0, 10).forEach(k => err('  別人的列多了:', k));
  } else {
    try { sessionStorage.setItem(SNAP_KEY, JSON.stringify({ ym: CONFIG.ym, me: ME, keys: othersBefore })); } catch (e) { /* 存不進去只少了回讀時的別人列核對 */ }
    const changed = p1.pairs.length, added = p1.add.length;
    const detail = (changed || DELETED || othersBefore.length)
      ? `（你的列：改 ${changed}、加 ${added}、刪 ${DELETED}${othersBefore.length ? `；別人的 ${othersBefore.length} 列沒動` : ''}）`
      : '';
    log(`✅ 已鋪 ${plan.length} 列且逐列比對一致${detail}。還沒存檔：確認員工序號 ${CONFIG.empid} 的姓名是自己，按「存檔」（彈窗按「確定」），再按「查詢」，然後再按一次「NSP鋪月」直接按確定，做回讀驗證。${DELETED ? '刪除的列已經生效，不用等存檔。' : ''}`);
  }
})().catch(e => err(`❌ 程式出錯：${e && e.message ? e.message : e}。先不要存檔，按 F5 歸零；按「複製訊息」貼給 NSP 跟診鋪月小幫手。${DEL_SENT ? `（已送出 ${DEL_SENT} 次刪除：刪除一送出就生效，按 F5 也不會回來）` : ''}`));
})();
