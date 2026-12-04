// The rules of the app: last time, PRs, search, and reading saved data.
// Nothing here touches the screen, so tests.html can check it directly.
const GROUPS = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core"];

const Logic = (() => {
  const emptyData = () => ({ version: 2, exercises: [], sets: [] });

  // Local date as YYYY-MM-DD, so an evening workout is not saved as tomorrow.
  function dateKey(d = new Date()) {
    const two = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }

  const setsFor = (data, exerciseId) => data.sets.filter(s => s.exerciseId === exerciseId);
  const key = name => name.trim().toLowerCase().replace(/\s+/g, " ");

  // Every set from the most recent date before today.
  function lastTime(data, exerciseId, today) {
    const older = setsFor(data, exerciseId).filter(s => s.date < today);
    if (!older.length) return null;
    const date = older.reduce((m, s) => (s.date > m ? s.date : m), "");
    return { date, sets: inOrder(older.filter(s => s.date === date)) };
  }

  // Dates as YYYY-MM-DD keys. Weeks run Monday to Sunday.
  function addDays(key, n) {
    const [y, m, d] = key.split("-").map(Number);
    return dateKey(new Date(y, m - 1, d + n));
  }
  function weekDays(key) {
    const [y, m, d] = key.split("-").map(Number);
    const back = (new Date(y, m - 1, d).getDay() + 6) % 7; // days since Monday
    return Array.from({ length: 7 }, (_, i) => addDays(key, i - back));
  }

  // Exercises logged on one date, in the order you started them, each with its sets.
  function exercisesOn(data, date) {
    const sets = data.sets.filter(s => s.date === date);
    return data.exercises
      .map(e => ({ exercise: e, sets: inOrder(sets.filter(s => s.exerciseId === e.id)) }))
      .filter(x => x.sets.length)
      .sort((a, b) => a.sets[0].at - b.sets[0].at);
  }

  // Sets in the order they were done. "at" is the time logged; moving a set changes it.
  const inOrder = sets => [...sets].sort((a, b) => a.at - b.at);

  // Moves one set from position "from" to position "to" in an ordered list.
  // Returns the new "at" for every set, keeping the same times but in the new order.
  function moveSet(sets, from, to) {
    const ordered = inOrder(sets);
    const times = ordered.map(s => s.at);
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    const result = {};
    let prev = -Infinity;
    ordered.forEach((s, i) => { prev = Math.max(times[i], prev + 1); result[s.id] = prev; });
    return result;
  }

  // Heaviest working set (warm-ups don't count). If weights tie, more reps wins.
  function pr(data, exerciseId) {
    return setsFor(data, exerciseId).filter(s => !s.warmup).reduce((best, s) =>
      !best || s.weight > best.weight || (s.weight === best.weight && s.reps > best.reps)
        ? s : best, null);
  }

  // Your exercises, most recently done first, then the rest A to Z.
  function byRecent(data) {
    const latest = {};
    for (const s of data.sets) if (!latest[s.exerciseId] || s.at > latest[s.exerciseId]) latest[s.exerciseId] = s.at;
    return [...data.exercises].sort((a, b) =>
      (latest[b.id] || 0) - (latest[a.id] || 0) || a.name.localeCompare(b.name));
  }

  // True when every word typed appears in the name, in any order.
  // Hyphens count as spaces, so "pull up" finds "Pull-up".
  function matches(name, query) {
    const clean = t => t.toLowerCase().replace(/[-–]/g, " ");
    const words = clean(query).split(/\s+/).filter(Boolean);
    const n = clean(name);
    return words.every(w => n.includes(w));
  }

  // Returns { weight, reps } or { error }.
  function parseSet(weightText, repsText) {
    const w = String(weightText).trim().replace(",", ".");
    const r = String(repsText).trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(w) || Number(w) > 2000)
      return { error: "Enter a weight from 0 to 2000 pounds. Use 0 for body weight." };
    if (!/^\d+$/.test(r) || Number(r) < 1 || Number(r) > 1000)
      return { error: "Enter reps as a whole number from 1 to 1000." };
    return { weight: Number(w), reps: Number(r) };
  }

  // Returns an error message, or "" when the name is fine.
  function nameError(data, name, ignoreId) {
    if (!name.trim()) return "Enter a name.";
    if (name.trim().length > 60) return "Use 60 characters or fewer.";
    if (data.exercises.some(e => e.id !== ignoreId && key(e.name) === key(name)))
      return "You already have an exercise with that name.";
    return "";
  }

  // Labels for a list of sets: "W" for warm-ups, 1, 2, 3 for working sets.
  function labels(sets) {
    let n = 0;
    return sets.map(s => (s.warmup ? "W" : String(++n)));
  }

  // Exercise names for one category: the built-in ones, then your own in that category.
  function namesIn(data, library, group) {
    const builtIn = library[group] || [];
    const seen = new Set(builtIn.map(key));
    const own = data.exercises.filter(e => e.group === group && !seen.has(key(e.name))).map(e => e.name)
      .sort((a, b) => a.localeCompare(b));
    return [...builtIn, ...own];
  }

  const findByName = (data, name) => data.exercises.find(e => key(e.name) === key(name)) || null;

  // Reads saved data or a backup, from this version or the push/pull/legs one.
  // Throws if anything is not as expected.
  function parseData(text) {
    const d = JSON.parse(text);
    if (!d || (d.version !== 1 && d.version !== 2) || !Array.isArray(d.exercises) || !Array.isArray(d.sets))
      throw new Error("Not a Gym Tracker backup");
    const ids = new Set();
    for (const e of d.exercises) {
      if (!e || typeof e.id !== "string" || typeof e.name !== "string" || !e.name.trim() || ids.has(e.id) ||
          (d.version === 1 && !["push", "pull", "legs"].includes(e.day)) ||
          (e.group !== undefined && !GROUPS.includes(e.group))) throw new Error("Bad exercise");
      ids.add(e.id);
    }
    const setIds = new Set();
    for (const s of d.sets) {
      if (!s || typeof s.id !== "string" || setIds.has(s.id) || !ids.has(s.exerciseId) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || !Number.isFinite(s.at) ||
          !Number.isFinite(s.weight) || s.weight < 0 || !Number.isInteger(s.reps) || s.reps < 1 ||
          (s.warmup !== undefined && typeof s.warmup !== "boolean"))
        throw new Error("Bad set");
      setIds.add(s.id);
    }
    // Older data had days. Exercises with the same name on two days become one.
    const keep = {}, moveTo = {}, exercises = [];
    for (const e of d.exercises) {
      const k = key(e.name);
      if (keep[k]) { moveTo[e.id] = keep[k]; continue; }
      keep[k] = e.id; moveTo[e.id] = e.id;
      exercises.push(e.group ? { id: e.id, name: e.name.trim(), group: e.group } : { id: e.id, name: e.name.trim() });
    }
    const sets = d.sets.map(s => ({ id: s.id, exerciseId: moveTo[s.exerciseId], date: s.date, at: s.at, weight: s.weight, reps: s.reps, ...(s.warmup ? { warmup: true } : {}) }));
    return { version: 2, exercises, sets };
  }

  return { emptyData, dateKey, addDays, weekDays, exercisesOn, lastTime, pr, labels, inOrder, moveSet, namesIn, byRecent, matches, parseSet, nameError, findByName, parseData };
})();
