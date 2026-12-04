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

// Opens a saved exercise, or a new one that is saved with its first set.
function open(name) {
  const saved = Logic.findByName(data, name);
  go(saved ? { name: "exercise", id: saved.id } : { name: "exercise", draft: name.trim() });
}

// ---------- Home: your exercises, search and the full list ----------
function exerciseRow(e) {
  const last = Logic.lastTime(data, e.id, Logic.dateKey());
  const count = data.sets.filter(s => s.exerciseId === e.id && s.date === Logic.dateKey()).length;
  const line = [last ? `Last: ${last.sets.map(setText).join(", ")}` : "No earlier workout",
    count ? `${count} ${count === 1 ? "set" : "sets"} today` : ""].filter(Boolean).join(" · ");
  return el("button", { type: "button", class: "card", onclick: () => go({ name: "exercise", id: e.id }) },
    el("b", {}, e.name), el("div", { class: "soft small" }, line));
}
const pickRow = name => el("button", { type: "button", class: "pick", onclick: () => open(name) }, name);

function results() {
  const q = query.trim();
  const mine = Logic.byRecent(data).filter(e => !q || Logic.matches(e.name, q));
  const have = new Set(data.exercises.map(e => e.name.toLowerCase()));
  const parts = [];
  if (mine.length) parts.push(el("h2", {}, "Your exercises"), ...mine.map(exerciseRow));
  else if (!q) parts.push(el("p", { class: "soft" }, "Pick an exercise below or search for one. It’s added to your list when you log a set."));
  for (const [group, names] of Object.entries(LIBRARY)) {
    const left = names.filter(n => !have.has(n.toLowerCase()) && (!q || Logic.matches(n, q)));
    if (left.length) parts.push(el("h2", {}, group), el("div", { class: "picks" }, ...left.map(pickRow)));
  }
  if (q && !Logic.findByName(data, q) && !Object.values(LIBRARY).flat().some(n => n.toLowerCase() === q.toLowerCase())) {
    if (!mine.length && parts.length === 0) parts.push(el("p", { class: "soft" }, `No exercise called “${q}” yet.`));
    parts.push(button(`Add “${q.slice(0, 60)}” as a new exercise`, () => {
      const err = Logic.nameError(data, q);
      if (err) { message = err; return draw(); }
      open(q);
    }, "main"));
  }
  return parts;
}

function home() {
  const list = el("div", { id: "results" }, ...results());
  const search = el("input", { type: "search", id: "search", value: query, placeholder: "Search exercises",
    autocomplete: "off", enterKeyHint: "search", ariaLabel: "Search exercises",
    oninput: e => { query = e.target.value; list.replaceChildren(...results()); } });
  return [
    el("h1", {}, "Gym Tracker"),
    el("form", { role: "search", onsubmit: e => { e.preventDefault(); search.blur(); } }, search),
    note(),
    list,
    el("h2", { class: "settings" }, "Look"),
    el("div", { class: "row" }, ...[["light", "Light"], ["dark", "Dark"], ["auto", "iPhone"]].map(([value, text]) =>
      el("button", { type: "button", ariaPressed: String(Theme.get() === value),
        onclick: () => { Theme.set(value); draw(); } }, text))),
    el("p", { class: "soft small hint" }, "“iPhone” matches your phone’s setting."),
    el("h2", {}, "Backup"),
    el("p", { class: "soft small" }, "Your workouts are stored only in this browser. Save a copy now and then."),
    el("div", { class: "row" },
      button("Save backup", saveBackup),
      button("Restore", () => document.getElementById("file").click())),
    offlineReady ? el("p", { class: "soft small hint" }, "Ready to use without internet.") : null,
  ];
}

// ---------- One exercise: last time, PR and today's sets ----------
function exercise() {
  const ex = screen.id ? data.exercises.find(e => e.id === screen.id) : null;
  if (screen.id && !ex) { screen = { name: "home" }; return home(); }
  const title = ex ? ex.name : screen.draft;
  const today = Logic.dateKey();
  const last = ex && Logic.lastTime(data, ex.id, today);
  const best = ex && Logic.pr(data, ex.id);
  const now = ex ? data.sets.filter(s => s.exerciseId === ex.id && s.date === today) : [];
  const hint = now[now.length - 1] || (last && last.sets[0]) || { weight: "", reps: "" };
  const weight = el("input", { id: "weight", inputMode: "decimal", autocomplete: "off", value: hint.weight });
  const reps = el("input", { id: "reps", inputMode: "numeric", autocomplete: "off", value: hint.reps });
  const form = el("form", { noValidate: true, onsubmit: e => {
    e.preventDefault();
    const got = Logic.parseSet(weight.value, reps.value);
    message = got.error || "";
    let id = ex && ex.id;
    if (!message && change(d => {
      if (!id) { // first set of a new exercise: add the exercise too
        const same = Logic.findByName(d, title);
        id = same ? same.id : newId();
        if (!same) d.exercises.push({ id, name: title });
      }
      d.sets.push({ id: newId(), exerciseId: id, date: Logic.dateKey(), at: Date.now(), weight: got.weight, reps: got.reps });
    })) { screen = { name: "exercise", id }; return draw(); }
    form.querySelector(".error").textContent = message;
  } }, el("div", { class: "row" },
      el("div", {}, el("label", { htmlFor: "weight" }, "Weight (lb)"), weight),
      el("div", {}, el("label", { htmlFor: "reps" }, "Reps"), reps)),
    el("button", { class: "main" }, "Add set"), note());

  return [
    button("‹ Exercises", () => go({ name: "home" }), "link"),
    el("h1", {}, title),
    el("div", { class: "card hero" },
      el("p", { class: "soft" }, last ? `Last time · ${niceDate(last.date)}` : "Last time"),
      ...(last ? last.sets.map((s, i) => el("div", { class: "big" }, `Set ${i + 1}: ${setText(s)}`)) : [el("div", {}, "Nothing logged yet")])),
    el("div", { class: "card" },
      el("p", { class: "soft" }, best ? `PR · ${niceDate(best.date)}` : "PR"),
      el("div", { class: "pr" }, best ? setText(best) : "Nothing logged yet")),
    el("h2", {}, "Today"),
    ...now.map((s, i) => el("div", { class: "set" }, el("span", {}, `Set ${i + 1}: ${setText(s)}`),
      el("button", { type: "button", class: "link danger", ariaLabel: `Delete set ${i + 1}`,
        onclick: () => ask(`Delete set ${i + 1} (${setText(s)})?`, "Delete", () => {
          message = "";
          change(d => { d.sets = d.sets.filter(x => x.id !== s.id); });
          draw();
        }) }, "Delete"))),
    form,
    ex ? el("div", { class: "row" },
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
  } }, el("label", { htmlFor: "name" }, "Exercise name"), input, el("button", { class: "main" }, "Save name"), note());
  return [button("‹ Cancel", () => go(back), "link"), el("h1", {}, "Rename"), form];
}

// Shown if saved data cannot be read. Nothing is overwritten unless a backup is restored.
function broken() {
  return [el("h1", {}, "Gym Tracker"),
    el("p", {}, "Your saved workouts could not be read. They have not been changed. You can restore a backup."),
    button("Restore a backup", () => document.getElementById("file").click(), "main"), note()];
}

function draw() {
  const views = { home, exercise, rename };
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
        screen = { name: "home" };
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
    .then(() => { offlineReady = true; if (screen.name === "home" && !document.getElementById("dialog").open && document.activeElement?.id !== "search") draw(); })
    .catch(() => {});
}
