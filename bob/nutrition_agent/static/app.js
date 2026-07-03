/**
 * NutriBot — IBM Watsonx.ai Nutrition Agent
 * Frontend Application Logic
 */

"use strict";

// ─────────────────────────────────────────────────────────────────────────────
//  State
// ─────────────────────────────────────────────────────────────────────────────
const State = {
  chatHistory:   [],
  userProfile:   null,
  familyMembers: [],
  currentSection: "chat",
  theme: localStorage.getItem("nutribot_theme") || "light",
};

// ─────────────────────────────────────────────────────────────────────────────
//  DOM Helpers
// ─────────────────────────────────────────────────────────────────────────────
const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

function showToast(msg, type = "info", dur = 4000) {
  const id      = "t" + Date.now();
  const icons   = { info: "bi-info-circle", success: "bi-check-circle", error: "bi-exclamation-triangle" };
  const container = $("#toastContainer");
  const el = document.createElement("div");
  el.id        = id;
  el.className = `toast show toast-custom ${type}`;
  el.role      = "alert";
  el.innerHTML = `
    <div class="toast-body d-flex align-items-start gap-2 p-3">
      <i class="bi ${icons[type] || icons.info} mt-1 flex-shrink-0"></i>
      <span class="flex-grow-1">${msg}</span>
      <button type="button" class="btn-close btn-close-sm ms-2" onclick="this.closest('.toast').remove()"></button>
    </div>`;
  container.appendChild(el);
  setTimeout(() => el.remove(), dur);
}

function setLoading(show, text = "Thinking\u2026") {
  const overlay = $("#loadingOverlay");
  if (!overlay) return;
  if (show) {
    const lbl = $("#loadingText");
    if (lbl) lbl.textContent = text;
    overlay.style.display = "flex";
  } else {
    overlay.style.display = "none";
  }
}

function renderMarkdown(text) {
  if (!text) return "";
  return text
    .replace(/^#{1,6}\s+(.+)/gm, (_, h) => `<strong>${h}</strong>`)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>")
    .replace(/^\s*\|(.+)\|$/gm, (row) => {
      const cells = row.split("|").filter(Boolean).map(c => `<td>${c.trim()}</td>`).join("");
      return `<tr>${cells}</tr>`;
    })
    .replace(/(<tr>.*<\/tr>\n?)+/g, (rows) => `<table class="table table-sm">${rows}</table>`)
    .replace(/^[-*]\s+(.+)/gm, "<li>$1</li>")
    .replace(/(<li>.*<\/li>\n?)+/g, (items) => `<ul>${items}</ul>`)
    .replace(/^\d+\.\s+(.+)/gm, "<li>$1</li>")
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/\n/g, "<br>");
}

// ─────────────────────────────────────────────────────────────────────────────
//  Section Navigation
// ─────────────────────────────────────────────────────────────────────────────
function switchSection(id) {
  State.currentSection = id;

  $$(".section").forEach(s => s.classList.remove("active"));
  const target = $(`#section-${id}`);
  if (target) target.classList.add("active");

  $$(".nav-link[data-section], .tab-item[data-section]").forEach(link => {
    link.classList.toggle("active", link.dataset.section === id);
  });

  // Close offcanvas if open
  const oc = bootstrap.Offcanvas.getInstance($("#sidebarOffcanvas"));
  if (oc) oc.hide();
}

