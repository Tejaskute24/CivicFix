# CivicFix Frontend

React + TypeScript + Vite web application for CivicFix.

## Setup

```bash
npm install
npm run dev
```

The dev server starts on `http://localhost:3000` and proxies `/api` requests to the backend.

In production (e.g. Vercel), set:
- `VITE_API_BASE_URL` — Backend origin without trailing slash or `/api` (e.g. `https://your-api.onrender.com`).

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Run `tsc --noEmit && vite build`
- `npm run preview` — Preview the production build locally

## Folder Structure

```text
frontend/
├── public/hero/          # Hero background image
└── src/
    ├── core/             # API client, AuthContext, Navbar, Toast, shared types
    └── features/
        ├── admin/        # AdminDashboard & adminService
        ├── analytics/    # CityAnalyticsView & analyticsService
        ├── auth/         # AuthPage & authService
        ├── authority/    # AuthorityTriage, AISimilarityViewer, authorityService
        ├── complaints/   # CitizenDashboard, ComplaintDetailView, CreateComplaintModal
        ├── home/         # LandingPage
        ├── map/          # LiveMapView & InteractiveMap (Leaflet)
        ├── ratna/        # RatnaView & ratnaService
        └── settings/     # SettingsView & settingsService
```
