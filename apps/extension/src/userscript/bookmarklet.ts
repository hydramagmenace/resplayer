interface BmEdit {
  s: string;
  o: string;
  t: string;
}

interface BmStore {
  b: boolean;
  e: BmEdit[];
}

const KEY = "__resplayer_bm_v1__";
const HOST_ID = "resplayer-bm-root";
const ORIG_ATTR = "data-rl-bm-orig";
const SKIP = new Set(["HTML", "BODY", "SCRIPT", "STYLE", "NOSCRIPT", "INPUT", "TEXTAREA", "SELECT", "IFRAME", "SVG", "PATH"]);

const STYLES = ":host{all:initial;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:14px;color:#0F172A;--bg:#FFFFFF;--sub:#ECEEF2;--bd:rgba(15,23,42,.12);--tx:#0F172A;--tx2:#475569;--ac:#0B57D0;--ed:#92400E;--edb:#FEF3C7;--or:#065F46;--orb:#DCFCE7}@media(prefers-color-scheme:dark){:host{--bg:#121722;--sub:#1A2130;--bd:rgba(226,232,240,.14);--tx:#F1F5F9;--tx2:#94A3B8;--ac:#1D4ED8;--ed:#FCD34D;--edb:rgba(217,119,6,.18);--or:#6EE7B7;--orb:rgba(5,150,105,.18)}}*{box-sizing:border-box}.l{position:fixed;inset:0;pointer-events:none;z-index:2147483646}.p{position:fixed;right:12px;bottom:calc(76px + env(safe-area-inset-bottom,0px));pointer-events:auto;background:var(--bg);backdrop-filter:blur(20px) saturate(180%);-webkit-backdrop-filter:blur(20px) saturate(180%);color:var(--tx);border:1px solid var(--bd);box-shadow:0 12px 30px -8px rgba(15,23,42,.22);border-radius:999px;padding:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;max-width:calc(100vw - 24px);touch-action:none}.p.x{left:12px;right:12px;border-radius:18px;padding:8px}.b{border:1px solid transparent;border-radius:10px;background:var(--sub);color:var(--tx);font:600 13px/1 -apple-system,sans-serif;min-height:44px;min-width:44px;padding:0 12px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}.b.pri{background:var(--ac);color:#fff}.b.ed{background:var(--edb);color:var(--ed)}.b.or{background:var(--orb);color:var(--or)}.b.tr{background:transparent;padding:0 14px;border-radius:999px}.dot{width:8px;height:8px;border-radius:50%;background:var(--ac)}.dot.ed{background:#B45309}.dot.or{background:#047857}.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:100%}.bn{position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);pointer-events:auto;background:var(--ac);color:#fff;padding:8px 10px 8px 14px;border-radius:999px;font:600 13px/1.2 -apple-system,sans-serif;display:flex;align-items:center;gap:8px;box-shadow:0 10px 28px rgba(15,23,42,.24);max-width:calc(100vw - 24px)}.bn button{border:none;border-radius:999px;background:rgba(255,255,255,.22);color:#fff;min-height:36px;padding:0 12px;font-weight:600;cursor:pointer}.sc{position:fixed;inset:0;background:rgba(15,23,42,.38);pointer-events:auto}.sh{position:fixed;left:0;right:0;bottom:0;pointer-events:auto;background:var(--bg);color:var(--tx);border-top:1px solid var(--bd);border-radius:20px 20px 0 0;padding:12px 16px calc(16px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px;box-shadow:0 -12px 34px rgba(15,23,42,.24)}.hd{width:38px;height:4px;border-radius:999px;background:var(--bd);margin:0 auto}.t{margin:0;font-size:15px;font-weight:700}.sm{margin:0;font-size:12px;color:var(--tx2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.in{width:100%;font-size:16px;padding:10px 12px;border-radius:10px;border:1px solid var(--bd);background:var(--sub);color:var(--tx)}.ac{display:flex;justify-content:space-between;gap:8px}.to{position:fixed;left:50%;bottom:calc(138px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);pointer-events:auto;background:#0F172A;color:#fff;padding:10px 14px;border-radius:999px;font:600 13px/1 -apple-system,sans-serif;display:flex;align-items:center;gap:10px;box-shadow:0 10px 26px rgba(15,23,42,.3);max-width:calc(100vw - 24px)}.to button{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);color:#fff;border-radius:999px;min-height:32px;padding:0 10px;font-weight:600;cursor:pointer}.h{display:none!important}";

function load(): BmStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<BmStore>;
      return { b: Boolean(p.b), e: Array.isArray(p.e) ? p.e : [] };
    }
  } catch {}
  return { b: false, e: [] };
}