function buildMobileNav() {
  const nav = $("#mobileNav");
  if (!nav) return;
  nav.innerHTML = `
    <nav class="sidebar-nav p-3">
      ${[
        ["chat",      "bi-chat-dots-fill", "AI Chat"],
        ["dashboard", "bi-speedometer2",   "Dashboard"],
        ["meal-plan", "bi-calendar3",       "Meal Plan"],
        ["bmi",       "bi-activity",        "BMI Calc"],
        ["family",    "bi-people-fill",     "Family"],
        ["analyze",   "bi-search-heart",    "Meal Analyser"],
      ].map(([id, icon, label]) =>
        `<a class="nav-link" data-section="${id}" href="#">
          <i class="bi ${icon}"></i><span>${label}</span>
        </a>`
      ).join("")}
    </nav>`;
  $$(".nav-link[data-section]", nav).forEach(link => {
    link.addEventListener("click", (e) => { e.preventDefault(); switchSection(link.dataset.section); });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Theme
// ─────────────────────────────────────────────────────────────────────────────
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  State.theme = theme;
  localStorage.setItem("nutribot_theme", theme);
  const icon = $("#themeIcon");
  if (icon) {
    icon.className = theme === "dark"
      ? "bi bi-sun-fill"
      : "bi bi-moon-stars-fill";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Connection Badge
// ─────────────────────────────────────────────────────────────────────────────
async function checkConnection() {
  try {
    const res  = await fetch("/api/agent-info");
    const data = await res.json();
    const badge = $("#connectionBadge");
    const text  = $("#connectionText");
    if (data.watsonx_connected) {
      badge.classList.add("connected");
      text.textContent = "Watsonx Connected";
    } else {
      text.textContent = "Demo Mode";
    }
  } catch {
    const text = $("#connectionText");
    if (text) text.textContent = "Offline";
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Chat
// ─────────────────────────────────────────────────────────────────────────────
function appendMessage(role, text, ts = null) {
  const win    = $("#chatWindow");

  const isUser = role === "user";
  const time   = ts ? new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const el     = document.createElement("div");
  el.className = `chat-msg ${isUser ? "user" : "bot"}`;

  el.innerHTML = `
    <div class="chat-avatar">${isUser ? "🧑" : "🥗"}</div>
    <div>
      <div class="chat-bubble md-content">${isUser ? escapeHTML(text) : renderMarkdown(text)}</div>
      ${time ? `<div class="chat-ts">${time}</div>` : ""}
    </div>`;
  win.appendChild(el);
  win.scrollTop = win.scrollHeight;
  return el;
}

function showTyping() {
  const win = $("#chatWindow");
  const el  = document.createElement("div");
  el.className = "chat-msg bot typing-indicator";
  el.id        = "typingIndicator";
  el.innerHTML = `
    <div class="chat-avatar">🥗</div>
    <div><div class="chat-bubble"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div></div>`;
  win.appendChild(el);
  win.scrollTop = win.scrollHeight;
}

function removeTyping() {
  const el = $("#typingIndicator");
  if (el) el.remove();
}

function escapeHTML(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

async function sendMessage(text) {
  if (!text.trim()) return;

  appendMessage("user", text, new Date().toISOString());
  State.chatHistory.push({ role: "user", content: text });

  const input  = $("#chatInput");
  const sendBtn = $("#sendBtn");
  if (input)   { input.value = ""; input.style.height = "auto"; }
  if (sendBtn) sendBtn.disabled = true;

  showTyping();

  try {
    const res  = await fetch("/api/chat", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({
        message: text,
        profile: State.userProfile,
        history: State.chatHistory.slice(-10),
      }),
    });

    removeTyping();
    const data = await res.json();

    if (data.error) throw new Error(data.error);

    appendMessage("assistant", data.response, data.timestamp);
    State.chatHistory.push({ role: "assistant", content: data.response });

  } catch (err) {
    removeTyping();
    appendMessage("assistant", `❌ Sorry, something went wrong: ${err.message}. Please try again.`);
    showToast("Failed to get response. Please try again.", "error");
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    if (input) input.focus();
  }
}

function initChat() {
  const input   = $("#chatInput");
  const sendBtn = $("#sendBtn");
  const clearBtn = $("#clearChat");

  sendBtn?.addEventListener("click", () => sendMessage(input?.value || ""));

  input?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input.value);
    }
  });

  input?.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
  });

  clearBtn?.addEventListener("click", () => {
    const win = $("#chatWindow");
    win.innerHTML = `
      <div class="chat-msg bot">
        <div class="chat-avatar">🥗</div>
        <div>
          <div class="chat-bubble md-content">
            Chat cleared! Ask me anything about nutrition, meals, or healthy eating. 🥗
          </div>
        </div>
      </div>`;
    State.chatHistory = [];
  });

  // Quick prompt chips
  $$(".chip[data-prompt]").forEach(chip => {
    chip.addEventListener("click", () => sendMessage(chip.dataset.prompt));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  User Profile
// ─────────────────────────────────────────────────────────────────────────────
function getFormProfile() {
  return {
    name:       $("#pName")?.value     || "User",
    age:        parseInt($("#pAge")?.value)     || 30,
    gender:     $("#pGender")?.value   || "male",
    weight:     parseFloat($("#pWeight")?.value) || 70,
    height:     parseFloat($("#pHeight")?.value) || 170,
    diet:       $("#pDiet")?.value     || "vegetarian",
    activity:   $("#pActivity")?.value || "moderate",
    goals:      $("#pGoal")?.value     || "weight maintenance",
    conditions: "none",
  };
}

function calcMacros(profile) {
  const { weight, height, age, gender, activity, goals } = profile;
  const factors = { sedentary:1.2, light:1.375, moderate:1.55, active:1.725, very_active:1.9 };
  const bmr = gender === "female"
    ? 447.6 + 9.25*weight + 3.10*height - 4.33*age
    : 88.4  + 12.7*weight + 5.00*height - 5.68*age;
  let cal = Math.round(bmr * (factors[activity] || 1.55));
  if (goals === "weight loss")   cal = Math.max(1200, cal - 400);
  if (goals === "muscle gain")   cal = cal + 300;
  const protein = Math.round(weight * 1.6);
  const fat     = Math.round((cal * 0.28) / 9);
  const carbs   = Math.round((cal - protein * 4 - fat * 9) / 4);
  return { calories: cal, protein, carbs, fat };
}

function updateDashboard(profile) {
  const m  = calcMacros(profile);
  const total_g = m.protein + m.carbs + m.fat;

  animateValue("#statCalories", m.calories);
  animateValue("#statProtein",  m.protein);
  animateValue("#statCarbs",    m.carbs);
  animateValue("#statFat",      m.fat);

  const pPct = Math.round((m.protein / total_g) * 100);
  const cPct = Math.round((m.carbs   / total_g) * 100);
  const fPct = Math.round((m.fat     / total_g) * 100);

  requestAnimationFrame(() => {
    const barP = $("#barProtein"); if (barP) barP.style.width = pPct + "%";
    const barC = $("#barCarbs");   if (barC) barC.style.width = cPct + "%";
    const barF = $("#barFat");     if (barF) barF.style.width = fPct + "%";
    const pctP = $("#pctProtein"); if (pctP) pctP.textContent = pPct + "%";
    const pctC = $("#pctCarbs");   if (pctC) pctC.textContent = cPct + "%";
    const pctF = $("#pctFat");     if (pctF) pctF.textContent = fPct + "%";
  });

  const tips = [
    `Your estimated TDEE is ${m.calories} kcal/day. Adjust portions to meet your ${profile.goals} goal.`,
    `Aim for ${m.protein}g protein daily — great sources: dal, paneer, sprouts, eggs.`,
    `${m.carbs}g carbs/day — choose whole grains like brown rice, ragi, and bajra.`,
    `Stay hydrated! Drink 8–10 glasses of water daily for optimal metabolism.`,
    `Add moringa, amla, or ashwagandha to your meals for an immunity boost.`,
  ];
  const tipText = $("#tipText");
  if (tipText) tipText.textContent = tips[Math.floor(Math.random() * tips.length)];

  const sName = $("#sidebarName");
  const sGoal = $("#sidebarGoal");
  if (sName) sName.textContent = profile.name || "User";
  if (sGoal) sGoal.textContent = profile.goals;

  const avatarEmoji = $("#avatarEmoji");
  if (avatarEmoji) avatarEmoji.textContent = profile.gender === "female" ? "👩" : "🧑";
}

function animateValue(selector, target) {
  const el = $(selector);
  if (!el) return;
  const start    = 0;
  const duration = 900;
  const startTs  = performance.now();

  function step(ts) {
    const pct  = Math.min((ts - startTs) / duration, 1);
    const ease = 1 - Math.pow(1 - pct, 3);
    el.textContent = Math.round(start + (target - start) * ease);
    if (pct < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function initProfile() {
  const saveBtn = $("#saveProfileBtn");
  saveBtn?.addEventListener("click", () => {
    const profile = getFormProfile();
    if (!profile.weight || !profile.height || !profile.age) {
      showToast("Please fill in age, weight, and height.", "error");
      return;
    }
    State.userProfile = profile;
    localStorage.setItem("nutribot_profile", JSON.stringify(profile));
    updateDashboard(profile);
    showToast(`✅ Profile saved for ${profile.name}!`, "success");
  });

  // Load saved profile
  const saved = localStorage.getItem("nutribot_profile");
  if (saved) {
    try {
      const p = JSON.parse(saved);
      State.userProfile = p;
      $("#pName")?.setAttribute("value", p.name     || "");
      $("#pAge" )?.setAttribute("value", p.age      || "");
      if ($("#pWeight")) $("#pWeight").value   = p.weight   || "";
      if ($("#pHeight")) $("#pHeight").value   = p.height   || "";
      if ($("#pGender")) $("#pGender").value   = p.gender   || "male";
      if ($("#pDiet"))   $("#pDiet").value     = p.diet     || "vegetarian";
      if ($("#pActivity")) $("#pActivity").value = p.activity || "moderate";
      if ($("#pGoal"))   $("#pGoal").value     = p.goals    || "weight maintenance";
      updateDashboard(p);
    } catch {}
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Meal Plan
// ─────────────────────────────────────────────────────────────────────────────
function initMealPlan() {
  $("#generatePlanBtn")?.addEventListener("click", async () => {
    const cuisine = $("#mpCuisine")?.value || "North Indian";
    const diet    = $("#mpDiet")?.value    || "Vegetarian";
    const goal    = $("#mpGoal")?.value    || "Weight Maintenance";

    const profile = State.userProfile || {
      age: 30, gender: "male", weight: 70, height: 170,
      activity: "moderate", diet: diet.toLowerCase(), goals: goal.toLowerCase(),
    };
    profile.diet  = diet.toLowerCase();
    profile.goals = goal.toLowerCase();

    setLoading(true, "Generating your 7-day meal plan…");
    try {
      const res  = await fetch("/api/nutrition-plan", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ profile: { ...profile, cuisine } }),
      });
      const data = await res.json();
      const box  = $("#mealPlanResult");
      if (box) box.innerHTML = `<div class="md-content">${renderMarkdown(data.plan)}</div>`;
      showToast("🍱 Meal plan generated!", "success");
    } catch (err) {
      showToast("Failed to generate meal plan.", "error");
    } finally {
      setLoading(false);
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  BMI Calculator
// ─────────────────────────────────────────────────────────────────────────────
function bmiNeedlePercent(bmi) {
  // Map BMI 10–45 → 0–100%
  return Math.min(100, Math.max(0, ((bmi - 10) / 35) * 100));
}

function initBMI() {
  $("#calcBmiBtn")?.addEventListener("click", async () => {
    const weight   = parseFloat($("#bmiWeight")?.value);
    const height   = parseFloat($("#bmiHeight")?.value);
    const age      = parseInt($("#bmiAge")?.value)    || 25;
    const gender   = $('input[name="bmiGender"]:checked')?.value || "male";
    const activity = $("#bmiActivity")?.value || "moderate";

    if (!weight || !height) {
      showToast("Please enter weight and height.", "error");
      return;
    }

    setLoading(true, "Calculating BMI & getting advice…");
    try {
      const res  = await fetch("/api/bmi", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ weight, height, age, gender, activity }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      const pct = bmiNeedlePercent(data.bmi);
      const box = $("#bmiResults");
      if (box) {
        box.innerHTML = `
          <div class="bmi-result-card">
            <div class="d-flex align-items-start justify-content-between mb-2">
              <div>
                <div class="text-muted text-xs mb-1">Your BMI</div>
                <div class="bmi-score" style="color:${data.color}">${data.bmi}</div>
                <span class="badge mt-1" style="background:${data.color}20;color:${data.color};border:1px solid ${data.color}50">${data.category}</span>
              </div>
              <div class="text-end">
                <div class="calorie-pill mb-2"><i class="bi bi-fire"></i> BMR: ${data.bmr} kcal</div>
                <div class="calorie-pill"><i class="bi bi-lightning-charge-fill"></i> TDEE: ${data.tdee} kcal</div>
              </div>
            </div>

            <div class="bmi-gauge mt-3">
              <div class="bmi-needle" id="bmiNeedle" style="left:${pct}%"></div>
            </div>
            <div class="bmi-labels">
              <span>Underweight<br>&lt;18.5</span>
              <span>Normal<br>18.5–24.9</span>
              <span>Overweight<br>25–29.9</span>
              <span>Obese<br>≥30</span>
            </div>

            <hr class="my-3">
            <h6 class="fw-600 mb-2">📋 Personalised Advice</h6>
            <div class="md-content" style="font-size:.85rem">${renderMarkdown(data.advice)}</div>
          </div>`;
      }
      showToast(`✅ BMI calculated: ${data.bmi} (${data.category})`, "success");
    } catch (err) {
      showToast("Failed to calculate BMI.", "error");
    } finally {
      setLoading(false);
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Family Planner
// ─────────────────────────────────────────────────────────────────────────────
function renderFamilyList() {
  const list = $("#familyMemberList");
  const btn  = $("#generateFamilyPlanBtn");
  if (!list) return;

  list.innerHTML = State.familyMembers.length
    ? State.familyMembers.map((m, i) => `
        <div class="member-item">
          <div class="member-avatar">${m.name[0].toUpperCase()}</div>
          <div class="member-info">
            <div class="member-name">${escapeHTML(m.name)}</div>
            <div class="member-meta">${m.age} yrs · ${m.gender} · ${m.conditions || "healthy"}</div>
          </div>
          <button class="btn-remove" data-idx="${i}" title="Remove"><i class="bi bi-x-lg"></i></button>
        </div>`).join("")
    : "<p class='text-muted text-sm text-center py-2'>No members added yet.</p>";

  $$(".btn-remove", list).forEach(btn => {
    btn.addEventListener("click", () => {
      State.familyMembers.splice(parseInt(btn.dataset.idx), 1);
      renderFamilyList();
    });
  });

  if (btn) btn.disabled = State.familyMembers.length === 0;
}

function initFamily() {
  $("#addMemberBtn")?.addEventListener("click", () => {
    const name  = $("#fmName")?.value.trim();
    const age   = parseInt($("#fmAge")?.value);
    const gender = $("#fmGender")?.value || "male";
    const cond  = $("#fmConditions")?.value.trim() || "none";

    if (!name || !age) { showToast("Please enter name and age.", "error"); return; }

    State.familyMembers.push({ name, age, gender, conditions: cond });
    renderFamilyList();
    showToast(`✅ ${name} added to family!`, "success");

    // Clear form
    ["fmName","fmAge","fmConditions"].forEach(id => { const el = $(`#${id}`); if (el) el.value = ""; });
  });

  $("#generateFamilyPlanBtn")?.addEventListener("click", async () => {
    if (!State.familyMembers.length) return;

    setLoading(true, "Generating family nutrition plan…");
    try {
      const res  = await fetch("/api/family-plan", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ members: State.familyMembers }),
      });
      const data = await res.json();
      const box  = $("#familyPlanResult");
      if (box) box.innerHTML = `<div class="md-content">${renderMarkdown(data.plan)}</div>`;
      showToast("👨‍👩‍👧 Family plan generated!", "success");
    } catch {
      showToast("Failed to generate family plan.", "error");
    } finally {
      setLoading(false);
    }
  });

  renderFamilyList();
}

// ─────────────────────────────────────────────────────────────────────────────
//  Meal Analyser
// ─────────────────────────────────────────────────────────────────────────────
function initMealAnalyser() {
  $("#analyzeMealBtn")?.addEventListener("click", async () => {
    const meal = $("#mealInput")?.value.trim();
    if (!meal) { showToast("Please describe your meal first.", "error"); return; }

    setLoading(true, "Analysing your meal…");
    try {
      const res  = await fetch("/api/analyze-meal", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ meal }),
      });
      const data = await res.json();
      const box  = $("#mealAnalysisResult");
      if (box) box.innerHTML = `<div class="md-content">${renderMarkdown(data.analysis)}</div>`;
      showToast("🔬 Analysis complete!", "success");
    } catch {
      showToast("Failed to analyse meal.", "error");
    } finally {
      setLoading(false);
    }
  });

  // Quick fill chips
  $$(".chip-sm[data-fill]").forEach(chip => {
    chip.addEventListener("click", () => {
      const input = $("#mealInput");
      if (input) input.value = chip.dataset.fill;
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Keyboard shortcuts
// ─────────────────────────────────────────────────────────────────────────────
function initKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "k") {
      e.preventDefault();
      switchSection("chat");
      setTimeout(() => $("#chatInput")?.focus(), 100);
    }
    if (e.key === "Escape") {
      const oc = bootstrap.Offcanvas.getInstance($("#sidebarOffcanvas"));
      if (oc) oc.hide();
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Init
// ─────────────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  // Theme
  applyTheme(State.theme);
  $("#themeToggle")?.addEventListener("click", () => {
    applyTheme(State.theme === "dark" ? "light" : "dark");
  });

  // Navigation — desktop sidebar
  $$(".sidebar-nav .nav-link[data-section]").forEach(link => {
    link.addEventListener("click", (e) => { e.preventDefault(); switchSection(link.dataset.section); });
  });

  // Navigation — mobile tab bar
  $$(".tab-item[data-section]").forEach(link => {
    link.addEventListener("click", (e) => { e.preventDefault(); switchSection(link.dataset.section); });
  });

  // Mobile offcanvas nav
  buildMobileNav();

  // Modules
  initChat();
  initProfile();
  initMealPlan();
  initBMI();
  initFamily();
  initMealAnalyser();
  initKeyboardShortcuts();

  // Check Watsonx connection
  checkConnection();

  // No auto-request on load — welcome card is already in the HTML
});
