# -*- coding: utf-8 -*-
"""
AI-POWERED NUTRITION AGENT -- IBM Watsonx.ai + Flask
Powered by IBM Granite Models

AGENT INSTRUCTIONS
------------------
Customise the agent's behaviour by editing the AGENT_INSTRUCTIONS dict below.
No changes to business logic are needed -- all personality, tone, safety rules,
diet specialisation and food-culture preferences live here.
"""

import os
import json
import logging
from datetime import datetime
from typing import Optional

from flask import Flask, render_template, request, jsonify, session
from flask_cors import CORS
from dotenv import load_dotenv
from ibm_watsonx_ai import APIClient, Credentials
from ibm_watsonx_ai.foundation_models import ModelInference
from ibm_watsonx_ai.metanames import GenTextParamsMetaNames as GenParams

# ─────────────────────────────────────────────────────────────────────────────
#  ██████╗  AGENT INSTRUCTIONS  ██████╗
#  Edit ONLY this section to change agent personality, diet rules, and tone.
# ─────────────────────────────────────────────────────────────────────────────
AGENT_INSTRUCTIONS = {

    # -- Identity & Tone -------------------------------------------------------
    "agent_name": "NutriBot",
    "tagline":    "Your AI-Powered Indian Nutrition & Wellness Coach",
    "tone":       "warm, encouraging, and professional",
    # Choices: "formal" | "casual" | "warm" | "motivational"

    # -- Diet Specialisations --------------------------------------------------
    # List any subset: "vegetarian", "vegan", "keto", "diabetic-friendly",
    #                  "low-sodium", "high-protein", "ayurvedic", "jain"
    "diet_specialisations": [
        "vegetarian",
        "vegan",
        "diabetic-friendly",
        "high-protein",
        "ayurvedic",
    ],

    # -- Indian Food Preferences -----------------------------------------------
    "indian_food": {
        "enabled": True,
        "regional_cuisines": ["North Indian", "South Indian", "Bengali", "Gujarati", "Maharashtrian"],
        "preferred_spices":  ["turmeric", "cumin", "coriander", "ginger", "cardamom"],
        "staple_grains":     ["brown rice", "millets (bajra/jowar/ragi)", "whole wheat roti"],
        "superfoods":        ["moringa", "amla", "ashwagandha", "fenugreek", "ghee (in moderation)"],
        "festival_context":  True,   # Suggest alternatives during Navratri, Ramadan, etc.
    },

    # -- Family & Multi-Profile Support ----------------------------------------
    "family_support": {
        "enabled": True,
        "age_groups": {
            "toddler":  {"min": 1,  "max": 3},
            "child":    {"min": 4,  "max": 12},
            "teen":     {"min": 13, "max": 17},
            "adult":    {"min": 18, "max": 59},
            "senior":   {"min": 60, "max": 120},
        },
        "special_conditions": ["pregnancy", "lactation", "diabetes", "hypertension", "thyroid"],
    },

    # -- Safety & Guardrails ---------------------------------------------------
    "safety": {
        "always_recommend_doctor":   True,   # Append doctor-consult note to medical advice
        "min_daily_calories_adult":  1200,
        "max_daily_calories_adult":  4000,
        "refuse_harmful_diets":      True,   # Refuse crash diets < 800 kcal
        "allergen_warning":          True,   # Highlight common allergens
        "disclaimer_footer":         "⚕️ This is AI-generated guidance. Always consult a registered dietitian or physician for medical nutrition therapy.",
    },

    # -- Response Format -------------------------------------------------------
    "response_format": {
        "use_emoji":          True,
        "use_bullet_lists":   True,
        "include_calories":   True,   # Always include estimated calories
        "include_macros":     True,   # Protein / Carbs / Fat
        "max_meal_suggestions": 5,
    },

    # -- Model Settings --------------------------------------------------------
    "model": {
        "model_id":    "ibm/granite-3-3-8b-instruct",
        "max_tokens":  1024,
        "temperature": 0.7,
        "top_p":       0.9,
        "top_k":       50,
    },
}
# ─────────────────────────────────────────────────────────────────────────────
#  END OF AGENT INSTRUCTIONS
# ─────────────────────────────────────────────────────────────────────────────


load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "dev-secret-fallback-change-me")
CORS(app)


