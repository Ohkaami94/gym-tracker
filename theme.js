// Light or dark look. Loaded first so the page never flashes the wrong color.
// The choice is saved apart from workouts, so it is not part of a backup.
const Theme = (() => {
  const KEY = "gym-tracker-theme";
  const phone = matchMedia("(prefers-color-scheme: dark)");
  let choice = "auto";
  try { choice = localStorage.getItem(KEY) || "auto"; } catch {}
  if (!["auto", "light", "dark"].includes(choice)) choice = "auto";

  function apply() {
    const look = choice === "auto" ? (phone.matches ? "dark" : "light") : choice;
    document.documentElement.dataset.theme = look;
    document.querySelector("meta[name=theme-color]").content = look === "dark" ? "#14181f" : "#f2f5fa";
  }
  phone.addEventListener("change", apply);
  apply();
  return {
    get: () => choice,
    set(next) {
      choice = next;
      try { localStorage.setItem(KEY, next); } catch {}
      apply();
    },
  };
})();