function save(s: BmStore): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

function selectorFor(el: Element): string {
  const tid = el.getAttribute("data-testid");
  if (tid) return `[data-testid="${tid.replace(/"/g, '\\"')}"]`;
  if (el.id) return `#${el.id.replace(/([^\w-])/g, "\\$1")}`;
  const parts: string[] = [];
  let cur: Element | null = el;
  for (let i = 0; cur && i < 5; i++) {
    const tag = cur.tagName.toLowerCase();
    if (tag === "html") break;
    if (tag === "body") {
      parts.unshift("body");
      break;
    }
    const ct = cur.getAttribute("data-testid");
    if (ct) {
      parts.unshift(`[data-testid="${ct.replace(/"/g, '\\"')}"]`);
      break;
    }
    if (cur.id) {
      parts.unshift(`#${cur.id.replace(/([^\w-])/g, "\\$1")}`);
      break;
    }
    let seg = tag;
    const par: Element | null = cur.parentElement;
    if (par) {
      const sibs = Array.from(par.children).filter((c) => c.tagName === cur?.tagName);
      if (sibs.length > 1) seg = `${tag}:nth-of-type(${sibs.indexOf(cur) + 1})`;
    }
    parts.unshift(seg);
    cur = par;
  }
  return parts.join(" > ");
}

function applyAll(s: BmStore): void {
  if (s.b) {
    document.querySelectorAll(`[${ORIG_ATTR}]`).forEach((n) => {
      const orig = n.getAttribute(ORIG_ATTR);
      if (orig !== null) n.textContent = orig;
      n.removeAttribute(ORIG_ATTR);
    });
    return;
  }
  for (const item of s.e) {
    try {
      const el = document.querySelector(item.s);
      if (!el) continue;
      if (!el.hasAttribute(ORIG_ATTR)) el.setAttribute(ORIG_ATTR, el.textContent ?? item.o);
      if (el.textContent !== item.t) el.textContent = item.t;
    } catch {}
  }
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  txt?: string
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
}