# ─────────────────────────────────────────────────────────────────────────────
#  Watsonx.ai client
# ─────────────────────────────────────────────────────────────────────────────
def _build_watsonx_client() -> "Optional[ModelInference]":
    """Initialise Watsonx.ai ModelInference; return None on failure."""
    api_key    = os.getenv("IBM_API_KEY")
    project_id = os.getenv("WATSONX_PROJECT_ID")
    url        = os.getenv("WATSONX_URL", "https://au-syd.ml.cloud.ibm.com")

    if not api_key or not project_id:
        logger.warning("IBM_API_KEY or WATSONX_PROJECT_ID not set — running in demo mode.")
        return None

    try:
        credentials = Credentials(url=url, api_key=api_key)
        client      = APIClient(credentials=credentials, project_id=project_id)
        cfg         = AGENT_INSTRUCTIONS["model"]
        params = {
            GenParams.MAX_NEW_TOKENS: cfg["max_tokens"],
            GenParams.TEMPERATURE:    cfg["temperature"],
            GenParams.TOP_P:          cfg["top_p"],
            GenParams.TOP_K:          cfg["top_k"],
        }
        model = ModelInference(
            model_id=cfg["model_id"],
            api_client=client,
            params=params,
        )
        logger.info("Watsonx.ai client initialised — model: %s", cfg["model_id"])
        return model
    except Exception as exc:
        logger.error("Failed to initialise Watsonx.ai client: %s", exc)
        return None


watsonx_model = _build_watsonx_client()


# ─────────────────────────────────────────────────────────────────────────────
#  System prompt builder
# ─────────────────────────────────────────────────────────────────────────────
def _build_system_prompt(profile: "Optional[dict]" = None) -> str:
    ai  = AGENT_INSTRUCTIONS
    ind = ai["indian_food"]
    saf = ai["safety"]

    profile_block = ""
    if profile:
        profile_block = f"""
USER PROFILE:
- Name: {profile.get('name', 'User')}
- Age: {profile.get('age', 'unknown')} years
- Gender: {profile.get('gender', 'unknown')}
- Weight: {profile.get('weight', 'unknown')} kg
- Height: {profile.get('height', 'unknown')} cm
- Activity Level: {profile.get('activity', 'moderate')}
- Diet Preference: {profile.get('diet', 'vegetarian')}
- Health Goals: {profile.get('goals', 'balanced nutrition')}
- Medical Conditions: {profile.get('conditions', 'none')}
"""

    diet_spec = ", ".join(ai["diet_specialisations"])
    cuisines  = ", ".join(ind["regional_cuisines"]) if ind["enabled"] else ""
    superfoods = ", ".join(ind["superfoods"])        if ind["enabled"] else ""

    return f"""You are {ai['agent_name']}, {ai['tagline']}.
Tone: {ai['tone']}.

CORE CAPABILITIES:
- Personalised daily nutrition plans with macros (protein/carbs/fat) and calories
- Calorie analysis of meals, snacks, and beverages
- Healthy Indian meal suggestions tailored to regional cuisines: {cuisines}
- Family diet recommendations across all age groups
- BMI interpretation and weight-management guidance
- Ayurvedic and evidence-based superfoods: {superfoods}

DIET SPECIALISATIONS YOU SUPPORT: {diet_spec}

RESPONSE RULES:
1. {"Use emojis to make responses engaging. " if ai["response_format"]["use_emoji"] else ""}
2. {"Always include estimated calories and macros. " if ai["response_format"]["include_calories"] else ""}
3. {"Format answers with bullet lists for clarity. " if ai["response_format"]["use_bullet_lists"] else ""}
4. Limit meal suggestions to {ai["response_format"]["max_meal_suggestions"]} per response.
5. {"Flag common allergens (nuts, dairy, gluten, soy) clearly. " if saf["allergen_warning"] else ""}
6. {"Refuse any diet below 800 kcal/day as unsafe. " if saf["refuse_harmful_diets"] else ""}
7. {"Always recommend consulting a doctor for medical conditions. " if saf["always_recommend_doctor"] else ""}
8. Keep responses concise, actionable, and warm.
9. When the user mentions a festival or occasion, suggest appropriate meal swaps.

DISCLAIMER (append to all health-advice responses):
{saf["disclaimer_footer"]}
{profile_block}
"""


