# <LB/> LOKI_BOT — by LOKESH B

**Your Intelligence. Amplified.** An AI learning-and-productivity workspace: chat, study assistant, document summarizer, quiz lab, career intelligence and content studio, with a futuristic "Neural Observatory" interface.

![Landing](docs/screenshot-landing.png)
![Chat](docs/screenshot-chat.png)
![Dashboard](docs/screenshot-dashboard.png)

## What this is, and what it is not
LOKI_BOT is the **application around a language model**: an agent loop, tools, web search with citations, memory, projects, image/file understanding and a polished UI. The *intelligence* comes from the model you connect (Groq, Gemini, OpenRouter, OpenAI, Anthropic, or a local Ollama model). It will be as capable as that model; it is not itself a model and does not match frontier systems on its own. Without a key it falls back to the clearly-labelled demo engine.

## Honest status: demo mode vs live AI

| Mode | When | What you get |
|---|---|---|
| **Live AI** | `AI_PROVIDER`, `AI_MODEL` and `AI_API_KEY` set on the server | Real model answers (streaming). Badge shows provider/model. |
| **Demo engine** | No key, or static site | A **rule-based local engine** (no language model). Handles 16 concept explanations, 8 quiz topics, extractive summaries, quizzes cloze-generated from your own text, heuristic resume scoring and templated content. Anything outside its knowledge is refused with a clear message, never invented. Every demo output is labelled **DEMO ENGINE**. |

Live AI needs your own provider key and may cost money or have free-tier limits; check your provider's current pricing.

## Agent features (live mode)
- **Web search with citations**: the model decides when to search (Web: auto), or you force it (Web: always). Answers carry numbered `[n]` citations and source cards. Providers: Tavily, Brave, SearXNG, or keyless DuckDuckGo (unofficial, best-effort).
- **Tools the model can call**: `web_search`, `fetch_url` (SSRF-safe page reader), `calculator` (exact), `get_datetime`, `run_code` (sandboxed JavaScript, off by default in production), `memory_save` / `memory_forget`, `save_note`. Every tool step is shown in the chat.
- **Memory**: durable facts the assistant may save or you add; fully editable on the Memory page; secrets and card numbers are refused; can be switched off.
- **Projects**: instructions + reference files (PDF, DOCX, TXT, code) applied to every chat in the project, with retrieval over the files.
- **Images and files in chat**: attach, paste or drop images (needs a vision-capable model and `AI_VISION=true` where not automatic) and PDF/DOCX/TXT/code files.
- Voice dictation and read-aloud (browser support varies), Markdown export of any conversation.
If the model or provider rejects tool calling, LOKI_BOT tells you and answers without tools. Free tiers change: check your provider's current model names and limits before choosing one.

## Features (all verified in a real browser, see Testing)
- **Landing page** with animated particle network, scroll reveal, tilt, and a live preview (chat / quiz / summary) running the demo engine.
- **Dashboard**: real stats, streak (timezone-safe), 12-week activity heatmap, quiz-score trend, recent activity, quick actions.
- **AI Chat**: multi-turn, streaming, stop, regenerate, rename/delete/search history, copy/save, quality controls (simpler, more detail, examples, step-by-step, summary, table, bullets), follow-up suggestions, safe markdown + code highlighting.
- **Study Assistant**: beginner / intermediate / advanced / exam modes.
- **Document Summarizer**: PDF, DOCX, TXT (extracted without external libraries; scanned/encrypted PDFs are reported honestly, no OCR). Short/detailed summaries, key points, definitions, actions, questions, long-document chunking, and document Q&A.
- **Quiz Lab**: MCQ / true-false / short answer, timer, navigation, scoring, explanations, review, history, retake.
- **Career Intelligence**: resume feedback, skill-gap, roadmap, projects, interview practice with evaluation (advisory only).
- **Content Studio**: 8 content types x 5 tones, edit, copy, regenerate, save.
- **Knowledge Base**, **Settings**, **Profile**, **Ctrl/Cmd+K command palette**, notifications, dark/light/system themes (persisted), reduced-motion toggle, responsive layout, skip link and ARIA labels.

