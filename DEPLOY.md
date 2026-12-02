# HaniaION deployment checklist

Production runs on **Google Cloud Run** at `https://gps.hania360.com`, deployed from `main`.
(`render.yaml` is kept only as a reference for a Render deployment; it is not the production path.)

## Required environment variables

| Name | Purpose |
|---|---|
| `EARTHDATA_USERNAME`, `EARTHDATA_PASSWORD` | Download BRDC from NASA CDDIS (required) |
| `DATABASE_URL` | PostgreSQL (Neon) history, monitor state, Push subscriptions |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push (generate with `python scripts/generate_vapid_keys.py`; never commit the private key) |
| `CRON_SECRET` | Same value in Cloud Run and GitHub Actions secret `CRON_SECRET` |
| `ADMIN_SECRET` | Protects `/api/admin/*` |
| `APP_VERSION` | Optional; defaults to the Android version name |

Without `DATABASE_URL` and Push keys the main page and manual extraction still work.

## Release steps

1. Merge to `main`; CI (`ci.yml`) must be green.
2. Deploy to Cloud Run. Do not set a minimum instance count if you want to stay inside the free request-based allowance.
3. Run **Monitor BRDC source** manually once and confirm it succeeds. If the scheduled run ever fails, it opens (or updates) an issue titled "BRDC monitor failing".
4. Verify `/api/health`, `/api/monitor/status`, `/download/android`, History and Push diagnostics.
5. For Android: push changes under `android/` to `main`; the **Build Android APK** workflow builds the signed APK and release.

## Local development

```bash
pip install -r requirements-dev.txt
python -m pytest
uvicorn app:app --reload
```

## Main URLs

`/` main site · `/wind` wind map and route planner · `/satellite` satellites · `/admin` admin ·
`/api/health` · `/api/history` · `/api/monitor/status`