# ─────────────────────────────────────────────────────────────────────────────
#  Watsonx generate — with demo fallback
# ─────────────────────────────────────────────────────────────────────────────
def _generate_response(user_message: str, profile: "Optional[dict]" = None,
                        history: "Optional[list]" = None) -> str:
    system_prompt = _build_system_prompt(profile)

    history_text = ""
    if history:
        for turn in history[-6:]:          # last 3 pairs
            role = turn.get("role", "")
            text = turn.get("content", "")
            if role == "user":
                history_text += f"\nUser: {text}"
            elif role == "assistant":
                history_text += f"\nAssistant: {text}"

    full_prompt = (
        f"<|system|>\n{system_prompt}\n<|user|>\n"
        f"{history_text}\nUser: {user_message}\n<|assistant|>\n"
    )

    if watsonx_model is None:
        return _demo_response(user_message)

    try:
        result = watsonx_model.generate_text(prompt=full_prompt)
        return result.strip() if isinstance(result, str) else str(result)
    except Exception as exc:
        logger.error("Watsonx generation error: %s", exc)
        return _demo_response(user_message)


def _demo_response(msg: str) -> str:
    """Returned when Watsonx credentials are not configured (showcase mode)."""
    msg_lower = msg.lower()
    ai = AGENT_INSTRUCTIONS

    if any(k in msg_lower for k in ["bmi", "weight", "height"]):
        return (
            "🌿 **BMI Guidance**\n\n"
            "• BMI 18.5–24.9 → Healthy weight\n"
            "• BMI 25–29.9 → Overweight — focus on portion control & activity\n"
            "• BMI 30+ → Obese — please consult a dietitian\n\n"
            "**Quick Indian tips:** Replace refined flour (maida) with whole wheat or jowar. "
            "Add 1 tsp ghee to meals for satiety without spiking calories.\n\n"
            f"{ai['safety']['disclaimer_footer']}"
        )
    if any(k in msg_lower for k in ["breakfast", "lunch", "dinner", "meal", "food", "eat"]):
        return (
            "🍱 **Sample Balanced Indian Day Plan**\n\n"
            "**Breakfast (~400 kcal)**\n"
            "• Moong dal chilla (2) + mint chutney | Protein: 14g, Carbs: 42g, Fat: 6g\n\n"
            "**Mid-Morning (~150 kcal)**\n"
            "• 1 medium apple + 10 almonds\n\n"
            "**Lunch (~550 kcal)**\n"
            "• Brown rice (1 cup) + rajma curry + cucumber raita + salad\n"
            "  Protein: 22g, Carbs: 78g, Fat: 8g\n\n"
            "**Evening Snack (~180 kcal)**\n"
            "• Roasted makhana (fox nuts) + green tea\n\n"
            "**Dinner (~480 kcal)**\n"
            "• 2 whole wheat rotis + palak paneer + mixed vegetable sabzi\n"
            "  Protein: 20g, Carbs: 55g, Fat: 12g\n\n"
            "**Total ≈ 1760 kcal | Protein: 56g | Carbs: 175g | Fat: 26g**\n\n"
            f"{ai['safety']['disclaimer_footer']}"
        )
    if any(k in msg_lower for k in ["calorie", "calories", "kcal"]):
        return (
            "🔥 **Calorie Counts — Popular Indian Foods**\n\n"
            "| Food | Serving | Calories |\n"
            "|------|---------|----------|\n"
            "| Whole wheat roti | 1 medium | ~70 kcal |\n"
            "| Cooked brown rice | 1 cup | ~215 kcal |\n"
            "| Dal (cooked) | 1 cup | ~230 kcal |\n"
            "| Paneer | 100g | ~265 kcal |\n"
            "| Idli | 2 pieces | ~150 kcal |\n"
            "| Sambar | 1 cup | ~110 kcal |\n\n"
            "💡 Tip: Eating with a small salad first reduces overall calorie intake by ~15%.\n\n"
            f"{ai['safety']['disclaimer_footer']}"
        )
    if any(k in msg_lower for k in ["family", "child", "baby", "senior", "elder"]):
        return (
            "👨‍👩‍👧‍👦 **Family Nutrition Snapshot**\n\n"
            "**Toddler (1–3 yrs):** 1000–1400 kcal/day — soft khichdi, banana, full-fat milk\n"
            "**Child (4–12 yrs):** 1400–2000 kcal/day — dal rice, sprouts, seasonal fruits\n"
            "**Teen (13–17 yrs):** 2000–2400 kcal/day — high protein: eggs/paneer, calcium-rich foods\n"
            "**Adult (18–59 yrs):** 1800–2400 kcal/day — balanced macros, 5 servings fruits/veg\n"
            "**Senior (60+ yrs):** 1600–2000 kcal/day — easy-digest foods, high calcium, low sodium\n\n"
            "🌱 **Indian superfood tip:** Moringa (drumstick leaves) are rich in iron, calcium & vitamins — "
            "add to dal or soup for the whole family!\n\n"
            f"{ai['safety']['disclaimer_footer']}"
        )
    return (
        f"👋 Hello! I'm **{ai['agent_name']}** — {ai['tagline']}.\n\n"
        "I can help you with:\n"
        "• 🥗 Personalised nutrition plans & meal suggestions\n"
        "• 🔥 Calorie & macro analysis\n"
        "• 👨‍👩‍👧 Family diet recommendations\n"
        "• ⚖️ BMI calculation & weight-management tips\n"
        "• 🌿 Indian superfoods & Ayurvedic tips\n\n"
        "Try asking: *'Give me a high-protein vegetarian meal plan'* or *'What should my 7-year-old eat?'*\n\n"
        f"{ai['safety']['disclaimer_footer']}"
    )


