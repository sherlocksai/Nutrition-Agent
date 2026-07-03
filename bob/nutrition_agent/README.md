# 🥗 NutriBot — AI-Powered Nutrition Agent

**Powered by IBM Watsonx.ai · IBM Granite Models · Python Flask**

> A full-stack AI nutrition assistant with personalized meal planning, calorie analysis,
> BMI calculator, family diet recommendations, and a beautiful responsive chat UI.

---

## 📁 Project Structure

```
nutrition_agent/
├── app.py                  ← Flask backend + Watsonx.ai integration
├── requirements.txt        ← Python dependencies
├── .env.example            ← Environment variable template
├── .env                    ← Your actual secrets (DO NOT commit)
├── templates/
│   └── index.html          ← Full responsive frontend (Bootstrap 5)
└── static/
    ├── style.css           ← Custom CSS (dark mode, animations)
    └── app.js              ← Frontend JavaScript (chat, BMI, meals, family)
```

---

## ⚡ Quick Start

### 1. Clone / Navigate to Project

```bash
cd nutrition_agent
```

### 2. Create Virtual Environment

```bash
# Windows
python -m venv venv
venv\Scripts\activate

# macOS / Linux
python3 -m venv venv
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables

```bash
# Copy the example file
cp .env.example .env
```

Edit `.env` with your IBM Cloud credentials:

```env
IBM_API_KEY=your_ibm_cloud_api_key_here
WATSONX_PROJECT_ID=your_watsonx_project_id_here
WATSONX_URL=https://us-south.ml.cloud.ibm.com
FLASK_SECRET_KEY=your_random_secret_key
```

### 5. Run the Application

```bash
python app.py
```

Open your browser at **http://localhost:5000** 🚀

---

## 🔑 Getting IBM Watsonx.ai Credentials

### IBM API Key
1. Log in to [IBM Cloud](https://cloud.ibm.com)
2. Go to **Manage → Access (IAM) → API Keys**
3. Click **Create an IBM Cloud API key**
4. Copy and save the key to `.env`

### Watsonx Project ID
1. Go to [IBM Watsonx.ai](https://dataplatform.cloud.ibm.com/wx/home)
2. Create a new project or open an existing one
3. Go to **Manage → General → Project ID**
4. Copy the Project ID to `.env`

---

## 🤖 AGENT_INSTRUCTIONS — Customise Agent Behaviour

Open `app.py` and locate the `AGENT_INSTRUCTIONS` dictionary (near the top).
Edit it to change **any** aspect of the agent without touching business logic:

```python
AGENT_INSTRUCTIONS = {
    "agent_name":  "NutriBot",          # Change the agent's name
    "tagline":     "Your AI Coach",      # Change the tagline
    "tone":        "warm",               # formal | casual | warm | motivational

    "diet_specialisations": [            # Supported diet types
        "vegetarian", "vegan", "keto", "diabetic-friendly",
    ],

    "indian_food": {
        "enabled": True,
        "regional_cuisines": ["North Indian", "South Indian"],
        "superfoods": ["moringa", "amla", "ghee"],
        "festival_context": True,        # Navratri / Ramadan swaps
    },

    "safety": {
        "refuse_harmful_diets": True,    # Block < 800 kcal diets
        "always_recommend_doctor": True, # Medical advice disclaimer
        "allergen_warning": True,        # Highlight allergens
    },

    "model": {
        "model_id":    "ibm/granite-3-3-8b-instruct",
        "max_tokens":  1024,
        "temperature": 0.7,
    },
}
```

---

## 🌐 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/` | Main web UI |
| `POST` | `/api/chat` | AI chat with history & profile context |
| `POST` | `/api/nutrition-plan` | Generate 7-day meal plan |
| `POST` | `/api/bmi` | BMI calculation + BMR/TDEE + AI advice |
| `POST` | `/api/meal-suggestions` | Get meal suggestions by type/cuisine |
| `POST` | `/api/family-plan` | Family-wide nutrition plan |
| `POST` | `/api/analyze-meal` | Analyse a meal for calories & macros |
| `GET`  | `/api/agent-info` | Agent metadata & connection status |
| `GET`  | `/api/health` | Health check |

