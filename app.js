// Draws the screens and saves workouts in this browser.
const KEY = "gym-tracker";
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
function go(next) { message = ""; screen = next; draw(); scrollTo(0, 0); }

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
let warmup = false;   // Warm-up toggle on the exercise screen

// Opens a saved exercise, or a new one that is saved with its first set.
function open(name, group) {
  const saved = Logic.findByName(data, name);
  warmup = false;
  go(saved ? { name: "exercise", id: saved.id } : { name: "exercise", draft: name.trim(), group });
}

// ---------- Home: recent exercises, categories and search ----------
function summary(name) {
  const ex = Logic.findByName(data, name);
  if (!ex) return "";
  const today = Logic.dateKey();
  const count = data.sets.filter(s => s.exerciseId === ex.id && s.date === today).length;
  const last = Logic.lastTime(data, ex.id, today);
  return [count ? `${count} ${count === 1 ? "set" : "sets"} today` : "",
    last && last.sets.some(s => !s.warmup) ? `Last: ${last.sets.filter(s => !s.warmup).map(setText).join(", ")}` : (count ? "" : "No earlier workout")].filter(Boolean).join(" · ");
}
function exerciseItem(name, tag = "") {
  const sub = summary(name);
  return el("button", { type: "button", class: "item", onclick: () => open(name) },
    el("span", { class: "grow" }, el("b", {}, name), sub ? el("span", { class: "sub" }, sub) : null),
    tag ? el("span", { class: "tag" }, tag) : null, icon("chevron"));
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
  const recent = Logic.byRecent(data);
  if (recent.length) parts.push(el("h2", {}, "Your exercises"), group(...recent.map(e => exerciseItem(e.name))));
  else parts.push(el("p", { class: "soft small", style: "margin:8px 4px 0" }, "Pick a category or search. An exercise joins your list when you log a set."));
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

const weightInput = () => document.getElementById("weight");
const repsInput = () => document.getElementById("reps");

function exercise() {
  const ex = screen.id ? data.exercises.find(e => e.id === screen.id) : null;
  if (screen.id && !ex) { screen = { name: "home" }; return home(); }
  const title = ex ? ex.name : screen.draft;
  const group = ex ? ex.group : screen.group;
  const today = Logic.dateKey();
  const last = ex && Logic.lastTime(data, ex.id, today);
  const best = ex && Logic.pr(data, ex.id);
  const now = ex ? data.sets.filter(s => s.exerciseId === ex.id && s.date === today) : [];
  const lastWork = last && (last.sets.find(s => !s.warmup) || last.sets[0]);
  const hint = now[now.length - 1] || lastWork || { weight: "", reps: "" };
  const working = now.filter(s => !s.warmup).length;
  const [weight, weightRow] = stepper("weight", "Weight", hint.weight, 5, 0, "decimal");
  const [reps, repsRow] = stepper("reps", "Reps", hint.reps, 1, 1, "numeric");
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
      d.sets.push({ id: newId(), exerciseId: id, date: Logic.dateKey(), at: Date.now(), weight: got.weight, reps: got.reps, ...(warmup ? { warmup: true } : {}) });
    })) { screen = { name: "exercise", id }; return draw(); }
    form.querySelector(".error").textContent = message;
  } }, el("div", { class: "panel-top" },
      el("p", { class: "eyebrow", style: "margin:0" }, warmup ? "Warm-up · pounds" : `Set ${working + 1} · pounds`),
      el("button", { type: "button", class: "warm-toggle", ariaPressed: String(warmup),
        onclick: () => { warmup = !warmup; const w = weight.value, r = reps.value; draw(); weightInput().value = w; repsInput().value = r; } },
        el("span", { class: "w" }, "W"), "Warm-up")),
    weightRow, repsRow,
    el("button", { class: warmup ? "main warm" : "main" }, warmup ? "Log warm-up set" : "Log set"), note());

  return [
    backTo("Exercises", { name: "home" }),
    el("h1", {}, title),
    el("div", { class: "hero" },
      el("p", { class: "eyebrow" }, last ? `Last time · ${niceDate(last.date)}` : "Last time"),
      ...(last ? Logic.labels(last.sets).map((label, i) => el("div", { class: "line" },
          label === "W" ? el("span", { class: "n warm-text" }, "Warm-up") : el("span", { class: "n" }, `Set ${label}`), setView(last.sets[i])))
        : [el("p", { class: "empty" }, "Nothing logged yet. Your first sets will show here next time.")])),
    el("div", { class: "pr" }, el("span", {}, el("span", { class: "chip" }, "PR"),
      el("span", { class: "soft small" }, best ? niceDate(best.date) : "Best ever")),
      best ? setView(best) : el("span", { class: "soft" }, "—")),
    now.length ? el("h2", {}, "Today") : null,
    now.length ? el("div", { class: "group logged" }, ...Logic.labels(now).map((label, i) => { const s = now[i];
      const name = label === "W" ? "warm-up set" : `set ${label}`;
      return el("div", { class: "item" },
      el("span", { class: label === "W" ? "badge warm" : "badge", ariaLabel: label === "W" ? "Warm-up" : `Set ${label}` }, label),
      el("span", { class: "grow" }, el("b", {}, setText(s))),
      el("button", { type: "button", class: "del", ariaLabel: `Delete ${name}`,
        onclick: () => ask(`Delete ${name} (${setText(s)})?`, "Delete", () => {
          message = "";
          change(d => { d.sets = d.sets.filter(x => x.id !== s.id); });
          draw();
        }) }, "Delete")); })) : null,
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
  if (!document.hidden && Logic.dateKey() !== shownDate) { shownDate = Logic.dateKey(); refresh(); draw(); }
});
refresh();
draw();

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