if (document.getElementById("resplayer-hud-root")) {
  // Full extension or userscript already active
} else if (document.getElementById(HOST_ID)) {
  document.getElementById(HOST_ID)?.dispatchEvent(new CustomEvent("rl-toggle"));
} else {
  let store = load();
  let expanded = true;
  let editing = false;
  let activeEl: HTMLElement | null = null;
  let activeOrig = "";
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  applyAll(store);

  const host = makeEl("div");
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: "closed" });
  const st = makeEl("style", undefined, STYLES);
  const layer = makeEl("div", "l");
  shadow.append(st, layer);

  const banner = makeEl("div", "bn h");
  banner.append(makeEl("span", undefined, "Tap any text to edit"));
  const doneBtn = makeEl("button", undefined, "Done");
  doneBtn.type = "button";
  banner.append(doneBtn);

  const pill = makeEl("div", "p");
  const trigger = makeEl("button", "b tr");
  trigger.type = "button";
  const dot = makeEl("span", "dot");
  const trigTxt = makeEl("span", undefined, "RespLayer");
  trigger.append(dot, trigTxt);

  const row = makeEl("div", "row h");
  const editBtn = makeEl("button", "b pri", "Edit");
  editBtn.type = "button";
  const toggleBtn = makeEl("button", "b", "My Edits");
  toggleBtn.type = "button";
  const clearBtn = makeEl("button", "b", "Clear");
  clearBtn.type = "button";
  const closeBtn = makeEl("button", "b", "×");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Hide RespLayer");
  row.append(editBtn, toggleBtn, clearBtn, closeBtn);
  pill.append(trigger, row);

  const scrim = makeEl("div", "sc h");
  const sheet = makeEl("div", "sh h");
  const handle = makeEl("div", "hd");
  const title = makeEl("p", "t", "Edit text");
  const input = makeEl("input", "in");
  input.type = "text";
  const helper = makeEl("p", "sm", "");
  const actions = makeEl("div", "ac");
  const resetBtn = makeEl("button", "b", "Original");
  resetBtn.type = "button";
  const saveBtn = makeEl("button", "b pri", "Save");
  saveBtn.type = "button";
  actions.append(resetBtn, saveBtn);
  sheet.append(handle, title, input, helper, actions);

  const toast = makeEl("div", "to h");
  layer.append(banner, pill, scrim, sheet, toast);
  (document.documentElement || document.body).append(host);

  const showToast = (msg: string, undo?: () => void) => {
    if (toastTimer) clearTimeout(toastTimer);
    toast.textContent = "";
    toast.append(makeEl("span", undefined, msg));
    if (undo) {
      const u = makeEl("button", undefined, "Undo");
      u.type = "button";
      u.onclick = () => {
        undo();
        toast.classList.add("h");
      };
      toast.append(u);
    }
    toast.classList.remove("h");
    toastTimer = setTimeout(() => toast.classList.add("h"), 4500);
  };

  const render = () => {
    const n = store.e.length;
    dot.className = store.b ? "dot or" : n > 0 ? "dot ed" : "dot";
    trigTxt.textContent = store.b ? "Original" : n > 0 ? `${n} Edit${n === 1 ? "" : "s"}` : "RespLayer";
    trigger.classList.toggle("h", expanded);
    row.classList.toggle("h", !expanded);
    pill.classList.toggle("x", expanded);
    toggleBtn.textContent = store.b ? "Original" : "My Edits";
    toggleBtn.className = store.b ? "b or" : n > 0 ? "b ed" : "b";
    editBtn.textContent = editing ? "Done" : "Edit";
    banner.classList.toggle("h", !editing);
    clearBtn.classList.toggle("h", n === 0);
  };

  const closeSheet = () => {
    activeEl = null;
    sheet.classList.add("h");
    scrim.classList.add("h");
  };

  const onTap = (ev: MouseEvent) => {
    if (!editing) return;
    const p = ev.composedPath ? ev.composedPath() : [];
    if (p.includes(host)) return;
    let t = ev.target instanceof Element ? ev.target : null;
    if (t instanceof SVGElement && t.parentElement) t = t.parentElement;
    if (!(t instanceof HTMLElement) || SKIP.has(t.tagName)) return;
    const txt = (t.textContent ?? "").trim();
    if (!txt || txt.length > 260) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    activeEl = t;
    activeOrig = t.getAttribute(ORIG_ATTR) ?? txt;
    input.value = txt;
    helper.textContent = `Original: ${activeOrig}`;
    scrim.classList.remove("h");
    sheet.classList.remove("h");
    setTimeout(() => {
      input.focus();
      input.select();
    }, 10);
  };

  const setEditing = (on: boolean) => {
    editing = on;
    if (on) document.addEventListener("click", onTap, true);
    else document.removeEventListener("click", onTap, true);
    render();
  };

  const vv = window.visualViewport;
  const syncKb = () => {
    const off = vv ? Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop))) : 0;
    sheet.style.bottom = `${off}px`;
  };
  vv?.addEventListener("resize", syncKb);

  trigger.onclick = () => {
    expanded = true;
    render();
  };
  closeBtn.onclick = () => {
    if (expanded) {
      expanded = false;
      setEditing(false);
    } else {
      setEditing(false);
      host.remove();
    }
  };
  doneBtn.onclick = () => setEditing(false);
  editBtn.onclick = () => setEditing(!editing);
  toggleBtn.onclick = () => {
    store = { ...store, b: !store.b };
    save(store);
    applyAll(store);
    render();
  };
  clearBtn.onclick = () => {
    const prev = { b: store.b, e: store.e.slice() };
    applyAll({ b: true, e: [] });
    store = { b: false, e: [] };
    save(store);
    render();
    showToast("Cleared edits.", () => {
      store = prev;
      save(store);
      applyAll(store);
      render();
    });
  };
  scrim.onclick = closeSheet;
  resetBtn.onclick = () => {
    if (!activeEl) return;
    const sel = selectorFor(activeEl);
    activeEl.textContent = activeOrig;
    activeEl.removeAttribute(ORIG_ATTR);
    store = { ...store, e: store.e.filter((x) => x.s !== sel) };
    save(store);
    closeSheet();
    setEditing(false);
    showToast("Reset to original.");
  };
  saveBtn.onclick = () => {
    if (!activeEl) return;
    const el = activeEl;
    const sel = selectorFor(el);
    const val = input.value;
    const prev = { b: store.b, e: store.e.slice() };
    if (!el.hasAttribute(ORIG_ATTR)) el.setAttribute(ORIG_ATTR, activeOrig);
    el.textContent = val;
    store = { b: false, e: [...store.e.filter((x) => x.s !== sel), { s: sel, o: activeOrig, t: val }] };
    save(store);
    closeSheet();
    setEditing(false);
    showToast("Saved!", () => {
      store = prev;
      save(store);
      applyAll({ b: true, e: [] });
      applyAll(store);
      render();
    });
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") saveBtn.click();
    else if (e.key === "Escape") closeSheet();
  };
  host.addEventListener("rl-toggle", () => {
    expanded = true;
    render();
  });

  render();
}