### Example: Chat API

```bash
curl -X POST http://localhost:5000/api/chat \
  -H "Content-Type: application/json" \
  -d '{
    "message": "Give me a high-protein vegetarian breakfast",
    "profile": {"age": 28, "gender": "female", "weight": 60, "height": 165, "diet": "vegetarian"},
    "history": []
  }'
```

### Example: BMI API

```bash
curl -X POST http://localhost:5000/api/bmi \
  -H "Content-Type: application/json" \
  -d '{"weight": 72, "height": 175, "age": 30, "gender": "male", "activity": "moderate"}'
```

---

## 🎨 Features

| Feature | Description |
|---------|-------------|
| 💬 **AI Chat** | Contextual chat with IBM Granite, supports conversation history |
| 📊 **Nutrition Dashboard** | Real-time macros, calorie targets, animated stats |
| 📅 **7-Day Meal Planner** | Personalised plans by cuisine, diet type, and goal |
| ⚖️ **BMI Calculator** | BMI + BMR + TDEE with visual gauge and AI advice |
| 👨‍👩‍👧 **Family Profiles** | Multi-member diet plans with age-appropriate nutrition |
| 🔬 **Meal Analyser** | Calorie & macro breakdown for any described meal |
| 🌙 **Dark Mode** | One-click dark/light mode toggle, persisted in localStorage |
| 📱 **Mobile Responsive** | Full mobile support with bottom tab navigation |
| ⚡ **Demo Mode** | Works without Watsonx credentials (smart fallback responses) |

---

## 🚀 Production Deployment

### Option A: Gunicorn (Linux/Mac)

```bash
gunicorn -w 4 -b 0.0.0.0:5000 app:app
```

### Option B: Docker

```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY . .
RUN pip install --no-cache-dir -r requirements.txt
EXPOSE 5000
CMD ["gunicorn", "-w", "4", "-b", "0.0.0.0:5000", "app:app"]
```

```bash
docker build -t nutribot .
docker run -p 5000:5000 --env-file .env nutribot
```

### Option C: IBM Code Engine

```bash
# Install IBM Cloud CLI + Code Engine plugin
ibmcloud login --apikey $IBM_API_KEY
ibmcloud ce project select --name my-project
ibmcloud ce app create \
  --name nutribot \
  --image docker.io/yourusername/nutribot \
  --port 5000 \
  --env-from-secret nutribot-secrets
```

### Option D: Render / Railway

1. Push to GitHub
2. Connect repo to [Render](https://render.com) or [Railway](https://railway.app)
3. Set environment variables in the platform dashboard
4. Deploy — both platforms auto-detect Flask apps

---

## 🔒 Security Notes

- ✅ Never commit `.env` to git (add it to `.gitignore`)
- ✅ Change `FLASK_SECRET_KEY` to a long random string in production
- ✅ Set `FLASK_DEBUG=False` in production
- ✅ Use HTTPS in production (Nginx reverse proxy recommended)
- ✅ IBM API key is loaded from environment, never exposed to the frontend

---

## 🛠️ Troubleshooting

| Problem | Solution |
|---------|----------|
| `Module not found` | Run `pip install -r requirements.txt` in your venv |
| `Watsonx connection failed` | Check `IBM_API_KEY` and `WATSONX_PROJECT_ID` in `.env` |
| `Port 5000 in use` | Change `PORT=5001` in `.env` or kill the process |
| Blank page in browser | Check browser console; ensure Flask is running |
| Demo mode only | Set `IBM_API_KEY` + `WATSONX_PROJECT_ID` in `.env` and restart |

---

## 📄 License

MIT License — feel free to use, modify, and distribute.

---

*Built with ❤️ using IBM Watsonx.ai + IBM Granite + Python Flask*
