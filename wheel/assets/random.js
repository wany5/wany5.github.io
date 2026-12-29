/* Random draw page logic (offline, localStorage) */
(() => {
  const STORAGE_KEY_TEXT = "demo_random_items_text_v1";
  const STORAGE_KEY_POOL = "demo_random_items_pool_v1";
  const STORAGE_KEY_HISTORY = "demo_random_history_v1";

  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const itemsInput = /** @type {HTMLTextAreaElement} */ ($("itemsInput"));
  const dedupeEl = /** @type {HTMLInputElement} */ ($("dedupe"));
  const noRepeatEl = /** @type {HTMLInputElement} */ ($("noRepeat"));
  const countEl = /** @type {HTMLInputElement} */ ($("count"));
  const drawBtn = /** @type {HTMLButtonElement} */ ($("drawBtn"));
  const resetPoolBtn = /** @type {HTMLButtonElement} */ ($("resetPoolBtn"));
  const saveBtn = /** @type {HTMLButtonElement} */ ($("saveBtn"));
  const loadBtn = /** @type {HTMLButtonElement} */ ($("loadBtn"));
  const clearBtn = /** @type {HTMLButtonElement} */ ($("clearBtn"));
  const resultEl = $("result");
  const historyEl = $("history");
  const copyBtn = /** @type {HTMLButtonElement} */ ($("copyBtn"));
  const clearHistoryBtn = /** @type {HTMLButtonElement} */ ($("clearHistoryBtn"));

  /** @param {string} s */
  function splitItems(s) {
    const normalized = s
      .replace(/[，、；;]/g, "\n")
      .replace(/\t/g, "\n")
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    return normalized;
  }

  /** @param {string[]} items */
  function dedupe(items) {
    const seen = new Set();
    const out = [];
    for (const it of items) {
      if (seen.has(it)) continue;
      seen.add(it);
      out.push(it);
    }
    return out;
  }

  /** @param {number} n */
  function clampInt(n, min, max) {
    const x = Math.floor(Number.isFinite(n) ? n : min);
    return Math.max(min, Math.min(max, x));
  }

  function nowStr() {
    const d = new Date();
    const pad = (x) => String(x).padStart(2, "0");
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(
      d.getSeconds()
    )}`;
  }

  /** @param {any} v */
  function safeJsonParse(v, fallback) {
    try {
      return JSON.parse(v);
    } catch {
      return fallback;
    }
  }

  /** @returns {string[]} */
  function getConfiguredItems() {
    let items = splitItems(itemsInput.value);
    if (dedupeEl.checked) items = dedupe(items);
    return items;
  }

  /** @returns {string[]} */
  function getPool() {
    const raw = localStorage.getItem(STORAGE_KEY_POOL);
    const parsed = safeJsonParse(raw, null);
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) return parsed;
    return [];
  }

  /** @param {string[]} pool */
  function setPool(pool) {
    localStorage.setItem(STORAGE_KEY_POOL, JSON.stringify(pool));
  }

  /** @returns {Array<{time: string, result: string[]}>} */
  function getHistory() {
    const raw = localStorage.getItem(STORAGE_KEY_HISTORY);
    const parsed = safeJsonParse(raw, []);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => ({
        time: typeof x?.time === "string" ? x.time : "",
        result: Array.isArray(x?.result) ? x.result.filter((t) => typeof t === "string") : [],
      }))
      .filter((x) => x.result.length > 0);
  }

  /** @param {Array<{time: string, result: string[]}>} history */
  function setHistory(history) {
    localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history.slice(0, 200)));
  }

  /** @param {string[]} pool */
  function pickFromPool(pool, k) {
    const out = [];
    for (let i = 0; i < k; i++) {
      if (pool.length === 0) break;
      const idx = Math.floor(Math.random() * pool.length);
      out.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return out;
  }

  /** @param {string[]} items */
  function pickWithReplacement(items, k) {
    const out = [];
    if (items.length === 0) return out;
    for (let i = 0; i < k; i++) {
      const idx = Math.floor(Math.random() * items.length);
      out.push(items[idx]);
    }
    return out;
  }

  function renderHistory() {
    const history = getHistory();
    historyEl.innerHTML = "";
    if (history.length === 0) {
      historyEl.innerHTML = `<div class="muted">暂无历史。</div>`;
      return;
    }
    for (const h of history) {
      const div = document.createElement("div");
      div.className = "history-item";
      const left = document.createElement("div");
      left.textContent = h.result.join("、");
      const time = document.createElement("div");
      time.className = "time";
      time.textContent = h.time;
      div.appendChild(left);
      div.appendChild(time);
      historyEl.appendChild(div);
    }
  }

  /** @param {string[]} res */
  function showResult(res) {
    resultEl.textContent = res.length ? res.join("、") : "没有可抽取的选项";
  }

  function resetPoolFromConfigured() {
    const items = getConfiguredItems();
    setPool([...items]);
  }

  function ensurePoolIfNeeded() {
    if (!noRepeatEl.checked) return;
    const pool = getPool();
    if (pool.length > 0) return;
    resetPoolFromConfigured();
  }

  drawBtn.addEventListener("click", () => {
    const k = clampInt(parseInt(countEl.value, 10), 1, 999);
    const items = getConfiguredItems();
    if (items.length === 0) {
      showResult([]);
      return;
    }

    let res = [];
    if (noRepeatEl.checked) {
      ensurePoolIfNeeded();
      const pool = getPool();
      res = pickFromPool(pool, Math.min(k, pool.length));
      setPool(pool);
    } else {
      res = pickWithReplacement(items, k);
    }

    showResult(res);
    if (res.length) {
      const history = getHistory();
      history.unshift({ time: nowStr(), result: res });
      setHistory(history);
      renderHistory();
    }
  });

  resetPoolBtn.addEventListener("click", () => {
    resetPoolFromConfigured();
    resultEl.textContent = "已重置抽奖池（不放回模式）";
  });

  saveBtn.addEventListener("click", () => {
    localStorage.setItem(STORAGE_KEY_TEXT, itemsInput.value);
    resultEl.textContent = "已保存列表到本地";
  });

  loadBtn.addEventListener("click", () => {
    const t = localStorage.getItem(STORAGE_KEY_TEXT);
    if (typeof t === "string") {
      itemsInput.value = t;
      resultEl.textContent = "已加载本地保存的列表";
    } else {
      resultEl.textContent = "本地没有已保存的列表";
    }
  });

  clearBtn.addEventListener("click", () => {
    itemsInput.value = "";
    showResult([]);
  });

  copyBtn.addEventListener("click", async () => {
    const text = resultEl.textContent || "";
    if (!text || text === "等待抽取…") return;
    try {
      await navigator.clipboard.writeText(text);
      resultEl.textContent = "已复制：" + text;
    } catch {
      // Fallback
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      resultEl.textContent = "已复制：" + text;
    }
  });

  clearHistoryBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY_HISTORY);
    renderHistory();
    resultEl.textContent = "已清空历史";
  });

  // init
  const savedText = localStorage.getItem(STORAGE_KEY_TEXT);
  if (typeof savedText === "string") itemsInput.value = savedText;
  renderHistory();
})();

