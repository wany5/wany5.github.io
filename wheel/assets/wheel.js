/* Editable wheel draw (Canvas), offline, localStorage */
(() => {
  const STORAGE_KEY_OPTIONS = "demo_wheel_options_v1";

  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const canvas = /** @type {HTMLCanvasElement} */ ($("wheel"));
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));

  const optionsInput = /** @type {HTMLTextAreaElement} */ ($("optionsInput"));
  const applyBtn = /** @type {HTMLButtonElement} */ ($("applyBtn"));
  const addSampleBtn = /** @type {HTMLButtonElement} */ ($("addSampleBtn"));
  const clearOptionsBtn = /** @type {HTMLButtonElement} */ ($("clearOptionsBtn"));
  const saveOptionsBtn = /** @type {HTMLButtonElement} */ ($("saveOptionsBtn"));
  const loadOptionsBtn = /** @type {HTMLButtonElement} */ ($("loadOptionsBtn"));
  const exportBtn = /** @type {HTMLButtonElement} */ ($("exportBtn"));
  const importFile = /** @type {HTMLInputElement} */ ($("importFile"));

  const spinBtn = /** @type {HTMLButtonElement} */ ($("spinBtn"));
  const stopBtn = /** @type {HTMLButtonElement} */ ($("stopBtn"));
  const useWeightEl = /** @type {HTMLInputElement} */ ($("useWeight"));
  const winnerEl = $("winner");
  const copyWinnerBtn = /** @type {HTMLButtonElement} */ ($("copyWinnerBtn"));
  const resetAnimBtn = /** @type {HTMLButtonElement} */ ($("resetAnimBtn"));

  const spinTimeEl = /** @type {HTMLInputElement} */ ($("spinTime"));
  const minTurnsEl = /** @type {HTMLInputElement} */ ($("minTurns"));
  const maxTurnsEl = /** @type {HTMLInputElement} */ ($("maxTurns"));
  const previewEl = $("preview");

  /** @typedef {{name: string, weight: number}} Option */

  const palette = [
    "#7c3aed",
    "#22c55e",
    "#06b6d4",
    "#f59e0b",
    "#ef4444",
    "#3b82f6",
    "#a855f7",
    "#10b981",
    "#e11d48",
    "#84cc16",
    // extra presets
    "#f97316",
    "#0ea5e9",
    "#14b8a6",
    "#8b5cf6",
    "#ec4899",
    "#f43f5e",
    "#16a34a",
    "#22d3ee",
    "#eab308",
    "#60a5fa",
  ];

  /** @param {any} v */
  function safeJsonParse(v, fallback) {
    try {
      return JSON.parse(v);
    } catch {
      return fallback;
    }
  }

  function clamp(n, min, max) {
    const x = Number(n);
    if (!Number.isFinite(x)) return min;
    return Math.max(min, Math.min(max, x));
  }

  function normalizeOptions(arr) {
    /** @type {Option[]} */
    const out = [];
    for (const it of Array.isArray(arr) ? arr : []) {
      const name = typeof it?.name === "string" ? it.name.trim() : "";
      const w = Number(it?.weight);
      const weight = Number.isFinite(w) ? Math.max(0, w) : 1;
      if (!name) continue;
      out.push({ name, weight: weight === 0 ? 0 : Math.max(0.0001, weight) });
    }
    return out;
  }

  /** Parse textarea lines: "name,weight" */
  function parseTextOptions(text) {
    const lines = String(text || "")
      .replace(/[，；;]/g, ",")
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);

    /** @type {Option[]} */
    const out = [];
    for (const line of lines) {
      const parts = line.split(",").map((x) => x.trim()).filter(Boolean);
      if (parts.length === 0) continue;
      const name = parts[0];
      const weight = parts.length >= 2 ? clamp(parseFloat(parts[1]), 0, 1e9) : 1;
      out.push({ name, weight: weight === 0 ? 0 : Math.max(0.0001, weight) });
    }
    return out;
  }

  function optionsToText(options) {
    return options.map((o) => `${o.name},${Number.isFinite(o.weight) ? o.weight : 1}`).join("\n");
  }

  function saveOptions(options) {
    localStorage.setItem(STORAGE_KEY_OPTIONS, JSON.stringify(options));
  }

  function loadOptions() {
    const raw = localStorage.getItem(STORAGE_KEY_OPTIONS);
    const parsed = safeJsonParse(raw, null);
    if (Array.isArray(parsed)) return normalizeOptions(parsed);
    return null;
  }

  function download(filename, text) {
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 0);
  }

  function pickWeightedIndex(options) {
    const weights = options.map((o) => Math.max(0, Number(o.weight) || 0));
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum <= 0) return Math.floor(Math.random() * options.length);
    let r = Math.random() * sum;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return weights.length - 1;
  }

  function pickUniformIndex(options) {
    return Math.floor(Math.random() * options.length);
  }

  // Wheel state
  /** @type {Option[]} */
  let options = [];
  let angle = 0; // radians, 0 means pointer at top with start boundary
  let spinning = false;
  let anim = /** @type {number | null} */ (null);
  let spinStart = 0;
  let spinDurationMs = 6000;
  let startAngle = 0;
  let targetAngle = 0;
  let lastWinner = "";

  function setWinner(text) {
    lastWinner = text;
    winnerEl.textContent = text || "等待旋转…";
  }

  function setButtons() {
    spinBtn.disabled = spinning || options.length < 2;
    stopBtn.disabled = !spinning;
  }

  function renderPreview() {
    previewEl.innerHTML = "";
    if (options.length === 0) {
      previewEl.innerHTML = `<div class="muted">请先填写并“应用到转盘”。</div>`;
      return;
    }
    const totalW = options.reduce((s, o) => s + Math.max(0, o.weight || 0), 0);
    options.forEach((o, idx) => {
      const div = document.createElement("div");
      div.className = "tag";
      const name = document.createElement("div");
      name.className = "name";
      name.textContent = o.name;
      const meta = document.createElement("div");
      meta.className = "meta";
      const pct = totalW > 0 ? ((Math.max(0, o.weight) / totalW) * 100).toFixed(1) + "%" : "—";
      meta.textContent = `权重 ${o.weight} · 概率 ${pct} · #${idx + 1}`;
      div.appendChild(name);
      div.appendChild(meta);
      previewEl.appendChild(div);
    });
  }

  function drawWheel() {
    const dpr = window.devicePixelRatio || 1;
    const cssSize = Math.min(520, Math.floor(Math.min(window.innerWidth * 0.82, 520)));
    canvas.style.width = cssSize + "px";
    canvas.style.height = cssSize + "px";
    canvas.width = Math.floor(cssSize * dpr);
    canvas.height = Math.floor(cssSize * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = cssSize;
    const h = cssSize;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(cx, cy) - 10;

    ctx.clearRect(0, 0, w, h);

    // background ring
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();

    if (options.length === 0) {
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.font = "700 18px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("请先在右侧编辑并应用选项", cx, cy);
      ctx.restore();
      return;
    }

    const slice = (Math.PI * 2) / options.length;
    const start = -Math.PI / 2 + angle; // pointer at top

    for (let i = 0; i < options.length; i++) {
      const a0 = start + i * slice;
      const a1 = a0 + slice;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a1);
      ctx.closePath();
      const color = palette[i % palette.length];
      ctx.fillStyle = color;
      ctx.fill();

      // separators
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // text
      ctx.save();
      const mid = (a0 + a1) / 2;
      ctx.translate(cx, cy);
      ctx.rotate(mid);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.font = "700 14px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial";
      const label = options[i].name.length > 14 ? options[i].name.slice(0, 14) + "…" : options[i].name;
      ctx.fillText(label, r - 14, 0);
      ctx.restore();
    }

    // center cap
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(10,14,30,0.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.86)";
    ctx.font = "800 14px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(spinning ? "旋转中" : "转盘", cx, cy - 6);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "650 12px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillText("点击开始", cx, cy + 14);
    ctx.restore();
  }

  function getIndexAtPointer() {
    if (options.length === 0) return -1;
    const slice = (Math.PI * 2) / options.length;
    // pointer is at -pi/2; wheel rotated by angle -> find which slice covers pointer
    // We want the slice index such that pointer angle maps to wheel coordinate.
    const a = (angle % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); // [0,2pi)
    // When angle increases, slices rotate clockwise? In our drawing we add angle to start, so increasing angle moves start forward -> visually wheel rotates.
    // Determine index at pointer: effectively which i has start + i*slice <= -pi/2 < start+(i+1)*slice.
    // start = -pi/2 + angle, so inequality becomes (-pi/2 + angle) + i*slice <= -pi/2 < ... => angle + i*slice <= 0 (mod 2pi).
    // Compute t = (-angle) normalized to [0,2pi)
    const t = ((Math.PI * 2 - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.floor(t / slice) % options.length;
    return idx;
  }

  function easeOutCubic(x) {
    return 1 - Math.pow(1 - x, 3);
  }

  function startSpin() {
    if (spinning || options.length < 2) return;
    const spinSec = clamp(parseFloat(spinTimeEl.value), 1, 30);
    const minTurns = clamp(parseFloat(minTurnsEl.value), 1, 30);
    const maxTurns = clamp(parseFloat(maxTurnsEl.value), minTurns, 60);
    spinDurationMs = Math.floor(spinSec * 1000);

    const pickIdx = useWeightEl.checked ? pickWeightedIndex(options) : pickUniformIndex(options);

    // Aim: at animation end, pointer lands in the middle of slice pickIdx.
    const slice = (Math.PI * 2) / options.length;
    const pointer = 0; // in our "t" logic above, pointer corresponds to 0 in wheel coordinate
    const mid = (pickIdx + 0.5) * slice;

    // Condition from getIndexAtPointer: t = -angle mod 2pi. We want t == mid (pointer at slice mid)
    // So: -angle ≡ mid (mod 2pi) => angle ≡ -mid (mod 2pi)
    const desiredBase = ((Math.PI * 2 - (mid % (Math.PI * 2))) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const turns = (Math.random() * (maxTurns - minTurns) + minTurns) * Math.PI * 2;
    startAngle = angle;
    targetAngle = desiredBase + turns;

    spinning = true;
    setWinner("");
    setButtons();
    spinStart = performance.now();
    if (anim != null) cancelAnimationFrame(anim);

    const tick = (ts) => {
      const t = clamp((ts - spinStart) / spinDurationMs, 0, 1);
      const e = easeOutCubic(t);
      angle = startAngle + (targetAngle - startAngle) * e;
      drawWheel();
      if (t < 1 && spinning) {
        anim = requestAnimationFrame(tick);
      } else {
        spinning = false;
        anim = null;
        // snap to final
        angle = targetAngle;
        drawWheel();
        const idx = getIndexAtPointer();
        if (idx >= 0) setWinner(options[idx].name);
        setButtons();
      }
    };
    anim = requestAnimationFrame(tick);
  }

  function stopSpin() {
    if (!spinning) return;
    // accelerate finish: shorten remaining duration
    const now = performance.now();
    const elapsed = now - spinStart;
    const left = Math.max(200, spinDurationMs - elapsed);
    spinDurationMs = elapsed + Math.min(450, left);
    spinStart = now - elapsed; // keep current progress continuous
  }

  function applyOptionsFromText() {
    const parsed = parseTextOptions(optionsInput.value);
    options = normalizeOptions(parsed);
    if (options.length < 2) {
      setWinner("请至少提供 2 个选项");
    } else {
      setWinner("已应用选项，可开始旋转");
    }
    renderPreview();
    setButtons();
    drawWheel();
  }

  function addSample() {
    // 郑州出发 1-2 日游目的地（默认权重 1）
    const sample = [
      { name: "登封少林寺", weight: 1 },
      { name: "嵩山风景区", weight: 1 },
      { name: "洛阳龙门石窟", weight: 1 },
      { name: "洛阳老城与博物馆", weight: 1 },
      { name: "开封清明上河园", weight: 1 },
      { name: "开封龙亭与鼓楼夜市", weight: 1 },
      { name: "云台山(焦作修武)", weight: 1 },
      { name: "万仙山·郭亮村(新乡辉县)", weight: 1 },
      { name: "红旗渠与太行大峡谷(林州)", weight: 1 },
      { name: "白云山(洛阳栾川)", weight: 1 },
    ];
    optionsInput.value = optionsToText(sample);
  }

  // Events
  applyBtn.addEventListener("click", applyOptionsFromText);
  addSampleBtn.addEventListener("click", () => {
    addSample();
    applyOptionsFromText();
  });
  clearOptionsBtn.addEventListener("click", () => {
    optionsInput.value = "";
    options = [];
    setWinner("已清空，请填写并应用");
    renderPreview();
    setButtons();
    drawWheel();
  });

  saveOptionsBtn.addEventListener("click", () => {
    const parsed = parseTextOptions(optionsInput.value);
    const normalized = normalizeOptions(parsed);
    saveOptions(normalized);
    setWinner("已保存到本地");
  });

  loadOptionsBtn.addEventListener("click", () => {
    const loaded = loadOptions();
    if (!loaded || loaded.length === 0) {
      setWinner("本地没有已保存的选项");
      return;
    }
    optionsInput.value = optionsToText(loaded);
    options = loaded;
    setWinner("已从本地加载（可直接旋转）");
    renderPreview();
    setButtons();
    drawWheel();
  });

  exportBtn.addEventListener("click", () => {
    const parsed = parseTextOptions(optionsInput.value);
    const normalized = normalizeOptions(parsed);
    download("wheel-options.json", JSON.stringify(normalized, null, 2));
  });

  importFile.addEventListener("change", async () => {
    const f = importFile.files && importFile.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = safeJsonParse(text, null);
      const normalized = normalizeOptions(parsed);
      if (normalized.length === 0) {
        setWinner("导入失败：JSON 为空或格式不正确");
        return;
      }
      optionsInput.value = optionsToText(normalized);
      options = normalized;
      setWinner("导入成功（可直接旋转）");
      renderPreview();
      setButtons();
      drawWheel();
    } finally {
      importFile.value = "";
    }
  });

  spinBtn.addEventListener("click", startSpin);
  stopBtn.addEventListener("click", stopSpin);
  resetAnimBtn.addEventListener("click", () => {
    if (spinning) return;
    angle = 0;
    drawWheel();
    if (options.length) setWinner("已重置角度");
  });

  canvas.addEventListener("click", startSpin);

  copyWinnerBtn.addEventListener("click", async () => {
    const text = lastWinner || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setWinner("已复制：" + text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      setWinner("已复制：" + text);
    }
  });

  window.addEventListener("resize", () => drawWheel());

  // init
  const loaded = loadOptions();
  if (loaded && loaded.length) {
    options = loaded;
    optionsInput.value = optionsToText(loaded);
    setWinner("已从本地加载（可直接旋转）");
  } else {
    addSample();
    options = normalizeOptions(parseTextOptions(optionsInput.value));
    setWinner("已填充示例，可直接旋转");
  }
  renderPreview();
  setButtons();
  drawWheel();
})();