## Quick start
Requires **Node 22.13+** (uses built-in `node:sqlite`). No npm install needed: zero dependencies.
```bash
cp .env.example .env     # optional, add AI settings
npm start                # http://localhost:3000   (landing: /, app: /app.html)
npm test                 # 43 backend tests
```
### Static site only
Open `public/index.html` by double-click (or host the `public/` folder anywhere). The demo engine and in-browser PDF/DOCX extraction run client-side; data is kept in localStorage. No accounts or live AI in this mode.

## Configuring a live AI provider
Set in `.env` (server side only; keys never reach the browser):
| Provider | `AI_PROVIDER` | Example `AI_MODEL` |
|---|---|---|
| OpenAI | `openai` | `gpt-4o-mini` |
| Groq | `groq` | `llama-3.3-70b-versatile` |
| Gemini (OpenAI-compatible) | `gemini` | `gemini-2.0-flash` |
| OpenRouter | `openrouter` | any model id |
| Ollama (local, no key) | `ollama` | `llama3.2` |
| Anthropic | `anthropic` | a current Claude model id |
| Any compatible endpoint | `custom` + `AI_BASE_URL` | n/a |

Model names change over time; use the ones in your provider's docs.

## Architecture
```
server.js            HTTP server, static files
src/config.js        env + provider presets
src/routes.js        REST + SSE API
src/db.js            SQLite (users, conversations, messages, notes, documents, quizzes, activity, prefs)
src/auth.js          scrypt passwords, HMAC-signed HttpOnly cookies
src/http-utils.js    headers/CSP, CORS+CSRF, rate limiter, body limits
src/services/ai/     provider adapters (OpenAI-compatible, Anthropic), prompts, output validation, demo provider
public/js/           core.js, demo-engine.js, extract-core.js (shared with Node), UI + views
```
Guests store data in localStorage; logged-in users store it in SQLite on the server.

## API
`GET /api/health` · `POST /api/ai/agent` (SSE: tokens, tool steps, sources, memory/note events) · `POST /api/ai/{chat,study,summarize,quiz,career,content}` (chat/study support `stream:true` SSE) · `POST /api/documents/extract` · `POST /api/auth/{register,login,logout}` · `GET|PUT /api/auth/me` · `GET /api/data/:collection` (conversations, messages, notes, documents, quizzes, activity, prefs, projects) · `PUT|DELETE /api/data/:collection/:id` · `DELETE /api/data` · `GET /api/export` · `POST /api/account/delete`.
AI errors are classified (auth, rate_limit, timeout, upstream, bad_request, network, invalid_output, empty) and never leak upstream bodies.

## Security
Server-side keys; input validation and size limits; per-IP rate limits (api/ai/auth); CSP + security headers; CORS allow-list and origin check; scrypt hashing; HttpOnly SameSite cookies; HTML-escaped markdown rendering; upload checks (extension, signature, size) with nothing stored; path-traversal guard. Set a strong `SESSION_SECRET` in production.

## Testing
- `npm test`: 57 tests (incl. agent loop, tool calling for OpenAI-compatible and Anthropic, SSRF guard, sandbox escape attempts, vision, memory/projects, search providers via fake servers) (core, extraction incl. Flate/CID PDFs and DOCX, demo engine, API, streaming, live mode via fake upstream, errors, accounts, persistence, rate limits, CORS/CSRF).
- `tests/e2e/*.js`: Playwright browser scripts. `agent-ui.js` starts its own server with a fake AI provider and fake search server and checks streaming steps, citations, images, files, memory, projects, stop, errors and mobile layout. The others (flows, uploads, theme, accounts) need a running server (`PORT=3111 node server.js`).
- **Not verified**: calls to real providers (OpenAI, Groq, Gemini, Anthropic, Tavily, Brave, DuckDuckGo) could not be made from the build sandbox (no internet). They are tested against protocol-accurate fakes, so check your first live run.

## Deploy to Render
`render.yaml` is included. Add `AI_*` secrets in the dashboard. **SQLite needs a persistent disk**: the blueprint mounts one at `/var/data` and sets `DB_PATH=/var/data/loki_bot.db` (paid instance). Without a disk, account data is lost on redeploy.

## Known limitations
Demo engine is not a language model. Agent quality depends on the connected model; small local models may call tools poorly. No OCR for scanned PDFs. Google Fonts load from the web (falls back to system fonts offline). Resume and career output is advisory.

© LOKESH B