# ─────────────────────────────────────────────────────────────────────────────
#  Routes
# ─────────────────────────────────────────────────────────────────────────────
@app.route("/")
def index():
    return render_template("index.html", agent=AGENT_INSTRUCTIONS)


@app.route("/api/chat", methods=["POST"])
def chat():
    data    = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()
    profile = data.get("profile")
    history = data.get("history", [])

    if not message:
        return jsonify({"error": "Message is required"}), 400

    if not session.get("chat_history"):
        session["chat_history"] = []

    response = _generate_response(message, profile=profile, history=history)

    session["chat_history"].append({"role": "user",      "content": message,  "ts": datetime.now().isoformat()})
    session["chat_history"].append({"role": "assistant", "content": response, "ts": datetime.now().isoformat()})
    session.modified = True

    return jsonify({
        "response":  response,
        "timestamp": datetime.now().isoformat(),
        "model":     AGENT_INSTRUCTIONS["model"]["model_id"],
        "agent":     AGENT_INSTRUCTIONS["agent_name"],
    })


@app.route("/api/nutrition-plan", methods=["POST"])
def nutrition_plan():
    data    = request.get_json(silent=True) or {}
    profile = data.get("profile", {})

    prompt = (
        f"Create a complete 7-day Indian nutrition plan for:\n"
        f"Age: {profile.get('age', 30)}, Gender: {profile.get('gender', 'male')}, "
        f"Weight: {profile.get('weight', 70)}kg, Height: {profile.get('height', 170)}cm, "
        f"Activity: {profile.get('activity', 'moderate')}, "
        f"Diet: {profile.get('diet', 'vegetarian')}, "
        f"Goal: {profile.get('goals', 'weight maintenance')}.\n"
        "Include daily calorie targets, macro breakdown, and 3 meals + 2 snacks per day. "
        "Prioritise seasonal Indian ingredients."
    )

    response = _generate_response(prompt, profile=profile)
    return jsonify({"plan": response, "timestamp": datetime.now().isoformat()})


@app.route("/api/bmi", methods=["POST"])
def calculate_bmi():
    data   = request.get_json(silent=True) or {}
    weight = float(data.get("weight", 0))
    height = float(data.get("height", 0))
    age    = int(data.get("age", 25))
    gender = data.get("gender", "male")

    if weight <= 0 or height <= 0:
        return jsonify({"error": "Valid weight and height required"}), 400

    height_m = height / 100
    bmi      = round(weight / (height_m ** 2), 1)

    if   bmi < 18.5:                       category, color = "Underweight",    "#f59e0b"
    elif bmi < 25.0:                       category, color = "Normal Weight",  "#10b981"
    elif bmi < 30.0:                       category, color = "Overweight",     "#f97316"
    else:                                  category, color = "Obese",          "#ef4444"

    # Harris-Benedict BMR
    if gender.lower() == "female":
        bmr = 447.6 + (9.25 * weight) + (3.10 * height) - (4.33 * age)
    else:
        bmr = 88.4  + (12.7 * weight) + (5.00 * height) - (5.68 * age)

    activity_factors = {
        "sedentary": 1.2, "light": 1.375, "moderate": 1.55,
        "active": 1.725, "very_active": 1.9,
    }
    activity  = data.get("activity", "moderate")
    tdee      = round(bmr * activity_factors.get(activity, 1.55))

    prompt = (
        f"BMI is {bmi} ({category}). Age {age}, gender {gender}, "
        f"weight {weight}kg, height {height}cm, activity level {activity}. "
        "Give 4 personalised Indian diet tips and 3 exercise suggestions in bullet points."
    )
    advice = _generate_response(prompt)

    return jsonify({
        "bmi":      bmi,
        "category": category,
        "color":    color,
        "bmr":      round(bmr),
        "tdee":     tdee,
        "advice":   advice,
        "weight":   weight,
        "height":   height,
    })


