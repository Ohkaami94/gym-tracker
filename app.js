// Draws the screens and saves workouts in this browser.
const KEY = "gym-tracker";
const APP_VERSION = 11; // shown in Settings; keep in step with VERSION in sw.js
const BEFORE_V2 = "gym-tracker-before-v2"; // copy of push/pull/legs data, kept in case of trouble
const app = document.getElementById("app");
let data = null;
let screen = { name: "home" };
let message = "";
let query = "";
let offlineReady = false;

// ---------- Saving ----------
function load() {
  const text = localStorage.getItem(KEY);
  return text === null ? Logic.emptyData() : Logic.parseData(text);
}

// Reads the latest copy first, so a second open tab cannot overwrite newer sets.
function change(edit) {
  try {
    const next = load();
    edit(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    data = next;
    return true;
  } catch {
    message = "Not saved. This browser could not store your change.";
    return false;
  }
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

// ---------- Small helpers ----------
// Text is always added as plain text, never as HTML.
function el(tag, props = {}, ...kids) {
  const { class: cls, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (cls) node.className = cls;
  node.append(...kids.filter(k => k !== null));
  return node;
}
const button = (text, onclick, cls = "") => el("button", { type: "button", class: cls, onclick }, text);
const setText = s => `${s.weight} lb × ${s.reps}`;
function niceDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  const options = { month: "short", day: "numeric" };
  if (y !== new Date().getFullYear()) options.year = "numeric";
  return new Date(y, m - 1, d).toLocaleDateString("en-US", options);
}
function go(next) { message = ""; screen = next; draw(); document.getElementById("app").scrollTop = 0; }

function ask(text, yes, action) {
  const box = document.getElementById("dialog");
  document.getElementById("dialog-text").textContent = text;
  document.getElementById("dialog-yes").textContent = yes;
  box.returnValue = "no";
  box.onclose = () => { if (box.returnValue === "yes") action(); };
  box.showModal();
}

const note = () => el("p", { class: "error", role: "alert" }, message);


// ---------- Icons (fixed drawings, never user text) ----------
const ICON = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  grip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 8h14M5 12h14M5 16h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};
function icon(name) { const t = document.createElement("template"); t.innerHTML = ICON[name]; return t.content.firstChild; }
const backTo = (text, next) => el("button", { type: "button", class: "back", onclick: () => go(next) }, icon("back"), text);
const group = (...rows) => el("div", { class: "group" }, ...rows);
// "185 lb × 5" with large numbers and small units.
const setView = s => el("span", {}, el("span", { class: "num" }, String(s.weight)), el("span", { class: "unit" }, "lb"),
  el("span", { class: "unit" }, "×"), el("span", { class: "num" }, String(s.reps)));
let openGroup = null; // which category is expanded on the home screen
let addingIn = null;  // category whose Add exercise box is showing
let warmup = false;   // Warm-up switch on the exercise screen
let editing = false;  // Edit mode for today's sets
let movedId = null;   // set that was just moved, briefly highlighted
let dayShown = Logic.dateKey(); // day picked in the Monday-to-Sunday strip

// Opens a saved exercise, or a new one that is saved with its first set.
function open(name, group) {
  const saved = Logic.findByName(data, name);
  warmup = false;
  editing = false;
  go(saved ? { name: "exercise", id: saved.id } : { name: "exercise", draft: name.trim(), group });
}

// ---------- Home: recent exercises, categories and search ----------
function exerciseItem(name, tag = "") {
  return el("button", { type: "button", class: "item", onclick: () => open(name) },
    el("span", { class: "grow" }, el("b", {}, name)),
    tag ? el("span", { class: "tag" }, tag) : null, icon("chevron"));
}

// ---------- Monday to Sunday: what you logged each day ----------
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const longDay = key => { const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long" }); };

function weekView() {
  const today = Logic.dateKey();
  const days = Logic.weekDays(dayShown);
  const redraw = () => document.getElementById("results").replaceChildren(...results());
  const thisWeek = days.includes(today);
  const range = `${niceDate(days[0])} – ${niceDate(days[6])}`;
  const strip = el("div", { class: "days", role: "group", ariaLabel: "Days of the week" }, ...days.map((key, i) => {
    const logged = data.sets.some(s => s.date === key);
    return el("button", { type: "button", class: key === today ? "day today" : "day", ariaPressed: String(key === dayShown), disabled: key > today,
      ariaLabel: `${longDay(key)} ${niceDate(key)}${logged ? ", has workouts" : ""}`,
      onclick: () => { dayShown = key; redraw(); } },
      el("span", { class: "dname" }, DAY[i]), el("span", { class: "dnum" }, String(Number(key.slice(8)))),
      el("span", { class: logged ? "ddot on" : "ddot" }));
  }));
  const done = Logic.exercisesOn(data, dayShown);
  const title = dayShown === today ? "Today" : `${longDay(dayShown)}, ${niceDate(dayShown)}`;
  return [
    el("div", { class: "week-head" },
      el("h2", {}, thisWeek ? "This week" : range),
      el("span", { class: "week-nav" },
        el("button", { type: "button", class: "nav-btn", ariaLabel: "Previous week", onclick: () => { dayShown = Logic.addDays(dayShown, -7); redraw(); } }, icon("back")),
        thisWeek ? null : button("This week", () => { dayShown = today; redraw(); }, "link small-link"),
        el("button", { type: "button", class: "nav-btn", ariaLabel: "Next week", disabled: days[6] >= today,
          onclick: () => { const next = Logic.addDays(dayShown, 7); dayShown = next > today ? today : next; redraw(); } }, icon("chevron")))),
    strip,
    el("p", { class: "day-title" }, title),
    done.length ? group(...done.map(({ exercise: e, sets }) => {
      const work = sets.filter(s => !s.warmup);
      const warm = sets.length - work.length;
      const sub = [work.length ? work.map(setText).join(", ") : "", warm ? `${warm} warm-up${warm === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
      return el("button", { type: "button", class: "item", onclick: () => open(e.name) },
        el("span", { class: "grow" }, el("b", {}, e.name), el("span", { class: "sub" }, sub)), icon("chevron"));
    })) : el("p", { class: "soft small empty-day" }, dayShown === today
      ? "Nothing logged yet today. Pick an exercise below or search."
      : `Nothing logged on ${longDay(dayShown)}.`),
  ];
}

function results() {
  const q = query.trim();
  if (q) {
    const mine = Logic.byRecent(data).filter(e => Logic.matches(e.name, q)).map(e => e.name);
    const have = new Set(mine.map(n => n.toLowerCase()));
    const lib = Object.entries(LIBRARY).flatMap(([g, names]) => names.map(n => [n, g]))
      .filter(([n]) => !have.has(n.toLowerCase()) && Logic.matches(n, q));
    const parts = [el("h2", {}, "Results")];
    if (mine.length || lib.length) parts.push(group(...mine.map(n => exerciseItem(n)), ...lib.map(([n, g]) => exerciseItem(n, g))));
    else parts.push(el("p", { class: "soft small", style: "margin:0 4px 12px" }, `No exercise called “${q}” yet.`));
    const known = Logic.findByName(data, q) || Object.values(LIBRARY).flat().some(n => n.toLowerCase() === q.toLowerCase());
    if (!known) parts.push(el("div", { style: "margin-top:12px" }, button(`Add “${q.slice(0, 60)}” as a new exercise`, () => {
      const err = Logic.nameError(data, q);
      if (err) { message = err; return draw(); }
      open(q);
    }, "ghost")));
    return parts;
  }
  const parts = [];
  parts.push(...weekView());
  parts.push(el("h2", {}, "Browse"), group(...Object.entries(LIBRARY).flatMap(([g, names]) => {
    const isOpen = openGroup === g;
    const head = el("button", { type: "button", class: "item", ariaExpanded: String(isOpen),
      onclick: () => { openGroup = isOpen ? null : g; addingIn = null; document.getElementById("results").replaceChildren(...results()); } },
      el("span", { class: "badge" }, g[0]), el("span", { class: "grow" }, el("b", {}, g)),
      el("span", { class: "count" }, String(Logic.namesIn(data, LIBRARY, g).length)), icon("chevron"));
    return isOpen ? [head, el("div", { class: "inner" }, ...Logic.namesIn(data, LIBRARY, g).map(n => exerciseItem(n)), addRow(g))] : [head];
  })));
  return parts;
}

// Last row of an open category: a button, or a box to type a new exercise name.
function addRow(g) {
  const refresh = () => document.getElementById("results").replaceChildren(...results());
  if (addingIn !== g)
    return el("button", { type: "button", class: "item add", onclick: () => { addingIn = g; refresh(); document.getElementById("add-name").focus(); } },
      el("span", { class: "grow" }, `+ Add exercise to ${g}`));
  const input = el("input", { id: "add-name", maxLength: 60, autocomplete: "off", placeholder: "Exercise name", ariaLabel: `New ${g} exercise` });
  const err = el("p", { class: "error", role: "alert" });
  return el("form", { class: "add-form", onsubmit: e => {
    e.preventDefault();
    const name = input.value.trim();
    const problem = Logic.nameError(data, name);
    if (problem) { err.textContent = problem; return; }
    addingIn = null;
    open(name, g);
  } }, el("div", { class: "row" }, input, el("button", { class: "main small-btn" }, "Add")),
    button("Cancel", () => { addingIn = null; refresh(); }, "link"), err);
}

function home() {
  const list = el("div", { id: "results" }, ...results());
  const search = el("input", { type: "search", id: "search", value: query, placeholder: "Search all exercises",
    autocomplete: "off", enterKeyHint: "search", ariaLabel: "Search all exercises",
    oninput: e => { query = e.target.value; list.replaceChildren(...results()); } });
  return [
    el("div", { class: "top" }, el("p", { class: "eyebrow", style: "margin:0" }, "Gym Tracker"),
      el("button", { type: "button", class: "icon-btn", ariaLabel: "Settings", onclick: () => go({ name: "settings" }) }, icon("gear"))),
    el("h1", {}, "Exercises"),
    el("form", { class: "search", role: "search", onsubmit: e => { e.preventDefault(); search.blur(); } },
      el("label", {}, icon("search"), search)),
    note(),
    list,
  ];
}

// ---------- Settings: look and backup ----------
function settings() {
  return [
    backTo("Exercises", { name: "home" }),
    el("h1", {}, "Settings"),
    el("h2", {}, "Look"),
    el("div", { class: "seg", role: "group", ariaLabel: "Look" }, ...[["light", "Light"], ["dark", "Dark"], ["auto", "iPhone"]].map(([value, text]) =>
      el("button", { type: "button", ariaPressed: String(Theme.get() === value),
        onclick: () => { Theme.set(value); draw(); } }, text))),
    el("p", { class: "soft small", style: "margin:8px 4px 0" }, "“iPhone” matches your phone’s setting."),
    el("h2", {}, "Backup"),
    el("p", { class: "soft small", style: "margin:0 4px 12px" }, "Your workouts are stored only on this device. Save a copy about once a week."),
    el("div", { class: "row" },
      button("Save backup", saveBackup, "ghost"),
      button("Restore", () => document.getElementById("file").click(), "ghost")),
    note(),
    offlineReady ? el("p", { class: "status" }, el("span", { class: "dot" }), "Ready to use without internet") : null,
    el("p", { class: "soft small", style: "margin:24px 4px 0" }, `Version ${APP_VERSION}`),
  ];
}

// ---------- One exercise: last time, PR and today's sets ----------
function stepper(id, label, value, step, min, inputMode) {
  const input = el("input", { id, inputMode, autocomplete: "off", value, ariaLabel: label });
  const bump = d => {
    const v = parseFloat(String(input.value).replace(",", "."));
    input.value = String(Math.max(min, Math.round(((Number.isFinite(v) ? v : 0) + d) * 10) / 10));
  };
  return [input, el("div", { class: "stepper" }, el("span", { class: "label" }, label),
    el("button", { type: "button", class: "step", ariaLabel: `Less ${label.toLowerCase()}`, onclick: () => bump(-step) }, "−"),
    input,
    el("button", { type: "button", class: "step", ariaLabel: `More ${label.toLowerCase()}`, onclick: () => bump(step) }, "+"))];
}

// Press and hold a row for half a second, then drag it. A quick swipe still scrolls.
function draggable(list, onMove) {
  const HOLD = 500, SLOP = 8;
  let timer = null, drag = null, startY = 0, lastTouch = 0;
  const rows = () => [...list.children];
  const begin = (row, y) => {
    startY = y;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const items = rows();
      const from = items.indexOf(row);
      const tops = items.map(r => r.getBoundingClientRect().top);
      const step = items.length > 1 ? tops[1] - tops[0] : row.getBoundingClientRect().height;
      drag = { row, items, from, to: from, step };
      row.classList.add("lifted");
      list.classList.add("dragging");
      if (navigator.vibrate) navigator.vibrate(15);
    }, HOLD);
  };
  // Returns true while a drag is happening, so the page doesn't scroll.
  const moveTo = y => {
    if (timer && Math.abs(y - startY) > SLOP) { clearTimeout(timer); timer = null; }
    if (!drag) return false;
    const { row, items, from, step } = drag;
    const last = items.length - 1;
    const dy = Math.max(-from * step - step / 2, Math.min((last - from) * step + step / 2, y - startY));
    row.style.transform = `translateY(${dy}px)`;
    const to = Math.max(0, Math.min(last, from + Math.round(dy / step)));
    drag.to = to;
    items.forEach((r, i) => {
      if (r === row) return;
      const shift = from < to && i > from && i <= to ? -step : from > to && i >= to && i < from ? step : 0;
      r.style.transform = shift ? `translateY(${shift}px)` : "";
    });
    return true;
  };
  const finish = () => {
    clearTimeout(timer); timer = null;
    if (!drag) return;
    const { from, to, row, items } = drag;
    drag = null;
    items.forEach(r => { r.style.transform = ""; });
    row.classList.remove("lifted");
    list.classList.remove("dragging");
    if (from !== to) onMove(from, to);
  };
  const startOn = e => { if (!list.classList.contains("editing")) return null; const row = e.target.closest(".item"); return row && !e.target.closest("button") ? row : null; };
  list.addEventListener("touchstart", e => { lastTouch = Date.now(); const row = startOn(e); if (row && e.touches.length === 1) begin(row, e.touches[0].clientY); }, { passive: true });
  list.addEventListener("touchmove", e => { if (moveTo(e.touches[0].clientY)) e.preventDefault(); }, { passive: false });
  list.addEventListener("touchend", finish);
  list.addEventListener("touchcancel", finish);
  list.addEventListener("contextmenu", e => e.preventDefault());
  // Mouse, for testing on a computer.
  list.addEventListener("mousedown", e => {
    if (Date.now() - lastTouch < 800 || e.button !== 0) return;
    const row = startOn(e); if (!row) return;
    begin(row, e.clientY);
    const mm = ev => moveTo(ev.clientY);
    const mu = () => { finish(); removeEventListener("mousemove", mm); removeEventListener("mouseup", mu); };
    addEventListener("mousemove", mm); addEventListener("mouseup", mu);
  });
  return list;
}

function exercise() {
  const ex = screen.id ? data.exercises.find(e => e.id === screen.id) : null;
  if (screen.id && !ex) { screen = { name: "home" }; return home(); }
  const title = ex ? ex.name : screen.draft;
  const group = ex ? ex.group : screen.group;
  const day = dayShown > Logic.dateKey() ? Logic.dateKey() : dayShown; // sets are logged on this day
  const isToday = day === Logic.dateKey();
  const dayName = isToday ? "Today" : `${longDay(day)}, ${niceDate(day)}`;
  const last = ex && Logic.lastTime(data, ex.id, day);
  const best = ex && Logic.pr(data, ex.id);
  const now = ex ? Logic.inOrder(data.sets.filter(s => s.exerciseId === ex.id && s.date === day)) : [];
  if (!now.length) editing = false;
  const lastWork = last && (last.sets.find(s => !s.warmup) || last.sets[0]);
  const hint = now[now.length - 1] || lastWork || { weight: "", reps: "" };
  const working = now.filter(s => !s.warmup).length;
  const [weight, weightRow] = stepper("weight", "Weight", hint.weight, 5, 0, "decimal");
  const [reps, repsRow] = stepper("reps", "Reps", hint.reps, 1, 1, "numeric");
  // The switch changes these in place, so the dot can slide smoothly.
  const eyebrow = el("p", { class: "eyebrow", style: "margin:0" });
  const logButton = el("button", { class: "main" });
  const showWarmup = sw => {
    if (sw) sw.ariaChecked = String(warmup);
    eyebrow.textContent = warmup ? "Warm-up · pounds" : `Set ${working + 1} · pounds`;
    logButton.className = warmup ? "main warm" : "main";
    logButton.textContent = (warmup ? "Log warm-up set" : "Log set") + (isToday ? "" : ` for ${longDay(day).slice(0, 3)}`);
  };
  showWarmup();
  const form = el("form", { class: "panel", noValidate: true, onsubmit: e => {
    e.preventDefault();
    const got = Logic.parseSet(weight.value, reps.value);
    message = got.error || "";
    let id = ex && ex.id;
    if (!message && change(d => {
      if (!id) { // first set of a new exercise: add the exercise too
        const same = Logic.findByName(d, title);
        id = same ? same.id : newId();
        if (!same) d.exercises.push(group ? { id, name: title, group } : { id, name: title });
      }
      d.sets.push({ id: newId(), exerciseId: id, date: day, at: Date.now(), weight: got.weight, reps: got.reps, ...(warmup ? { warmup: true } : {}) });
    })) { screen = { name: "exercise", id }; return draw(); }
    form.querySelector(".error").textContent = message;
  } }, el("div", { class: "panel-top" },
      eyebrow,
      el("button", { type: "button", class: "warm-switch", role: "switch", ariaChecked: String(warmup),
        onclick: e => { warmup = !warmup; showWarmup(e.currentTarget); } },
        el("span", {}, "Warm-up"), el("span", { class: "track" }, el("span", { class: "knob" })))),
    weightRow, repsRow, logButton, note());

  return [
    backTo("Exercises", { name: "home" }),
    el("h1", {}, title),
    isToday ? null : el("div", { class: "past-day" },
      el("span", {}, `Logging for ${longDay(day).slice(0, 3)}, ${niceDate(day)}`),
      button("Go to today", () => { dayShown = Logic.dateKey(); draw(); }, "link small-link")),
    el("div", { class: "hero" },
      el("p", { class: "eyebrow" }, last ? `Last time · ${niceDate(last.date)}` : "Last time"),
      ...(last ? Logic.labels(last.sets).map((label, i) => el("div", { class: "line" },
          label === "W" ? el("span", { class: "n warm-text" }, "Warm-up") : el("span", { class: "n" }, `Set ${label}`), setView(last.sets[i])))
        : [el("p", { class: "empty" }, "Nothing logged yet. Your first sets will show here next time.")])),
    el("div", { class: "pr" }, el("span", {}, el("span", { class: "chip" }, "PR"),
      el("span", { class: "soft small" }, best ? niceDate(best.date) : "Best ever")),
      best ? setView(best) : el("span", { class: "soft" }, "—")),
    now.length ? el("div", { class: "section-head" }, el("h2", {}, dayName),
      button(editing ? "Done" : "Edit", () => { editing = !editing; draw(); }, "link edit")) : null,
    now.length ? draggable(el("div", { class: editing ? "group logged editing" : "group logged" }, ...Logic.labels(now).map((label, i) => { const s = now[i];
      const name = label === "W" ? "warm-up set" : `set ${label}`;
      return el("div", { class: s.id === movedId ? "item moved" : "item" },
      editing ? el("span", { class: "grip", ariaHidden: "true" }, icon("grip")) : null,
      el("span", { class: label === "W" ? "badge warm" : "badge", ariaLabel: label === "W" ? "Warm-up" : `Set ${label}` }, label),
      el("span", { class: "grow" }, el("b", {}, setText(s))),
      editing ? el("button", { type: "button", class: "del", ariaLabel: `Delete ${name}`,
        onclick: () => ask(`Delete ${name} (${setText(s)})?`, "Delete", () => {
          message = "";
          change(d => { d.sets = d.sets.filter(x => x.id !== s.id); });
          draw();
        }) }, icon("trash")) : null); })), (from, to) => {
      const times = Logic.moveSet(now, from, to);
      movedId = now[from].id;
      if (change(d => { for (const x of d.sets) if (times[x.id] !== undefined) x.at = times[x.id]; })) draw();
      movedId = null;
      // Fade the highlight out after a moment.
      setTimeout(() => document.querySelector(".item.moved")?.classList.remove("moved"), 400);
    }) : null,
    editing && now.length > 1 ? el("p", { class: "soft hint-line" }, "Hold a set, then drag it to a new spot.") : null,
    form,
    ex ? el("div", { class: "links" },
      button("Rename", () => go({ name: "rename", id: ex.id }), "link"),
      button("Delete exercise", () => {
        const count = data.sets.filter(s => s.exerciseId === ex.id).length;
        ask(`Delete ${ex.name} and its ${count} logged ${count === 1 ? "set" : "sets"}? This cannot be undone.`, "Delete", () => {
          message = "";
          if (change(d => {
            d.exercises = d.exercises.filter(x => x.id !== ex.id);
            d.sets = d.sets.filter(x => x.exerciseId !== ex.id);
          })) go({ name: "home" }); else draw();
        });
      }, "link danger")) : null,
  ];
}

function rename() {
  const ex = data.exercises.find(e => e.id === screen.id);
  if (!ex) { screen = { name: "home" }; return home(); }
  const back = { name: "exercise", id: ex.id };
  const input = el("input", { id: "name", maxLength: 60, autocomplete: "off", value: ex.name });
  const form = el("form", { onsubmit: e => {
    e.preventDefault();
    const name = input.value.trim();
    message = Logic.nameError(data, name, ex.id);
    if (!message && change(d => { d.exercises.find(x => x.id === ex.id).name = name; })) return go(back);
    form.querySelector(".error").textContent = message;
  } }, el("label", { class: "field", htmlFor: "name" }, "Exercise name"), input,
    el("div", { style: "margin-top:12px" }, el("button", { class: "main" }, "Save name")), note());
  return [backTo("Cancel", back), el("h1", {}, "Rename"), form];
}

// Shown if saved data cannot be read. Nothing is overwritten unless a backup is restored.
function broken() {
  return [el("h1", {}, "Gym Tracker"),
    el("p", {}, "Your saved workouts could not be read. They have not been changed. You can restore a backup."),
    button("Restore a backup", () => document.getElementById("file").click(), "main"), note()];
}

function draw() {
  const views = { home, exercise, rename, settings };
  const parts = (data ? views[screen.name] : broken)();
  app.replaceChildren(...parts.filter(p => p !== null));
}

// ---------- Backup ----------
async function saveBackup() {
  const file = new File([JSON.stringify(data, null, 2)], `gym-tracker-${Logic.dateKey()}.json`, { type: "application/json" });
  // On a phone, use the share sheet so the file can go to Files.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(file);
  el("a", { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

document.getElementById("file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let restored;
  try { restored = Logic.parseData(await file.text()); }
  catch { message = "That file is not a Gym Tracker backup. Nothing was changed."; return draw(); }
  ask(`Replace everything in this app with the backup? It has ${restored.exercises.length} exercises and ${restored.sets.length} sets. This cannot be undone.`,
    "Replace", () => {
      try {
        localStorage.setItem(KEY, JSON.stringify(restored));
        data = restored;
        screen = { name: "settings" };
        message = "Backup restored.";
      } catch { message = "The backup could not be saved. Nothing was changed."; }
      draw();
    });
};

// ---------- Start ----------
// Push/pull/legs data is copied aside once, then saved in the new form.
function refresh() {
  try {
    const text = localStorage.getItem(KEY);
    data = load();
    if (text !== null && JSON.parse(text).version === 1) {
      if (localStorage.getItem(BEFORE_V2) === null) localStorage.setItem(BEFORE_V2, text);
      localStorage.setItem(KEY, JSON.stringify(data));
    }
  } catch { data = null; }
}
window.addEventListener("storage", () => { refresh(); draw(); });
// Update the date if the app was left open overnight, without clearing what is being typed.
let shownDate = Logic.dateKey();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Logic.dateKey() !== shownDate) {
    if (dayShown === shownDate) dayShown = Logic.dateKey(); // was on today, so move to the new today
    shownDate = Logic.dateKey(); refresh(); draw();
  }
});
refresh();
draw();

// Make room for the clock, battery and Dynamic Island. If the phone reports no room
// but the app is running from the Home Screen, use a typical iPhone height instead.
(() => {
  const probe = el("div", { style: "position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden" });
  document.body.append(probe);
  const reported = probe.getBoundingClientRect().height;
  probe.remove();
  if (reported === 0 && navigator.standalone === true)
    document.documentElement.style.setProperty("--top", (screen.height >= 812 ? 50 : 20) + "px");
})();

// Swipe right from the left edge to go back, like in iPhone apps.
// Works on any screen with a back button (or Cancel), by pressing that button.
(() => {
  const EDGE = 30;   // the swipe must start this close to the left edge
  const FAR = 90;    // drag at least this far to go back
  const page = document.getElementById("app");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let startX = 0, startY = 0, mode = "off"; // "off", "maybe" or "swipe"
  const backButton = () => page.querySelector(".back");
  const slide = (x, animate) => {
    page.style.transition = animate && !calm.matches ? "transform .2s ease-out" : "none";
    page.style.transform = x ? `translateX(${x}px)` : "";
  };
  addEventListener("touchstart", e => {
    const t = e.touches[0];
    mode = e.touches.length === 1 && t.clientX <= EDGE && backButton() && !document.getElementById("dialog").open ? "maybe" : "off";
    startX = t.clientX; startY = t.clientY;
  }, { passive: true });
  addEventListener("touchmove", e => {
    if (mode === "off") return;
    // A set being dragged in Edit mode wins over the swipe.
    if (e.defaultPrevented) { if (mode === "swipe") slide(0, true); mode = "off"; return; }
    const dx = e.touches[0].clientX - startX, dy = e.touches[0].clientY - startY;
    if (mode === "maybe") {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      mode = dx > Math.abs(dy) ? "swipe" : "off"; // mostly sideways, or it's a scroll
      if (mode === "off") return;
      page.classList.add("swiping");
    }
    e.preventDefault(); // don't scroll while swiping
    slide(Math.max(0, dx), false);
  }, { passive: false });
  const finish = e => {
    if (mode !== "swipe") { mode = "off"; return; }
    mode = "off";
    const dx = e.changedTouches[0].clientX - startX;
    const done = () => { page.classList.remove("swiping"); slide(0, false); };
    if (dx < FAR) { slide(0, true); setTimeout(done, 200); return; }
    slide(innerWidth, true);
    setTimeout(() => { const b = backButton(); done(); if (b) b.click(); }, calm.matches ? 0 : 200);
  };
  addEventListener("touchend", finish);
  addEventListener("touchcancel", e => { if (mode === "swipe") slide(0, true); mode = "off"; setTimeout(() => page.classList.remove("swiping"), 200); });
})();

// Ask the browser to keep this data when it is short of space. It may say no.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// Keep a copy of the app for use without internet (see sw.js).
// Off on localhost unless the address ends in ?offline, so edits show right away.
if ("serviceWorker" in navigator && isSecureContext &&
    (location.hostname !== "localhost" || location.search === "?offline")) {
  navigator.serviceWorker.register("sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(() => { offlineReady = true; if (screen.name === "settings" && !document.getElementById("dialog").open) draw(); })
    .catch(() => {});
}
