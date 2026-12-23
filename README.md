# Obrix — Intelligent Location Intelligence Platform

<div align="center">

![Obrix Banner](https://img.shields.io/badge/Obrix-Location%20Intelligence-315CF5?style=for-the-badge&logo=compass&logoColor=white)

**AI-powered geospatial analytics and multi-factor decision engine for smarter commercial site selection.**

[![Django](https://img.shields.io/badge/Django-6.0-092E20?style=flat-square&logo=django&logoColor=white)](https://www.djangoproject.com/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![PostGIS](https://img.shields.io/badge/PostGIS-3.4%20%2F%203.6-336791?style=flat-square&logo=postgresql&logoColor=white)](https://postgis.net/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

<br />

🚀 **Live:** [https://obrix-13-205-178-107.sslip.io](https://obrix-13-205-178-107.sslip.io)

</div>

---

## 📌 What it does

Pick a place on the map and a business type. Obrix measures what is around that place, scores it from 0 to 100 and explains the score.

- **Analyze**: score for a pharmacy, cafe, stationery shop or grocery, with the reasons, nearby places and competitors.
- **Compare**: two places side by side. Differences under 3 points are shown as too close to call.
- **Ask Obrix**: a chat about the analysed place, using the stored measurements.
- **Reports**: a written report you can print or save as PDF.
- **Saved locations** and a dashboard of earlier analyses.

**What it does not know:** rent, footfall, income and prices. Shops missing from OpenStreetMap are missing here too, and in India many small shops are. "No competitors mapped" is not the same as "no competitors". Always visit a site before deciding.

---

## 🏗️ How it works

```mermaid
graph LR
    Browser["React app"] -->|HTTPS| Caddy
    Caddy --> Django["Django API"]
    Django --> DB[("PostgreSQL + PostGIS<br/>users, analyses, map data, cache")]
    Django -->|places outside the stored area| Overpass["Overpass API"]
    Django -->|place search| Photon["Photon / Nominatim"]
    Django -->|reports, chat| Groq
```

1. **Map data.** The Ahmedabad and Gandhinagar area (83,689 features) is stored in the database, so analyses there need no outside service. Other places are read live from OpenStreetMap through several Overpass servers and then cached. If none answers, the user sees an error with a retry button, never an invented score.
2. **Score.** `backend/intelligence/scoring` turns distances and counts into factor scores and weighs them per business type (`business_profiles.py`). No AI is involved in the score.
3. **AI.** Groq writes the report and answers questions from the stored facts. The grade is calculated, not chosen by the model.

| Layer | Used |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Leaflet, Zustand, Three.js (landing page only) |
| Backend | Python 3.12+, Django 6, Django REST Framework, SimpleJWT, GeoDjango |
| Data | PostgreSQL 16+ with PostGIS 3, also used as the cache |
| AI | Groq: `openai/gpt-oss-120b`, falls back to `openai/gpt-oss-20b` |
| Hosting | AWS EC2 (ARM), Caddy, S3, Systems Manager, CloudFormation |

---

## 📂 Project Structure

```
backend/
  apps/            accounts, analysis, locations, reports, ai
  config/          settings (base, development, test, production) and URLs
  core/            errors, rate limits, paging
  intelligence/    geo/ collects map data, scoring/ calculates scores
  data/seed/       stored map data for Ahmedabad and Gandhinagar
  tests/
frontend/src/      pages, components, store, services, lib
deploy/
  stack.yaml       AWS resources: server, storage, alarm, budget
  release.sh       build, upload, install, roll back
  server/          what runs on the server
```

---

## 🚀 Run it on your computer

**With Docker:** `docker compose up --build`, then open http://localhost:5173. Put `GROQ_API_KEY=...` in a `.env` file next to `docker-compose.yml` for reports and chat.

**Without Docker** you need Node.js 20+, Python 3.12+ and PostgreSQL 16+ with PostGIS.

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate            # Linux and macOS: source .venv/bin/activate
pip install -r requirements/development.txt -c requirements/constraints.txt
cp .env.example .env              # fill in SECRET_KEY and the database login
python manage.py migrate
python manage.py createcachetable
python manage.py load_osm_seed
python manage.py runserver
```

```bash
cd frontend
npm install
npm run dev                       # http://localhost:5173, passes /api to port 8000
```

All settings are explained in `backend/.env.example`.

---

## ☁️ Deploy to AWS

The live site runs in `ap-south-1` as the CloudFormation stack `obrix`.

```bash
deploy/release.sh                          # build and release; goes back by itself if unhealthy
deploy/release.sh --rollback               # return to the previous release
deploy/release.sh --run "journalctl -u obrix -n 50 --no-pager"   # look at the server
```

- **Secrets** are SecureString parameters under `/obrix/prod/` in Systems Manager: `SECRET_KEY`, `DB_PASSWORD`, `GROQ_API_KEY`, `ADMIN_PASSWORD`. After changing `SECRET_KEY`, `DB_PASSWORD` or `GROQ_API_KEY`, run a release. `ADMIN_PASSWORD` is only used when the admin account is first created.
- **Admin:** `/admin/`, account `admin@obrix.local`.
- **Backups:** every night to the stack's S3 bucket under `backups/`, kept 14 days. To restore, create a link with `aws s3 presign`, download the file on the server and load it with `pg_restore`.
- **Costs:** about $14 a month before credits. The budget `obrix-monthly` sends an email at 50, 80 and 100% of $15.
- **Own domain:** point an A record at the server's address, replace the `Domain` output in `deploy/stack.yaml`, update the stack and release.

---

## 📡 API Reference

Base path: `/api/v1/`

Protected endpoints require header: `Authorization: Bearer <access_token>`

### 🔐 Authentication (`/api/v1/auth/`)
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/auth/register/` | Register new user account | Public |
| `POST` | `/auth/login/` | Login and receive JWT access & refresh tokens | Public |
| `POST` | `/auth/logout/` | Invalidate the refresh token | Public |
| `POST` | `/auth/token/refresh/` | Refresh expired JWT access token | Public |
| `GET` | `/auth/me/` | Retrieve authenticated user profile | Token |

### 🧭 Analysis & Scoring (`/api/v1/analysis/`)
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/analysis/` | Submit location analysis (coords, business type, radius) | Token |
| `GET` | `/analysis/` | List past user analysis requests | Token |
| `GET` | `/analysis/{id}/` | Retrieve full analysis with scores, POIs & factors | Token |
| `GET` | `/analysis/weights/` | List custom business weighting configurations | Token |
| `POST` | `/analysis/weights/` | Create or update custom category weights | Token |

### 🤖 AI Copilot & Insights (`/api/v1/ai/`)
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/ai/report/` | Generate full AI site intelligence report | Token |
| `POST` | `/ai/chat/` | Send message to AI location advisor | Token |
| `GET` | `/ai/conversations/` | List user AI chat conversations | Token |
| `POST` | `/ai/conversations/` | Start a new AI advisory conversation | Token |
| `GET` | `/ai/conversations/{id}/messages/` | Retrieve conversation message history | Token |

### 📍 Saved Locations & Reports (`/api/v1/locations/` & `/api/v1/reports/`)
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/locations/` | List saved location bookmarks | Token |
| `GET` | `/geocode/?q=` | Search for a place by name | Token |
| `POST` | `/locations/` | Bookmark an analyzed location | Token |
| `DELETE` | `/locations/{id}/` | Remove a saved location | Token |
| `GET` | `/reports/` | List generated site summary reports | Token |
| `GET` | `/reports/{id}/` | Retrieve report details | Token |

---

## 🎯 Supported Business Categories

Obrix features specialized spatial suitability scoring profiles tuned for:

1. ☕ **Cafe & Quick Service Restaurant**:
   - Focus: High foot traffic, college/office proximity, public transit access (Metro/Bus), and moderate competitor clustering.
2. 💊 **Pharmacy & Healthcare Store**:
   - Focus: Proximity to hospitals, clinics, and diagnostic centres, high residential density, and minimal direct pharmacy saturation.
3. 📚 **Stationery & Bookstore**:
   - Focus: High student population catchment (schools, colleges, coaching institutions) and road accessibility.
4. 🛒 **Grocery & Supermarket**:
   - Focus: High surrounding residential and apartment density, nearby complementary commercial anchors (banks, parks), and dedicated parking.

---

## 🧪 Testing

```bash
cd backend && python -m pytest             # needs PostgreSQL with PostGIS
cd frontend && npm run lint && npm run build
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE) — developed as a comprehensive Location Intelligence & Geospatial Analytics Platform.