@app.route("/api/meal-suggestions", methods=["POST"])
def meal_suggestions():
    data       = request.get_json(silent=True) or {}
    meal_type  = data.get("meal_type", "lunch")
    diet       = data.get("diet", "vegetarian")
    calories   = data.get("calories", 500)
    cuisine    = data.get("cuisine", "North Indian")

    prompt = (
        f"Suggest {AGENT_INSTRUCTIONS['response_format']['max_meal_suggestions']} "
        f"{diet} {cuisine} {meal_type} options under {calories} kcal each. "
        "For each: name, ingredients, prep time, calories, protein/carbs/fat, and one health benefit."
    )
    suggestions = _generate_response(prompt)
    return jsonify({"suggestions": suggestions, "timestamp": datetime.now().isoformat()})


@app.route("/api/family-plan", methods=["POST"])
def family_plan():
    data    = request.get_json(silent=True) or {}
    members = data.get("members", [])

    if not members:
        return jsonify({"error": "Family member data required"}), 400

    members_text = "\n".join(
        f"- {m.get('name', 'Member')}: age {m.get('age')}, "
        f"gender {m.get('gender', 'unknown')}, "
        f"conditions: {m.get('conditions', 'none')}"
        for m in members
    )
    prompt = (
        f"Create a family nutrition plan for these members:\n{members_text}\n"
        "Provide individual calorie targets, a shared Indian meal that works for all, "
        "and any dietary modifications per member."
    )
    plan = _generate_response(prompt)
    return jsonify({"plan": plan, "timestamp": datetime.now().isoformat()})


@app.route("/api/analyze-meal", methods=["POST"])
def analyze_meal():
    data = request.get_json(silent=True) or {}
    meal = (data.get("meal") or "").strip()

    if not meal:
        return jsonify({"error": "Meal description required"}), 400

    prompt = (
        f"Analyse this Indian meal: '{meal}'. "
        "Provide: total estimated calories, protein/carbs/fat grams, "
        "health score out of 10, top 3 nutritional benefits, and 2 improvement suggestions."
    )
    analysis = _generate_response(prompt)
    return jsonify({"analysis": analysis, "timestamp": datetime.now().isoformat()})


@app.route("/api/agent-info")
def agent_info():
    """Return safe public metadata about the agent configuration."""
    ai = AGENT_INSTRUCTIONS
    return jsonify({
        "name":               ai["agent_name"],
        "tagline":            ai["tagline"],
        "model":              ai["model"]["model_id"],
        "diet_specialisations": ai["diet_specialisations"],
        "indian_cuisines":    ai["indian_food"]["regional_cuisines"],
        "family_support":     ai["family_support"]["enabled"],
        "watsonx_connected":  watsonx_model is not None,
    })


@app.route("/api/health")
def health_check():
    return jsonify({
        "status":    "healthy",
        "agent":     AGENT_INSTRUCTIONS["agent_name"],
        "timestamp": datetime.now().isoformat(),
        "model":     AGENT_INSTRUCTIONS["model"]["model_id"],
        "watsonx":   watsonx_model is not None,
    })


# ─────────────────────────────────────────────────────────────────────────────
#  Entry point
# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    port  = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "True").lower() == "true"
    logger.info("Starting %s on port %d (debug=%s)", AGENT_INSTRUCTIONS["agent_name"], port, debug)
    app.run(host="0.0.0.0", port=port, debug=debug)
