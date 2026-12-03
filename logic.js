// The rules of the app: routine order, last time, PRs and backups.
// Nothing here touches the screen, so tests.html can check it directly.
const Logic = (() => {
  const DAYS = ["push", "pull", "legs"];

  const emptyData = () => ({ version: 1, exercises: [], sets: [] });

  // Local date as YYYY-MM-DD, so an evening workout is not saved as tomorrow.
  function dateKey(d = new Date()) {
    const two = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }

  const setsFor = (data, exerciseId) => data.sets.filter(s => s.exerciseId === exerciseId);

  // Today's workout if one has begun, otherwise the next one in order.
  function suggestion(data, today) {
    if (!data.sets.length) return { day: "push", inProgress: false };
    const latest = data.sets.reduce((a, b) =>
      b.date > a.date || (b.date === a.date && b.at >= a.at) ? b : a);
    if (latest.date === today) return { day: latest.day, inProgress: true };
    return { day: DAYS[(DAYS.indexOf(latest.day) + 1) % 3], inProgress: false };
  }

  // Every set from the most recent date before today.
  function lastTime(data, exerciseId, today) {
    const older = setsFor(data, exerciseId).filter(s => s.date < today);
    if (!older.length) return null;
    const date = older.reduce((m, s) => (s.date > m ? s.date : m), "");
    return { date, sets: older.filter(s => s.date === date) };
  }

  // Heaviest weight. If weights tie, more reps wins.
  function pr(data, exerciseId) {
    return setsFor(data, exerciseId).reduce((best, s) =>
      !best || s.weight > best.weight || (s.weight === best.weight && s.reps > best.reps)
        ? s : best, null);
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
  function nameError(data, day, name, ignoreId) {
    const n = name.trim().toLowerCase();
    if (!n) return "Enter a name.";
    if (data.exercises.some(e => e.id !== ignoreId && e.day === day && e.name.toLowerCase() === n))
      return "That exercise is already on this day.";
    return "";
  }

  // Reads saved data or a backup. Throws if anything is not as expected.
  function parseData(text) {
    const d = JSON.parse(text);
    if (!d || d.version !== 1 || !Array.isArray(d.exercises) || !Array.isArray(d.sets))
      throw new Error("Not a Gym Tracker backup");
    const ids = new Set();
    for (const e of d.exercises) {
      if (!e || typeof e.id !== "string" || typeof e.name !== "string" || !e.name.trim() ||
          !DAYS.includes(e.day) || ids.has(e.id)) throw new Error("Bad exercise");
      ids.add(e.id);
    }
    const setIds = new Set();
    for (const s of d.sets) {
      if (!s || typeof s.id !== "string" || setIds.has(s.id) || !ids.has(s.exerciseId) ||
          !DAYS.includes(s.day) || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || !Number.isFinite(s.at) ||
          !Number.isFinite(s.weight) || s.weight < 0 || !Number.isInteger(s.reps) || s.reps < 1)
        throw new Error("Bad set");
      setIds.add(s.id);
    }
    return d;
  }

  return { DAYS, emptyData, dateKey, suggestion, lastTime, pr, parseSet, nameError, parseData };
})();
