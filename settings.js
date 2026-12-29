(() => {
  "use strict";

  const SETTINGS_KEY = "daftarDeskSettings";

  const defaults = {
    language: "ar",
    theme: "navy"
  };

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      return {
        language: saved.language === "en" ? "en" : "ar",
        theme: ["navy", "dark", "light"].includes(saved.theme) ? saved.theme : "navy"
      };
    } catch {
      return { ...defaults };
    }
  }

  let settings = loadSettings();

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.warn("تعذر حفظ إعدادات المظهر واللغة:", error);
    }
  }

  function addSettingsControls() {
    if (document.getElementById("daftarSettings")) return;

    const topbar = document.querySelector(".topbar");
    if (!topbar) return;

    const controls = document.createElement("div");
    controls.id = "daftarSettings";
    controls.className = "settings-controls";

    controls.innerHTML = `
      <select id="daftarLanguage" aria-label="Language">
        <option value="ar">العربية</option>
        <option value="en">English</option>
      </select>
      <select id="daftarTheme" aria-label="Theme">
        <option value="navy">كحلي</option>
        <option value="dark">داكن</option>
        <option value="light">فاتح</option>
      </select>
    `;

    topbar.appendChild(controls);

    const languageSelect = controls.querySelector("#daftarLanguage");
    const themeSelect = controls.querySelector("#daftarTheme");

    languageSelect.value = settings.language;
    themeSelect.value = settings.theme;

    languageSelect.addEventListener("change", () => {
      settings.language = languageSelect.value === "en" ? "en" : "ar";
      saveSettings();
      applySettings();
    });

    themeSelect.addEventListener("change", () => {
      settings.theme = ["navy", "dark", "light"].includes(themeSelect.value) ? themeSelect.value : "navy";
      saveSettings();
      applySettings();
    });
  }

  function applySettings() {
    document.documentElement.lang = settings.language;
    document.documentElement.dir = settings.language === "ar" ? "rtl" : "ltr";
    document.body.dataset.theme = settings.theme;
  }

  function init() {
    addSettingsControls();
    applySettings();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();