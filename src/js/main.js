/* Bread Units & Carb Calculator - app logic (vanilla JS, zero dependencies, 100% offline).
   Bundled by gulp: foods.js + i18n.js + main.js -> build/js/scripts.min.js */
(function () {
  "use strict";

  var LANGS = ["uk", "en", "de", "pl", "es"];
  var FALLBACK_LANG = "en";
  var CATS = ["bakery", "cereals", "pasta", "veggies", "legumes", "fruits", "juices", "dairy", "nuts", "fastfood", "other"];
  var I18N = window.BUC_I18N || {};
  var BASE_FOODS = window.BUC_FOODS || [];
  var TABLE_STEP = 20;
  var STAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';

  var state = {
    lang: FALLBACK_LANG,
    theme: "light",
    norm: 12,
    mode: "food",
    view: "calculator",
    tableCat: "all",
    tableGi: "all",
    tableLimit: TABLE_STEP,
    favorites: [],
    recent: [],
    customFoods: [],
    meal: []
  };

  function $(s, c) { return (c || document).querySelector(s); }
  function $all(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function t(key, vars) {
    var d = I18N[state.lang] || I18N[FALLBACK_LANG] || {};
    var str = (key in d) ? d[key] : ((I18N[FALLBACK_LANG] && I18N[FALLBACK_LANG][key]) || key);
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        str = str.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
      });
    }
    return str;
  }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function readJSON(k, fallback) {
    try {
      var raw = localStorage.getItem(k);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch (e) { return fallback; }
  }
  function storeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function num(v) { return parseFloat(String(v == null ? "" : v).replace(",", ".")); }
  function fmt1(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  function round1(n) { return Math.round(n * 10) / 10; }

  /* ---------------- foods data helpers ---------------- */
  function allFoods() {
    return state.customFoods.concat(BASE_FOODS);
  }
  function getFood(id) {
    if (!id) return null;
    var list = allFoods();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }
  function foodName(f) {
    if (!f) return "";
    if (typeof f.name === "string") return f.name;
    return (f.name && (f.name[state.lang] || f.name.en || f.name.uk)) || f.id;
  }
  function foodUnit(f) {
    return (f && f.liquid) ? t("calc.unit.ml") : t("calc.unit.g");
  }
  function matchesQuery(f, q) {
    if (!q) return true;
    if (typeof f.name === "string") return f.name.toLowerCase().indexOf(q) > -1;
    return LANGS.some(function (l) {
      return (f.name[l] || "").toLowerCase().indexOf(q) > -1;
    });
  }
  function isFavorite(id) {
    return state.favorites.indexOf(id) > -1;
  }
  function toggleFavorite(id) {
    if (!id) return;
    var idx = state.favorites.indexOf(id);
    if (idx > -1) state.favorites.splice(idx, 1);
    else state.favorites.unshift(id);
    storeJSON("buc-favorites", state.favorites);
    updateCalcFavBtn();
    rebuildTable();
  }
  function addRecent(id) {
    if (!id) return;
    state.recent = [id].concat(state.recent.filter(function (x) { return x !== id; })).slice(0, 6);
    storeJSON("buc-recent", state.recent);
  }

  /* ---------------- GI & GL ---------------- */
  function giBand(gi) {
    if (gi == null || isNaN(gi)) return null;
    if (gi <= 55) return "low";
    if (gi <= 69) return "mid";
    return "high";
  }
  function glBand(gl) {
    if (gl == null || isNaN(gl)) return null;
    if (gl <= 10) return "low";
    if (gl <= 19) return "mid";
    return "high";
  }
  function giBadgeHtml(gi) {
    var band = giBand(gi);
    if (!band) return "";
    return '<span class="gi-badge gi-badge--' + band + '">' + t("calc.gi.short", { gi: gi }) + "</span>";
  }

  /* ---------------- toast ---------------- */
  var toastTimer = null;
  function showToast(msg, isWarn) {
    var el = $("#app-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("app-toast--warn", !!isWarn);
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, isWarn ? 2600 : 1900);
  }

  /* ---------------- i18n ---------------- */
  function langCode(lang) { return lang === "uk" ? "UA" : lang.toUpperCase(); }

  function detectLang() {
    var saved = read("buc-lang");
    if (saved && LANGS.indexOf(saved) > -1) return saved;
    var nav = ((navigator.language || navigator.userLanguage || "") + "").slice(0, 2).toLowerCase();
    return LANGS.indexOf(nav) > -1 ? nav : FALLBACK_LANG;
  }

  function setLang(lang) {
    if (LANGS.indexOf(lang) === -1 || lang === state.lang) return;
    state.lang = lang;
    store("buc-lang", lang);
    applyI18n();
  }

  function applyI18n() {
    document.documentElement.lang = state.lang;
    document.title = t("meta.title");

    $all("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    $all("[data-i18n-attr]").forEach(function (el) {
      el.getAttribute("data-i18n-attr").split(",").forEach(function (pair) {
        var p = pair.split(":");
        if (p.length === 2) el.setAttribute(p[0].trim(), t(p[1].trim()));
      });
    });

    updateLangSwitch();
    relabelTableFilters();

    // Refresh displayed food name if a food is currently selected
    var selectedFood = getFood(($("#calc-food-id") || {}).value);
    var foodInput = $("#calc-food-input");
    if (selectedFood && foodInput) {
      foodInput.value = foodName(selectedFood);
    }

    renderPortionChips(selectedFood);
    updateCalculation(false);
    rebuildTable();
    renderMeal();
  }

  /* ---------------- language switch ---------------- */
  function updateLangSwitch() {
    var wrap = $("#lang-switch");
    if (!wrap) return;
    var current = null;
    $all(".lang-switch__option", wrap).forEach(function (o) {
      var sel = o.getAttribute("data-lang") === state.lang;
      o.setAttribute("aria-selected", sel ? "true" : "false");
      if (sel) current = o;
    });
    if (!current) return;
    var flag = $("#lang-current-flag");
    var srcFlag = $(".lang-switch__flag", current);
    if (flag && srcFlag) flag.innerHTML = srcFlag.innerHTML;
    var code = $("#lang-current-code");
    if (code) code.textContent = langCode(state.lang);
  }

  var closeLangMenu = function () {};
  function initLangSwitch() {
    var wrap = $("#lang-switch");
    if (!wrap) return;
    var toggle = $("#lang-toggle", wrap);
    var opts = $all(".lang-switch__option", wrap);

    function isOpen() { return wrap.classList.contains("is-open"); }
    function onDocPointer(e) { if (!wrap.contains(e.target)) close(false); }
    function onKey(e) {
      if (!isOpen()) return;
      var i = opts.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); close(true); }
      else if (e.key === "ArrowDown") { e.preventDefault(); (opts[i + 1] || opts[0]).focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); (opts[i - 1] || opts[opts.length - 1]).focus(); }
      else if (e.key === "Tab") { close(false); }
    }
    function open() {
      wrap.classList.add("is-open");
      toggle.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", onDocPointer, true);
      document.addEventListener("keydown", onKey, true);
    }
    function close(focusToggle) {
      if (!isOpen()) return;
      wrap.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", onDocPointer, true);
      document.removeEventListener("keydown", onKey, true);
      if (focusToggle) toggle.focus();
    }
    closeLangMenu = function () {
      if (isOpen()) { close(false); return true; }
      return false;
    };

    toggle.addEventListener("click", function () { isOpen() ? close(false) : open(); });
    opts.forEach(function (o) {
      o.addEventListener("click", function () {
        var lang = o.getAttribute("data-lang");
        close(false);
        if (lang && lang !== state.lang) setLang(lang);
      });
    });
  }

  /* ---------------- theme ---------------- */
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    var isDark = state.theme === "dark";
    var b = $("#theme-toggle");
    if (b) b.setAttribute("aria-pressed", isDark ? "true" : "false");
    var mc = $("#meta-theme-color");
    if (mc) mc.setAttribute("content", isDark ? "#111214" : "#f6f6f4");
    if (window.AndroidTheme && typeof window.AndroidTheme.setDark === "function") {
      try { window.AndroidTheme.setDark(isDark); } catch (e) {}
    }
  }
  function setTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    store("buc-theme", state.theme);
    applyTheme();
  }

  /* ---------------- searchable food combobox ---------------- */
  var comboboxOpen = false;
  function openCombobox() {
    var box = $("#food-listbox");
    var input = $("#calc-food-input");
    if (!box || !input) return;
    comboboxOpen = true;
    input.setAttribute("aria-expanded", "true");
    renderComboboxOptions(input.value);
    box.hidden = false;
  }
  function closeCombobox() {
    if (!comboboxOpen) return false;
    var box = $("#food-listbox");
    var input = $("#calc-food-input");
    comboboxOpen = false;
    if (box) box.hidden = true;
    if (input) input.setAttribute("aria-expanded", "false");
    return true;
  }

  function renderComboboxOptions(rawQuery) {
    var box = $("#food-listbox");
    if (!box) return;
    var selectedId = ($("#calc-food-id") || {}).value;
    var selectedFood = getFood(selectedId);
    // If input text matches the currently selected food, treat query as empty so user sees suggestions
    var q = (rawQuery || "").trim().toLowerCase();
    if (selectedFood && q === foodName(selectedFood).toLowerCase()) q = "";

    var html = "";
    var shown = {};

    function renderGroup(title, items) {
      var filtered = items.filter(function (f) { return f && !shown[f.id]; });
      if (!filtered.length) return;
      html += '<div class="combobox__group">' + esc(title) + "</div>";
      filtered.forEach(function (f) {
        shown[f.id] = true;
        var sel = f.id === selectedId ? " is-selected" : "";
        html +=
          '<button type="button" class="combobox__item' + sel + '" role="option" data-pick-food="' + esc(f.id) + '">' +
            '<span class="combobox__item-name">' + esc(foodName(f)) + "</span>" +
            '<span class="combobox__item-meta">' +
              "<span>" + f.carbs + " " + esc(t("calc.unit.g")) + "</span>" +
              giBadgeHtml(f.gi) +
            "</span>" +
          "</button>";
      });
    }

    if (!q) {
      var favs = state.favorites.map(getFood).filter(Boolean);
      var recs = state.recent.map(getFood).filter(Boolean);
      renderGroup(t("calc.food.favorites"), favs.slice(0, 6));
      renderGroup(t("calc.food.recent"), recs.slice(0, 5));
      if (state.customFoods.length) renderGroup(t("calc.food.custom"), state.customFoods.slice(0, 6));
      var sortedAll = BASE_FOODS.slice().sort(function (a, b) {
        return foodName(a).localeCompare(foodName(b), state.lang);
      });
      renderGroup(t("calc.food.all"), sortedAll.slice(0, 35));
    } else {
      var matches = allFoods()
        .filter(function (f) { return matchesQuery(f, q); })
        .sort(function (a, b) {
          var an = foodName(a).toLowerCase();
          var bn = foodName(b).toLowerCase();
          var aStarts = an.indexOf(q) === 0 ? 0 : 1;
          var bStarts = bn.indexOf(q) === 0 ? 0 : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
          return an.localeCompare(bn, state.lang);
        });
      if (!matches.length) {
        html = '<div class="combobox__empty">' + esc(t("calc.food.empty")) + "</div>";
      } else {
        matches.slice(0, 40).forEach(function (f) {
          var sel = f.id === selectedId ? " is-selected" : "";
          html +=
            '<button type="button" class="combobox__item' + sel + '" role="option" data-pick-food="' + esc(f.id) + '">' +
              '<span class="combobox__item-name">' + esc(foodName(f)) + "</span>" +
              '<span class="combobox__item-meta">' +
                "<span>" + f.carbs + " " + esc(t("calc.unit.g")) + "</span>" +
                giBadgeHtml(f.gi) +
              "</span>" +
            "</button>";
        });
      }
    }

    box.innerHTML = html;
  }

  function selectFood(id, autoFillWeight) {
    var f = getFood(id);
    var idEl = $("#calc-food-id");
    var inputEl = $("#calc-food-input");
    var clearBtn = $("#calc-food-clear");
    if (!f) {
      if (idEl) idEl.value = "";
      if (inputEl) inputEl.value = "";
      if (clearBtn) clearBtn.hidden = true;
      updateCalcFavBtn();
      renderPortionChips(null);
      updateCalculation(false);
      return;
    }

    if (idEl) idEl.value = f.id;
    if (inputEl) inputEl.value = foodName(f);
    if (clearBtn) clearBtn.hidden = false;

    var wEl = $("#calc-weight");
    if (wEl && (autoFillWeight || !num(wEl.value))) {
      wEl.value = f.piece || (f.liquid ? 200 : 100);
    }

    addRecent(f.id);
    updateCalcFavBtn();
    renderPortionChips(f);
    closeCombobox();
    showError("");
    updateCalculation(true);
  }

  function updateCalcFavBtn() {
    var btn = $("#calc-fav-btn");
    if (!btn) return;
    var id = ($("#calc-food-id") || {}).value;
    if (!id || state.mode !== "food") {
      btn.hidden = true;
      return;
    }
    var fav = isFavorite(id);
    btn.hidden = false;
    btn.classList.toggle("is-fav", fav);
    btn.setAttribute("aria-pressed", fav ? "true" : "false");
    btn.setAttribute("aria-label", t(fav ? "calc.fav.remove" : "calc.fav.add"));
  }

  /* ---------------- quick portion chips ---------------- */
  function renderPortionChips(food) {
    var wrap = $("#portion-chips");
    var unitEl = $("#calc-weight-unit");
    if (!wrap) return;
    var isLiq = !!(food && food.liquid);
    var u = isLiq ? t("calc.unit.ml") : t("calc.unit.g");
    if (unitEl) unitEl.textContent = food ? u : t("calc.weight.suffix");

    var chips = [];
    if (food && food.piece) {
      chips.push({ w: food.piece, label: t("calc.piece", { w: food.piece, u: u }), piece: true });
    }
    var presets = isLiq ? [100, 200, 250, 330] : [50, 100, 150, 200];
    presets.forEach(function (w) {
      if (!food || food.piece !== w) chips.push({ w: w, label: w + " " + u, piece: false });
    });

    wrap.innerHTML = chips.map(function (c) {
      return '<button type="button" class="portion-chip' + (c.piece ? " portion-chip--piece" : "") + '" data-set-weight="' + c.w + '">' + esc(c.label) + "</button>";
    }).join("");
  }

  /* ---------------- calculation ---------------- */
  function computeCarbs(carbsPer100, weight) {
    return (carbsPer100 / 100) * weight;
  }
  function computeBU(carbsPer100, weight, norm) {
    return computeCarbs(carbsPer100, weight) / norm;
  }

  function showError(msg) {
    var box = $("#calc-error");
    if (!box) return;
    box.textContent = msg || "";
    box.hidden = !msg;
  }

  function currentInputs() {
    var weight = num(($("#calc-weight") || {}).value);
    var food = state.mode === "food" ? getFood(($("#calc-food-id") || {}).value) : null;
    var carbs = state.mode === "food" ? (food ? food.carbs : NaN) : num(($("#calc-carbs") || {}).value);
    return { food: food, carbs: carbs, weight: weight };
  }

  function inputsValid(v) {
    return !isNaN(v.carbs) && v.carbs > 0 && v.carbs <= 100 && !isNaN(v.weight) && v.weight > 0;
  }

  var animId = null;
  function animateResult(target) {
    var el = $("#calc-result-value");
    if (!el) return;
    if (animId) cancelAnimationFrame(animId);
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = fmt1(target);
      return;
    }
    var start = performance.now();
    var from = parseFloat(el.textContent) || 0;
    var dur = 260;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt1(from + (target - from) * e);
      if (p < 1) animId = requestAnimationFrame(step);
    }
    animId = requestAnimationFrame(step);
  }

  function clearResultUI() {
    var card = $("#calc-result");
    if (card) { card.classList.add("is-empty"); card.classList.remove("is-active"); }
    var val = $("#calc-result-value"); if (val) val.textContent = "0.0";
    var carbsEl = $("#calc-result-carbs"); if (carbsEl) carbsEl.hidden = true;
    var badgesEl = $("#calc-badges"); if (badgesEl) badgesEl.hidden = true;
    var fEl = $("#calc-formula"); if (fEl) fEl.hidden = true;
    var capEl = $("#calc-caption"); if (capEl) capEl.hidden = false;
    var addBtn = $("#calc-add-meal"); if (addBtn) addBtn.disabled = true;
  }

  function updateCalculation(animate) {
    var v = currentInputs();
    if (!inputsValid(v)) {
      clearResultUI();
      return;
    }
    showError("");

    var totalCarbs = computeCarbs(v.carbs, v.weight);
    var bu = totalCarbs / state.norm;
    if (!isFinite(bu)) { clearResultUI(); return; }

    var card = $("#calc-result");
    card.classList.remove("is-empty");
    card.classList.add("is-active");
    if (animate) {
      card.classList.add("pop");
      setTimeout(function () { card.classList.remove("pop"); }, 260);
      animateResult(bu);
    } else {
      var valEl = $("#calc-result-value");
      if (valEl) valEl.textContent = fmt1(bu);
    }

    var carbsEl = $("#calc-result-carbs");
    if (carbsEl) {
      carbsEl.textContent = t("calc.result.carbs", { carbs: round1(totalCarbs) });
      carbsEl.hidden = false;
    }

    var badgesEl = $("#calc-badges");
    var giEl = $("#calc-gi");
    var glEl = $("#calc-gl");
    var gi = v.food && v.food.gi != null ? v.food.gi : null;
    var gBand = giBand(gi);
    if (gBand && badgesEl && giEl && glEl) {
      var gl = (gi * totalCarbs) / 100;
      var lBand = glBand(gl);
      giEl.className = "gi-badge gi-badge--" + gBand;
      giEl.textContent = t("calc.gi.short", { gi: gi }) + " · " + t("gi." + gBand);
      glEl.className = "gi-badge gi-badge--" + lBand;
      glEl.textContent = t("calc.gl.short", { gl: round1(gl) }) + " · " + t("gl." + lBand);
      badgesEl.hidden = false;
    } else if (badgesEl) {
      badgesEl.hidden = true;
    }

    var fEl = $("#calc-formula");
    if (fEl) {
      fEl.textContent = t("calc.formula", {
        carbs: round1(v.carbs),
        weight: round1(v.weight),
        norm: state.norm,
        result: fmt1(bu)
      });
      fEl.hidden = false;
    }
    var capEl = $("#calc-caption");
    if (capEl) capEl.hidden = true;

    var addBtn = $("#calc-add-meal");
    if (addBtn) addBtn.disabled = false;
  }

  function setMode(mode, focus) {
    state.mode = mode === "manual" ? "manual" : "food";
    store("buc-mode", state.mode);
    var card = $("#calculator");
    if (card) card.setAttribute("data-mode", state.mode);

    $all("[data-calc-tab]").forEach(function (b) {
      var active = b.getAttribute("data-calc-tab") === state.mode;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
      b.tabIndex = active ? 0 : -1;
      if (active && focus) b.focus();
    });

    if (state.mode === "manual") {
      var f = getFood(($("#calc-food-id") || {}).value);
      var c = $("#calc-carbs");
      if (f && c && !num(c.value)) c.value = f.carbs;
      renderPortionChips(null);
    } else {
      renderPortionChips(getFood(($("#calc-food-id") || {}).value));
    }

    updateCalcFavBtn();
    showError("");
    updateCalculation(false);
  }

  function resetCalc() {
    ["#calc-food-id", "#calc-food-input", "#calc-carbs", "#calc-weight"].forEach(function (s) {
      var el = $(s); if (el) el.value = "";
    });
    var clearBtn = $("#calc-food-clear"); if (clearBtn) clearBtn.hidden = true;
    showError("");
    updateCalcFavBtn();
    renderPortionChips(null);
    clearResultUI();
  }

  /* ---------------- MEAL PLATE ---------------- */
  var pendingManualItem = null;

  function normalizeName(str) {
    return String(str == null ? "" : str).trim().replace(/\s+/g, " ").toLowerCase();
  }

  function mealItemTitle(item) {
    if (!item) return "";
    if (item.name && String(item.name).trim()) return String(item.name).trim();
    var f = item.foodId ? getFood(item.foodId) : null;
    if (f) return foodName(f);
    return t("meal.manualItem", { carbs: item.carbsPer100 });
  }

  function findMealDuplicate(candidate, excludeUid) {
    var candName = normalizeName(candidate.name);
    var candFood = candidate.foodId ? getFood(candidate.foodId) : null;
    var candFoodName = candFood ? normalizeName(foodName(candFood)) : "";

    for (var i = 0; i < state.meal.length; i++) {
      var item = state.meal[i];
      if (excludeUid && item.uid === excludeUid) continue;
      var itemTitleNorm = normalizeName(mealItemTitle(item));

      if (candidate.foodId && item.foodId && item.foodId === candidate.foodId) {
        return item;
      }
      if (candName && itemTitleNorm === candName) {
        return item;
      }
      if (!candName && candFoodName && itemTitleNorm === candFoodName) {
        return item;
      }
      if (!candidate.foodId && !candName && !item.foodId && !normalizeName(item.name) && item.carbsPer100 === candidate.carbsPer100) {
        return item;
      }
    }
    return null;
  }

  function pushMealItem(item) {
    state.meal.push(item);
    storeJSON("buc-meal", state.meal);
    renderMeal();
    showToast(t("calc.added"));
  }

  function addCurrentToMeal() {
    var v = currentInputs();
    if (!inputsValid(v)) {
      if (state.mode === "food" && !v.food) showError(t("calc.error.food"));
      else if (isNaN(v.carbs) || v.carbs <= 0 || v.carbs > 100) showError(t("calc.error.carbs"));
      else showError(t("calc.error.weight"));
      return;
    }

    if (state.mode === "manual") {
      openManualNameModal({
        carbsPer100: round1(v.carbs),
        weight: Math.round(v.weight)
      });
      return;
    }

    var candidate = {
      foodId: v.food ? v.food.id : null,
      name: null,
      carbsPer100: round1(v.carbs)
    };
    if (findMealDuplicate(candidate, null)) {
      showToast(t("calc.duplicate"), true);
      return;
    }

    pushMealItem({
      uid: "m-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      foodId: v.food ? v.food.id : null,
      name: null,
      carbsPer100: round1(v.carbs),
      weight: Math.round(v.weight),
      gi: v.food && v.food.gi != null ? v.food.gi : null,
      liquid: !!(v.food && v.food.liquid)
    });
  }

  /* ---------------- MANUAL ITEM NAME MODAL ---------------- */
  function openManualNameModal(pending) {
    var modal = $("#manual-name-modal");
    if (!modal || !pending) return;
    pendingManualItem = pending;

    var sumEl = $("#manual-name-summary");
    if (sumEl) {
      var u = t("calc.unit.g");
      var bu = computeBU(pending.carbsPer100, pending.weight, state.norm);
      sumEl.textContent =
        pending.carbsPer100 + " " + u + "/100 " + u + " · " +
        pending.weight + " " + u + " · " +
        fmt1(bu) + " " + t("calc.result.unit");
    }

    var input = $("#manual-name-input");
    var clearBtn = $("#manual-name-clear");
    var errEl = $("#manual-name-error");
    if (input) input.value = "";
    if (clearBtn) clearBtn.hidden = true;
    if (errEl) { errEl.textContent = ""; errEl.hidden = true; }

    modal.hidden = false;
    setTimeout(function () { if (input) input.focus(); }, 30);
  }

  function closeManualNameModal() {
    var modal = $("#manual-name-modal");
    pendingManualItem = null;
    if (!modal || modal.hidden) return false;
    modal.hidden = true;
    return true;
  }

  function commitManualItem(rawName) {
    if (!pendingManualItem) return;
    var cleanName = (rawName || "").trim();
    var errEl = $("#manual-name-error");
    var candidate = {
      foodId: null,
      name: cleanName || null,
      carbsPer100: pendingManualItem.carbsPer100
    };

    if (findMealDuplicate(candidate, null)) {
      if (errEl) {
        errEl.textContent = t("calc.duplicate");
        errEl.hidden = false;
      }
      var input = $("#manual-name-input");
      if (input) input.focus();
      return;
    }

    var item = {
      uid: "m-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      foodId: null,
      name: cleanName || null,
      carbsPer100: pendingManualItem.carbsPer100,
      weight: pendingManualItem.weight,
      gi: null,
      liquid: false
    };
    closeManualNameModal();
    pushMealItem(item);
  }

  /* ---------------- MEAL ITEM EDIT MODAL ---------------- */
  function getMealItem(uid) {
    if (!uid) return null;
    for (var i = 0; i < state.meal.length; i++) {
      if (state.meal[i].uid === uid) return state.meal[i];
    }
    return null;
  }

  function renderMealEditChips(item) {
    var wrap = $("#meal-edit-chips");
    if (!wrap || !item) return;
    var f = item.foodId ? getFood(item.foodId) : null;
    var isLiq = !!item.liquid;
    var u = isLiq ? t("calc.unit.ml") : t("calc.unit.g");
    var chips = [];
    if (f && f.piece) {
      chips.push({ w: f.piece, label: t("calc.piece", { w: f.piece, u: u }), piece: true });
    }
    var presets = isLiq ? [100, 200, 250, 330] : [50, 100, 150, 200];
    presets.forEach(function (w) {
      if (!f || f.piece !== w) chips.push({ w: w, label: w + " " + u, piece: false });
    });
    wrap.innerHTML = chips.map(function (c) {
      return '<button type="button" class="portion-chip' + (c.piece ? " portion-chip--piece" : "") + '" data-edit-weight="' + c.w + '">' + esc(c.label) + "</button>";
    }).join("");
  }

  function updateMealEditPreview() {
    var prev = $("#meal-edit-preview");
    if (!prev) return;
    var item = getMealItem(($("#meal-edit-uid") || {}).value);
    var w = num(($("#meal-edit-weight") || {}).value);
    if (!item || isNaN(w) || w <= 0) {
      prev.hidden = true;
      return;
    }
    var c = computeCarbs(item.carbsPer100, w);
    var bu = c / state.norm;
    prev.textContent = fmt1(bu) + " " + t("calc.result.unit") + " · " + t("calc.result.carbs", { carbs: round1(c) });
    prev.hidden = false;
  }

  function openMealEditModal(uid, focusField) {
    var modal = $("#meal-edit-modal");
    var item = getMealItem(uid);
    if (!modal || !item) return;

    var f = item.foodId ? getFood(item.foodId) : null;
    var nameInput = $("#meal-edit-name");
    var nameClear = $("#meal-edit-name-clear");
    var weightInput = $("#meal-edit-weight");
    var unitEl = $("#meal-edit-unit");
    var errEl = $("#meal-edit-error");

    $("#meal-edit-uid").value = item.uid;
    if (nameInput) {
      var initialName = item.name ? String(item.name).trim() : (f ? foodName(f) : "");
      nameInput.value = initialName;
      nameInput.setAttribute("placeholder", f ? foodName(f) : t("mealEdit.name.ph"));
      if (nameClear) nameClear.hidden = !initialName;
    }
    if (weightInput) weightInput.value = String(item.weight);
    if (unitEl) unitEl.textContent = item.liquid ? t("calc.unit.ml") : t("calc.unit.g");
    if (errEl) { errEl.textContent = ""; errEl.hidden = true; }

    renderMealEditChips(item);
    updateMealEditPreview();
    modal.hidden = false;

    setTimeout(function () {
      if (focusField === "weight" && weightInput) {
        weightInput.focus();
        if (typeof weightInput.select === "function") weightInput.select();
      } else if (nameInput) {
        nameInput.focus();
        if (typeof nameInput.select === "function") nameInput.select();
      }
    }, 30);
  }

  function closeMealEditModal() {
    var modal = $("#meal-edit-modal");
    if (!modal || modal.hidden) return false;
    modal.hidden = true;
    return true;
  }

  function saveMealEdit(e) {
    e.preventDefault();
    var uid = ($("#meal-edit-uid") || {}).value;
    var item = getMealItem(uid);
    if (!item) { closeMealEditModal(); return; }

    var errEl = $("#meal-edit-error");
    var weightInput = $("#meal-edit-weight");
    var nameInput = $("#meal-edit-name");
    var w = num(weightInput ? weightInput.value : "");
    if (isNaN(w) || w <= 0) {
      if (errEl) { errEl.textContent = t("mealEdit.error.weight"); errEl.hidden = false; }
      if (weightInput) weightInput.focus();
      return;
    }

    var cleanName = (nameInput ? nameInput.value : "").trim();
    var baseFood = item.foodId ? getFood(item.foodId) : null;
    var newName = null;
    if (item.foodId) {
      if (cleanName && (!baseFood || normalizeName(cleanName) !== normalizeName(foodName(baseFood)))) {
        newName = cleanName;
      }
    } else {
      newName = cleanName || null;
    }

    var candidate = {
      foodId: item.foodId,
      name: newName,
      carbsPer100: item.carbsPer100
    };
    if (findMealDuplicate(candidate, item.uid)) {
      if (errEl) { errEl.textContent = t("calc.duplicate"); errEl.hidden = false; }
      if (nameInput) nameInput.focus();
      return;
    }

    item.name = newName;
    item.weight = Math.max(1, Math.min(9999, Math.round(w)));
    storeJSON("buc-meal", state.meal);
    closeMealEditModal();
    renderMeal();
    showToast(t("meal.updated"));
  }

  function updateMealBadge() {
    var badge = $("#meal-badge");
    if (!badge) return;
    var n = state.meal.length;
    badge.textContent = String(n);
    badge.hidden = n === 0;
  }

  function renderMeal() {
    updateMealBadge();
    var listEl = $("#meal-list");
    var summaryEl = $("#meal-summary");
    var emptyEl = $("#meal-empty");
    var actionsEl = $("#meal-actions");
    var hintEl = $("#meal-hint");
    if (!listEl) return;

    if (!state.meal.length) {
      listEl.innerHTML = "";
      if (summaryEl) summaryEl.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      if (actionsEl) actionsEl.hidden = true;
      if (hintEl) hintEl.hidden = true;
      return;
    }

    if (summaryEl) summaryEl.hidden = false;
    if (emptyEl) emptyEl.hidden = true;
    if (actionsEl) actionsEl.hidden = false;
    if (hintEl) hintEl.hidden = false;

    var totalCarbs = 0;
    var totalWeight = 0;
    var totalGL = 0;
    var hasGL = false;
    var unitBU = t("calc.result.unit");

    listEl.innerHTML = state.meal.map(function (item) {
      var title = mealItemTitle(item);
      var c = computeCarbs(item.carbsPer100, item.weight);
      var bu = c / state.norm;
      var u = item.liquid ? t("calc.unit.ml") : t("calc.unit.g");
      totalCarbs += c;
      totalWeight += item.weight;
      if (item.gi != null) {
        totalGL += (item.gi * c) / 100;
        hasGL = true;
      }

      return (
        '<div class="meal-item" data-meal-uid="' + esc(item.uid) + '">' +
          '<div class="meal-item__top">' +
            '<div class="meal-item__name" data-meal-name="' + esc(item.uid) + '" title="' + esc(title) + '">' + esc(title) + "</div>" +
            '<div class="meal-item__top-actions">' +
              '<button type="button" class="meal-item__edit" data-meal-edit="' + esc(item.uid) + '" aria-label="' + esc(t("meal.edit")) + '">✎</button>' +
              '<button type="button" class="meal-item__del" data-meal-del="' + esc(item.uid) + '" aria-label="' + esc(t("meal.remove")) + '">×</button>' +
            "</div>" +
          "</div>" +
          '<div class="meal-item__bottom">' +
            '<div class="meal-item__meta">' + round1(c) + " " + esc(t("calc.unit.g")) + " · " + item.carbsPer100 + "%</div>" +
            '<div class="meal-item__controls">' +
              '<div class="meal-item__stepper">' +
                '<button type="button" class="meal-item__step" data-meal-step="-10" aria-label="-10">−</button>' +
                '<button type="button" class="meal-item__w" data-meal-edit-weight="' + esc(item.uid) + '" aria-label="' + esc(t("meal.editWeight")) + '">' + item.weight + " " + esc(u) + "</button>" +
                '<button type="button" class="meal-item__step" data-meal-step="10" aria-label="+10">+</button>' +
              "</div>" +
              '<div class="meal-item__bu">' + fmt1(bu) + "</div>" +
            "</div>" +
          "</div>" +
        "</div>"
      );
    }).join("");

    var totalBU = totalCarbs / state.norm;
    var buEl = $("#meal-total-bu"); if (buEl) buEl.textContent = fmt1(totalBU);
    var cEl = $("#meal-total-carbs"); if (cEl) cEl.textContent = round1(totalCarbs) + " " + t("calc.unit.g");
    var wEl = $("#meal-total-weight"); if (wEl) wEl.textContent = Math.round(totalWeight) + " " + t("calc.unit.g");

    var glWrap = $("#meal-gl-wrap");
    var glEl = $("#meal-total-gl");
    if (glWrap && glEl) {
      if (hasGL) {
        var b = glBand(totalGL);
        glEl.textContent = round1(totalGL) + " (" + t("gl." + b) + ")";
        glWrap.hidden = false;
      } else {
        glWrap.hidden = true;
      }
    }
    // Keep unit label in sync
    $all("#meal-summary small").forEach(function (s) { s.textContent = unitBU; });
  }

  /* ---------------- FOOD TABLE ---------------- */
  function amountFor1BU(food) {
    return Math.round((state.norm * 100) / food.carbs);
  }

  function currentTableRows() {
    var q = (($("#table-search") || {}).value || "").trim().toLowerCase();
    return allFoods()
      .filter(function (f) {
        if (state.tableCat === "fav") return isFavorite(f.id);
        if (state.tableCat === "custom") return !!f.custom;
        if (state.tableCat !== "all") return f.cat === state.tableCat;
        return true;
      })
      .filter(function (f) {
        return state.tableGi === "all" || giBand(f.gi) === state.tableGi;
      })
      .filter(function (f) { return matchesQuery(f, q); })
      .sort(function (a, b) {
        if (a.custom && !b.custom) return -1;
        if (!a.custom && b.custom) return 1;
        if (state.tableCat === "all" && a.cat !== b.cat) {
          return CATS.indexOf(a.cat) - CATS.indexOf(b.cat);
        }
        return foodName(a).localeCompare(foodName(b), state.lang);
      });
  }

  function rebuildTable() {
    var list = $("#food-list");
    if (!list) return;

    var rows = currentTableRows();
    var countEl = $("#table-count");
    if (countEl) countEl.textContent = String(rows.length);

    var visible = Math.min(state.tableLimit, rows.length);
    var moreWrap = $("#table-more");
    var toggleBtn = $("#table-toggle");
    var remaining = rows.length - visible;

    if (moreWrap && toggleBtn) {
      if (rows.length <= TABLE_STEP) {
        moreWrap.hidden = true;
      } else {
        moreWrap.hidden = false;
        if (remaining > 0) {
          toggleBtn.textContent = t("table.expand", { more: Math.min(remaining, TABLE_STEP) });
          toggleBtn.setAttribute("aria-expanded", "false");
        } else {
          toggleBtn.textContent = t("table.collapse");
          toggleBtn.setAttribute("aria-expanded", "true");
        }
      }
    }

    if (!rows.length) {
      var emptyKey = state.tableCat === "fav" ? "table.empty.fav"
        : (state.tableCat === "custom" ? "table.empty.custom" : "table.empty");
      list.innerHTML = '<div class="food-list__empty">' + esc(t(emptyKey)) + "</div>";
      return;
    }

    list.innerHTML = rows.slice(0, visible).map(function (f) {
      var u = foodUnit(f);
      var fav = isFavorite(f.id);
      var editBtn = f.custom
        ? '<button type="button" class="link-btn link-btn--icon" data-edit-custom="' + esc(f.id) + '" aria-label="Edit">✎</button>'
        : "";
      return (
        '<div class="food-row">' +
          '<button type="button" class="food-row__fav' + (fav ? " is-fav" : "") + '" data-fav="' + esc(f.id) + '" aria-pressed="' + (fav ? "true" : "false") + '" aria-label="' + esc(t(fav ? "calc.fav.remove" : "calc.fav.add")) + '">' +
            STAR_SVG +
          "</button>" +
          '<div class="food-row__body">' +
            '<div class="food-row__top">' +
              '<span class="food-row__name">' + esc(foodName(f)) + "</span>" +
              '<span class="food-row__cat">' + esc(t("cat." + f.cat)) + "</span>" +
            "</div>" +
            '<div class="food-row__meta">' +
              '<span class="food-row__bu">' + esc(t("table.per1bu", { amount: amountFor1BU(f), unit: u })) + "</span>" +
              "<span>" + esc(t("table.carbs100", { carbs: f.carbs, unit: u })) + "</span>" +
              giBadgeHtml(f.gi) +
            "</div>" +
          "</div>" +
          '<div class="food-row__actions">' +
            editBtn +
            '<button type="button" class="link-btn" data-use="' + esc(f.id) + '">' + esc(t("table.use")) + "</button>" +
          "</div>" +
        "</div>"
      );
    }).join("");
  }

  function buildFilterChips(selector, attr, entries, activeKey, onPick) {
    var wrap = $(selector);
    if (!wrap) return;
    wrap.innerHTML = "";
    entries.forEach(function (e) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (e.key === activeKey ? " is-active" : "");
      b.setAttribute(attr, e.key);
      b.textContent = e.label;
      b.addEventListener("click", function () {
        $all(".chip", wrap).forEach(function (c) { c.classList.remove("is-active"); });
        b.classList.add("is-active");
        onPick(e.key);
      });
      wrap.appendChild(b);
    });
  }

  function buildTableFilters() {
    var catEntries = [
      { key: "all", label: t("table.filter.all") },
      { key: "fav", label: t("table.filter.fav") },
      { key: "custom", label: t("table.filter.custom") }
    ].concat(CATS.map(function (c) { return { key: c, label: t("cat." + c) }; }));

    buildFilterChips(".table-filter", "data-cat", catEntries, state.tableCat, function (key) {
      state.tableCat = key;
      state.tableLimit = TABLE_STEP;
      rebuildTable();
    });

    buildFilterChips(".table-gi-filter", "data-gi", [
      { key: "all", label: t("table.gi.all") },
      { key: "low", label: t("gi.low") },
      { key: "mid", label: t("gi.mid") },
      { key: "high", label: t("gi.high") }
    ], state.tableGi, function (key) {
      state.tableGi = key;
      state.tableLimit = TABLE_STEP;
      rebuildTable();
    });
  }

  function relabelTableFilters() {
    $all(".table-filter .chip").forEach(function (c) {
      var k = c.getAttribute("data-cat");
      if (k === "all") c.textContent = t("table.filter.all");
      else if (k === "fav") c.textContent = t("table.filter.fav");
      else if (k === "custom") c.textContent = t("table.filter.custom");
      else c.textContent = t("cat." + k);
    });
    $all(".table-gi-filter .chip").forEach(function (c) {
      var k = c.getAttribute("data-gi");
      c.textContent = k === "all" ? t("table.gi.all") : t("gi." + k);
    });
  }

  function useFoodInCalculator(id) {
    setMode("food");
    selectFood(id, true);
    setView("calculator");
  }

  /* ---------------- CUSTOM FOOD MODAL ---------------- */
  function openCustomModal(editId) {
    var modal = $("#custom-modal");
    if (!modal) return;
    var existing = editId ? getFood(editId) : null;
    $("#custom-id").value = existing ? existing.id : "";
    $("#custom-name").value = existing ? foodName(existing) : "";
    $("#custom-carbs").value = existing ? existing.carbs : "";
    $("#custom-piece").value = existing && existing.piece ? existing.piece : "";
    $("#custom-liquid").checked = !!(existing && existing.liquid);
    $("#custom-modal-title").textContent = t(existing ? "custom.title.edit" : "custom.title.add");
    $("#custom-delete").hidden = !existing;
    var err = $("#custom-error"); if (err) err.hidden = true;
    modal.hidden = false;
    setTimeout(function () { $("#custom-name").focus(); }, 30);
  }

  function closeCustomModal() {
    var modal = $("#custom-modal");
    if (!modal || modal.hidden) return false;
    modal.hidden = true;
    return true;
  }

  function saveCustomFood(e) {
    e.preventDefault();
    var errEl = $("#custom-error");
    var name = ($("#custom-name").value || "").trim();
    var carbs = num($("#custom-carbs").value);
    var piece = num($("#custom-piece").value);
    var liquid = $("#custom-liquid").checked;
    var editId = $("#custom-id").value;

    if (!name) { errEl.textContent = t("custom.error.name"); errEl.hidden = false; return; }
    if (isNaN(carbs) || carbs <= 0 || carbs > 100) { errEl.textContent = t("custom.error.carbs"); errEl.hidden = false; return; }

    var entry = {
      id: editId || ("custom-" + Date.now()),
      cat: "custom",
      carbs: round1(carbs),
      liquid: liquid,
      custom: true,
      name: { uk: name, en: name, de: name, pl: name, es: name }
    };
    if (!isNaN(piece) && piece > 0) entry.piece = Math.round(piece);

    if (editId) {
      state.customFoods = state.customFoods.map(function (x) { return x.id === editId ? entry : x; });
    } else {
      state.customFoods.unshift(entry);
    }
    storeJSON("buc-custom", state.customFoods);
    closeCustomModal();
    rebuildTable();
    if (($("#calc-food-id") || {}).value === entry.id) {
      selectFood(entry.id, false);
    }
  }

  function deleteCustomFood() {
    var editId = $("#custom-id").value;
    if (!editId) return;
    state.customFoods = state.customFoods.filter(function (x) { return x.id !== editId; });
    state.favorites = state.favorites.filter(function (x) { return x !== editId; });
    state.recent = state.recent.filter(function (x) { return x !== editId; });
    storeJSON("buc-custom", state.customFoods);
    storeJSON("buc-favorites", state.favorites);
    storeJSON("buc-recent", state.recent);
    if (($("#calc-food-id") || {}).value === editId) selectFood("", false);
    closeCustomModal();
    rebuildTable();
  }

  /* ---------------- VIEWS & ANDROID BACK ---------------- */
  function setView(view) {
    state.view = (view === "table" || view === "meal") ? view : "calculator";
    $all(".view-panel").forEach(function (el) {
      el.hidden = el.getAttribute("data-view") !== state.view;
    });
    $all("[data-view-tab]").forEach(function (b) {
      var active = b.getAttribute("data-view-tab") === state.view;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
      b.tabIndex = active ? 0 : -1;
    });
    window.scrollTo(0, 0);
  }

  // Called by MainActivity.java when the Android Back button is pressed
  window.__bucHandleBack = function () {
    if (closeManualNameModal()) return true;
    if (closeMealEditModal()) return true;
    if (closeCustomModal()) return true;
    if (closeLangMenu()) return true;
    if (closeCombobox()) return true;
    if (state.view !== "calculator") {
      setView("calculator");
      return true;
    }
    return false;
  };

  /* ---------------- INIT ---------------- */
  function init() {
    var savedTheme = read("buc-theme");
    if (savedTheme) state.theme = savedTheme;
    else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) state.theme = "dark";
    applyTheme();

    state.lang = detectLang();
    var savedNorm = parseInt(read("buc-norm"), 10);
    if (savedNorm === 10 || savedNorm === 12 || savedNorm === 15) state.norm = savedNorm;
    state.mode = read("buc-mode") === "manual" ? "manual" : "food";
    state.favorites = readJSON("buc-favorites", []);
    state.recent = readJSON("buc-recent", []);
    state.customFoods = readJSON("buc-custom", []);
    state.meal = readJSON("buc-meal", []);

    // Theme toggle
    var themeBtn = $("#theme-toggle");
    if (themeBtn) themeBtn.addEventListener("click", function () {
      setTheme(state.theme === "dark" ? "light" : "dark");
    });

    initLangSwitch();

    // Norm toggle (10 / 12 / 15 g)
    $all("[data-set-norm]").forEach(function (btn) {
      var n = parseInt(btn.getAttribute("data-set-norm"), 10);
      var active = n === state.norm;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.addEventListener("click", function () {
        state.norm = n;
        store("buc-norm", String(n));
        $all("[data-set-norm]").forEach(function (b) {
          var isAct = b === btn;
          b.classList.toggle("is-active", isAct);
          b.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        updateCalculation(true);
        rebuildTable();
        renderMeal();
      });
    });

    // Mode tabs
    $all("[data-calc-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () { setMode(btn.getAttribute("data-calc-tab")); });
    });

    // Food searchable combobox
    var foodInput = $("#calc-food-input");
    var foodListbox = $("#food-listbox");
    var foodWrap = $("#food-combobox");
    var foodClear = $("#calc-food-clear");

    if (foodInput) {
      foodInput.addEventListener("focus", function () {
        openCombobox();
      });
      foodInput.addEventListener("input", function () {
        var val = foodInput.value;
        if (foodClear) foodClear.hidden = !val;
        var cur = getFood(($("#calc-food-id") || {}).value);
        if (cur && val.trim() !== foodName(cur)) {
          $("#calc-food-id").value = "";
          updateCalcFavBtn();
          updateCalculation(false);
        }
        openCombobox();
      });
    }
    if (foodClear) {
      foodClear.addEventListener("click", function () {
        selectFood("", false);
        if (foodInput) foodInput.focus();
      });
    }
    if (foodListbox) {
      foodListbox.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-pick-food]");
        if (btn) selectFood(btn.getAttribute("data-pick-food"), false);
      });
    }
    document.addEventListener("pointerdown", function (e) {
      if (comboboxOpen && foodWrap && !foodWrap.contains(e.target)) closeCombobox();
    }, true);

    var calcFavBtn = $("#calc-fav-btn");
    if (calcFavBtn) {
      calcFavBtn.addEventListener("click", function () {
        toggleFavorite(($("#calc-food-id") || {}).value);
      });
    }

    // Portion quick chips
    var chipsWrap = $("#portion-chips");
    if (chipsWrap) {
      chipsWrap.addEventListener("click", function (e) {
        var b = e.target.closest("[data-set-weight]");
        if (!b) return;
        var wEl = $("#calc-weight");
        if (wEl) {
          wEl.value = b.getAttribute("data-set-weight");
          updateCalculation(true);
        }
      });
    }

    // Carbs & Weight live inputs
    var carbsEl = $("#calc-carbs");
    if (carbsEl) carbsEl.addEventListener("input", function () {
      var n = num(carbsEl.value);
      if (!isNaN(n) && n > 100) carbsEl.value = "100";
      updateCalculation(false);
    });

    var weightEl = $("#calc-weight");
    if (weightEl) weightEl.addEventListener("input", function () {
      var trimmed = weightEl.value.replace(/\D/g, "").slice(0, 4);
      if (weightEl.value !== trimmed) weightEl.value = trimmed;
      updateCalculation(false);
    });

    var form = $("#calc-form");
    if (form) form.addEventListener("submit", function (e) { e.preventDefault(); updateCalculation(true); });

    var resetBtn = $("#calc-reset");
    if (resetBtn) resetBtn.addEventListener("click", resetCalc);

    var addMealBtn = $("#calc-add-meal");
    if (addMealBtn) addMealBtn.addEventListener("click", addCurrentToMeal);

    // Meal view events
    var mealList = $("#meal-list");
    if (mealList) {
      mealList.addEventListener("click", function (e) {
        var del = e.target.closest("[data-meal-del]");
        if (del) {
          var uid = del.getAttribute("data-meal-del");
          state.meal = state.meal.filter(function (x) { return x.uid !== uid; });
          storeJSON("buc-meal", state.meal);
          renderMeal();
          return;
        }
        var editBtn = e.target.closest("[data-meal-edit]");
        if (editBtn) {
          openMealEditModal(editBtn.getAttribute("data-meal-edit"), "name");
          return;
        }
        var weightBtn = e.target.closest("[data-meal-edit-weight]");
        if (weightBtn) {
          openMealEditModal(weightBtn.getAttribute("data-meal-edit-weight"), "weight");
          return;
        }
        var step = e.target.closest("[data-meal-step]");
        if (step) {
          var row = step.closest("[data-meal-uid]");
          if (!row) return;
          var targetUid = row.getAttribute("data-meal-uid");
          var delta = parseInt(step.getAttribute("data-meal-step"), 10);
          state.meal.forEach(function (x) {
            if (x.uid === targetUid) x.weight = Math.max(5, Math.min(9999, x.weight + delta));
          });
          storeJSON("buc-meal", state.meal);
          renderMeal();
        }
      });

      // Long-press on meal item name to rename
      var lpTimer = null;
      var lpEl = null;
      var lpStartX = 0;
      var lpStartY = 0;

      function cancelLongPress() {
        if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
        if (lpEl) { lpEl.classList.remove("is-pressing"); lpEl = null; }
      }

      mealList.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        var nameEl = e.target.closest("[data-meal-name]");
        if (!nameEl) return;
        cancelLongPress();
        lpEl = nameEl;
        lpStartX = e.clientX;
        lpStartY = e.clientY;
        nameEl.classList.add("is-pressing");
        var targetUid = nameEl.getAttribute("data-meal-name");
        lpTimer = setTimeout(function () {
          cancelLongPress();
          if (navigator.vibrate) { try { navigator.vibrate(25); } catch (err) {} }
          openMealEditModal(targetUid, "name");
        }, 450);
      });

      mealList.addEventListener("pointermove", function (e) {
        if (!lpTimer) return;
        if (Math.abs(e.clientX - lpStartX) > 10 || Math.abs(e.clientY - lpStartY) > 10) {
          cancelLongPress();
        }
      });

      mealList.addEventListener("pointerup", cancelLongPress);
      mealList.addEventListener("pointercancel", cancelLongPress);
      mealList.addEventListener("pointerleave", cancelLongPress);
      mealList.addEventListener("contextmenu", function (e) {
        if (e.target.closest("[data-meal-name]")) e.preventDefault();
      });
    }

    // Manual item naming modal events
    var manualNameModal = $("#manual-name-modal");
    var manualNameForm = $("#manual-name-form");
    var manualNameInput = $("#manual-name-input");
    var manualNameClear = $("#manual-name-clear");
    var manualNameSkip = $("#manual-name-skip");
    var manualNameClose = $("#manual-name-close");
    if (manualNameForm) manualNameForm.addEventListener("submit", function (e) {
      e.preventDefault();
      commitManualItem(manualNameInput ? manualNameInput.value : "");
    });
    if (manualNameSkip) manualNameSkip.addEventListener("click", function () { commitManualItem(""); });
    if (manualNameClose) manualNameClose.addEventListener("click", closeManualNameModal);
    if (manualNameModal) manualNameModal.addEventListener("click", function (e) {
      if (e.target === manualNameModal) closeManualNameModal();
    });
    if (manualNameInput) manualNameInput.addEventListener("input", function () {
      if (manualNameClear) manualNameClear.hidden = !manualNameInput.value;
      var errEl = $("#manual-name-error");
      if (errEl) errEl.hidden = true;
    });
    if (manualNameClear) manualNameClear.addEventListener("click", function () {
      if (manualNameInput) { manualNameInput.value = ""; manualNameInput.focus(); }
      manualNameClear.hidden = true;
      var errEl = $("#manual-name-error");
      if (errEl) errEl.hidden = true;
    });

    // Meal item edit modal events
    var mealEditModal = $("#meal-edit-modal");
    var mealEditForm = $("#meal-edit-form");
    var mealEditName = $("#meal-edit-name");
    var mealEditNameClear = $("#meal-edit-name-clear");
    var mealEditWeight = $("#meal-edit-weight");
    var mealEditChips = $("#meal-edit-chips");
    var mealEditClose = $("#meal-edit-close");
    var mealEditCancel = $("#meal-edit-cancel");
    if (mealEditForm) mealEditForm.addEventListener("submit", saveMealEdit);
    if (mealEditClose) mealEditClose.addEventListener("click", closeMealEditModal);
    if (mealEditCancel) mealEditCancel.addEventListener("click", closeMealEditModal);
    if (mealEditModal) mealEditModal.addEventListener("click", function (e) {
      if (e.target === mealEditModal) closeMealEditModal();
    });
    if (mealEditName) mealEditName.addEventListener("input", function () {
      if (mealEditNameClear) mealEditNameClear.hidden = !mealEditName.value;
      var errEl = $("#meal-edit-error");
      if (errEl) errEl.hidden = true;
    });
    if (mealEditNameClear) mealEditNameClear.addEventListener("click", function () {
      if (mealEditName) { mealEditName.value = ""; mealEditName.focus(); }
      mealEditNameClear.hidden = true;
      var errEl = $("#meal-edit-error");
      if (errEl) errEl.hidden = true;
    });
    if (mealEditWeight) mealEditWeight.addEventListener("input", function () {
      var trimmed = mealEditWeight.value.replace(/\D/g, "").slice(0, 4);
      if (mealEditWeight.value !== trimmed) mealEditWeight.value = trimmed;
      var errEl = $("#meal-edit-error");
      if (errEl) errEl.hidden = true;
      updateMealEditPreview();
    });
    if (mealEditChips) mealEditChips.addEventListener("click", function (e) {
      var chip = e.target.closest("[data-edit-weight]");
      if (!chip || !mealEditWeight) return;
      mealEditWeight.value = chip.getAttribute("data-edit-weight");
      var errEl = $("#meal-edit-error");
      if (errEl) errEl.hidden = true;
      updateMealEditPreview();
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (closeManualNameModal()) return;
      if (closeMealEditModal()) return;
      closeCustomModal();
    });

    var mealEmptyCta = $("#meal-empty-cta");
    if (mealEmptyCta) mealEmptyCta.addEventListener("click", function () { setView("calculator"); });
    var mealAddMore = $("#meal-add-more");
    if (mealAddMore) mealAddMore.addEventListener("click", function () { setView("calculator"); });
    var mealClear = $("#meal-clear");
    if (mealClear) mealClear.addEventListener("click", function () {
      state.meal = [];
      storeJSON("buc-meal", state.meal);
      renderMeal();
    });

    // Food table events
    var infoToggle = $("#table-info-toggle");
    var infoBox = $("#table-info-box");
    if (infoToggle && infoBox) {
      infoToggle.addEventListener("click", function () {
        var open = infoBox.hidden;
        infoBox.hidden = !open;
        infoToggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    var search = $("#table-search");
    if (search) search.addEventListener("input", function () {
      state.tableLimit = TABLE_STEP;
      rebuildTable();
    });

    var tableToggle = $("#table-toggle");
    if (tableToggle) tableToggle.addEventListener("click", function () {
      var total = currentTableRows().length;
      state.tableLimit = state.tableLimit >= total ? TABLE_STEP : state.tableLimit + TABLE_STEP;
      rebuildTable();
    });

    var foodList = $("#food-list");
    if (foodList) {
      foodList.addEventListener("click", function (e) {
        var favBtn = e.target.closest("[data-fav]");
        if (favBtn) { toggleFavorite(favBtn.getAttribute("data-fav")); return; }
        var editBtn = e.target.closest("[data-edit-custom]");
        if (editBtn) { openCustomModal(editBtn.getAttribute("data-edit-custom")); return; }
        var useBtn = e.target.closest("[data-use]");
        if (useBtn) { useFoodInCalculator(useBtn.getAttribute("data-use")); }
      });
    }

    // Custom food modal events
    var addCustomBtn = $("#add-custom-btn");
    if (addCustomBtn) addCustomBtn.addEventListener("click", function () { openCustomModal(null); });
    var modalClose = $("#custom-modal-close");
    if (modalClose) modalClose.addEventListener("click", closeCustomModal);
    var modalCancel = $("#custom-cancel");
    if (modalCancel) modalCancel.addEventListener("click", closeCustomModal);
    var modalDelete = $("#custom-delete");
    if (modalDelete) modalDelete.addEventListener("click", deleteCustomFood);
    var customForm = $("#custom-food-form");
    if (customForm) customForm.addEventListener("submit", saveCustomFood);
    var customModal = $("#custom-modal");
    if (customModal) customModal.addEventListener("click", function (e) {
      if (e.target === customModal) closeCustomModal();
    });

    // Bottom nav tabs
    $all("[data-view-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () { setView(btn.getAttribute("data-view-tab")); });
    });

    buildTableFilters();
    setMode(state.mode);
    setView("calculator");
    applyI18n();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
