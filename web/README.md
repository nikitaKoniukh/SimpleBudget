# SyncMonth Web

React + TypeScript + Vite PWA for the family budget. Same Firebase project as the Flutter app (`simplebudget-family`).

```bash
cd web
npm install
npm run dev          # http://localhost:5173  (add ?demo for sample data without signing in)
npm test             # budget logic tests
npm run build        # → web/dist, served by Firebase Hosting
firebase deploy --only hosting   # from the repo root
```

- Sign-in: Google only.
- Languages: Russian, English, Hebrew (RTL). Layout uses logical CSS properties (`ms-`, `pe-`, `start-`…).
- Data: **read-only** view of the v1 Flutter collections until the v2 migration (see plan in the PR).
- Theme: "Sage" tokens from the SyncMonth design system, in `src/index.css`.
