/**
 * NSP跟診醫師 一鍵鋪月 v1.5（我的最愛按鈕版，2026-12-14）
 *
 * 由 v1.2-r（115年10~12月實戰驗證）改出：加列／填值／渲染的核心邏輯沒改，
 * 只把「每個人、每個月不同的設定」抽到頁面外，改由 Copilot 代理程式產生的一行 window.NSP_CONFIG 提供，
 * 並在動手前先檢查設定。引擎本身不含任何人的員工序號或醫師名單，可以公開。
 * v1.5：放在 GitHub Pages，由我的最愛按鈕「NSP鋪月」載入（按鈕跳框讀設定，再附 SHA-384 指紋載入本檔），不用開 F12。
 *       訊息同時印在 Console 和網頁右下角的訊息框；程式出錯也會顯示在訊息框。
 *       和 v1.3-c 相比只多了訊息框、錯誤攔截與說明文字，加列／填值／渲染邏輯相同。
 *
 * 用法（每月）：
 *   1. 已登入「NSP跟診醫師維護」頁、停在第一頁籤，已把年度月份改成目標月份並按「查詢」。
 *   2. 按我的最愛「NSP鋪月」，把 Copilot 小幫手給的那一行貼進跳出的框，按確定。
 *   3. 看到 ✅ 已鋪 N 列 → 按「存檔」→「確定」→「查詢」→ 再按一次「NSP鋪月」（框裡已帶上次的設定）直接確定，做回讀驗證。
 *
 * NSP_CONFIG 欄位：
 *   ym       民國年月 5 碼，例 '11601'
 *   empid    自己的員工序號
 *   stations 護理站，例 ['20','21','ICU']
 *   doctors  主治醫師代碼，例 ['D1234','D5678']（有些科別是純數字代碼）
 *   blocks   上班區段（民國 7 碼），例 [['1160101','1160115'],['1160120','1160131']]
 *   skip     （可省略）不鋪的「站×醫師」組合，例 [{nur:'ICU',doc:'D1234'}]
 *   extra    （可省略）額外列：幫顧醫師 {nur,kind:'主治醫師',doc,sdate,edate}、跟床 {nur,kind:'床位',doc:'062',sdate,edate}
 *
 * 行為：
 *   - 頁面列數與計畫完全一致 → 只做逐列比對驗證，不動任何東西（存檔後回讀驗證就是再跑一次）
 *   - 頁面為空或列數不足（且現有列都在計畫內）→ 背景 fetch 連發補列、填值、一次 postback 渲染
 *   - 頁面內容和計畫對不上 → 印出差異後停住（想重來：F5 即歸零）
 *
 * NSP_CONFIG 會順手存進 sessionStorage：存檔（整頁重載）後回讀驗證時，不用再貼一次設定。
 * 頁面月份 ≠ NSP_CONFIG.ym 一律停住，所以舊月份的設定不會被誤用。
 *
 * ⚠️ 不會自動存檔。渲染完成後由本人檢查、按「存檔」（原生 alert 需真人按確定）。
 * ⚠️ 未存檔前按查詢/改月份/F5 = 整批消失（也是重來的方法）。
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
  const rowCount = d => d.querySelectorAll('input[id^="GV_follow_doc_TB_empid_doc_"]').length;
  const readRows = d => Array.from({ length: rowCount(d) }, (_, x) => {
    const r = {};
    for (const f of FIELDS) r[PROP[f]] = (d.getElementById(`GV_follow_doc_${f}_${x}`)?.value ?? '').trim();
    return r;
  });
  const key = r => [r.empid, r.nur, r.kind, r.remark, r.sdate, r.edate].join('|');

  // ---- 安全檢查 ----
  const ymEl = document.getElementById('Tb_ym');
  if (!ymEl) return err('❌ 找不到 Tb_ym——這不是「NSP跟診醫師維護」頁面？');
  if (ymEl.value.trim() !== CONFIG.ym)
    return err(`❌ 頁面月份 ${ymEl.value} ≠ NSP_CONFIG.ym ${CONFIG.ym}。先把年度月份改成 ${CONFIG.ym} 並按「查詢」，再按一次「NSP鋪月」（防鋪錯月）。`);

  const actual = readRows(document);
  const planKeys = new Set(plan.map(key));
  if (planKeys.size !== plan.length) return err('❌ NSP_CONFIG 展開後有重複列，先檢查 blocks/extra。');

  // ---- 驗證模式：列數相同就只比對 ----
  const diff = rows => ({
    missing: plan.filter(r => !new Set(rows.map(key)).has(key(r))),
    unexpected: rows.filter(r => !planKeys.has(key(r))),
  });
  if (actual.length === plan.length) {
    const { missing, unexpected } = diff(actual);
    if (!missing.length && !unexpected.length)
      return log(`✅ 驗證通過：${plan.length} 列，內容與計畫完全一致，這個月完成了。`);
    err(`❌ 列數相同（${plan.length}）但內容不符：`);
    missing.forEach(r => err('  計畫有、頁面無:', key(r)));
    unexpected.forEach(r => err('  頁面有、計畫無:', key(r)));
    return err('未動任何東西。若要重鋪：按 F5 歸零後，再按一次「NSP鋪月」。');
  }
  if (actual.length > plan.length)
    return err(`❌ 頁面已有 ${actual.length} 列 > 計畫 ${plan.length} 列。F5 歸零重來，或人工刪列（刪列跳原生 confirm）。`);

  // ---- 填寫模式：現有列必須都在計畫內，補缺的 ----
  const actualKeys = new Set(actual.map(key));
  const bad = actual.filter(r => !planKeys.has(key(r)));
  if (bad.length) {
    bad.forEach(r => err('  頁面現有列不在計畫內:', key(r)));
    return err(`❌ 現有 ${actual.length} 列中有 ${bad.length} 列不在計畫內，不追加。F5 歸零重來。`);
  }
  const todo = plan.filter(r => !actualKeys.has(key(r)));
  log(`📋 計畫 ${plan.length} 列｜頁面現有 ${actual.length} 列｜需新增 ${todo.length} 列`);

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

  // ---- 背景連發加列（每輪都用回應的新 __VIEWSTATE 續打）----
  let dom = document;
  const base = actual.length;
  for (let i = 0; i < todo.length; i++) {
    dom = await post(serialize(dom, { 'Bt_insert_doc': '新增明細' }));
    const n = rowCount(dom);
    if (n !== base + i + 1) return err(`❌ 加列失敗：第 ${i + 1} 次後列數=${n}（預期 ${base + i + 1}）。F5 歸零重來。`);
    if ((i + 1) % 10 === 0 || i === todo.length - 1) log(`  已加列 ${i + 1}/${todo.length}`);
  }

  // ---- 填值（只填新增的 slot；select 要同步 selected）----
  todo.forEach((row, j) => {
    const x = base + j;
    for (const f of FIELDS) {
      const el = dom.getElementById(`GV_follow_doc_${f}_${x}`);
      if (!el) throw new Error(`缺欄位 GV_follow_doc_${f}_${x}`);
      el.value = row[PROP[f]];
      if (el.tagName === 'SELECT')
        for (const o of el.options) o.selected = (o.value === row[PROP[f]]);
    }
  });

  // ---- 最後一次真正送出渲染（以第一列 empid 當 __EVENTTARGET）----
  log('⏳ 送出渲染中…');
  const rendered = await post(serialize(dom, { '__EVENTTARGET': 'GV_follow_doc$ctl02$TB_empid_doc' }));
  const { missing, unexpected } = diff(readRows(rendered));
  // 沿用 v1.2-r 實戰驗證過的做法：把同一個系統回傳的頁面整頁寫回（ASP.NET 表單要整頁替換才會帶新 __VIEWSTATE）
  document.open();
  document.write('<!DOCTYPE html>' + rendered.documentElement.outerHTML);
  document.close();
  // document.write 後 console 仍在；訊息框會在新頁面重畫；此後的驗證＝再按一次按鈕（會走驗證模式）
  if (missing.length || unexpected.length) {
    err(`❌ 渲染結果與計畫不符（缺 ${missing.length}／多 ${unexpected.length}），別存檔！F5 歸零重來。`);
    missing.forEach(r => err('  缺:', key(r)));
    unexpected.forEach(r => err('  多:', key(r)));
  } else {
    log(`✅ 已鋪 ${plan.length} 列且逐列比對一致。還沒存檔：確認網頁清單第一列的姓名是自己，按「存檔」（彈窗按「確定」），再按「查詢」，然後再按一次「NSP鋪月」直接按確定，做回讀驗證。`);
  }
})().catch(e => err(`❌ 程式出錯：${e && e.message ? e.message : e}。先不要存檔，按 F5 歸零；按「複製訊息」貼給 NSP 跟診鋪月小幫手。`));
})();
