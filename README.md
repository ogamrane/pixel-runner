# 🏃 Pixel Runner Pet

A retro, pixel-art **training companion** inspired by Tamagotchi.

Your pet reacts to your running rhythm: when training is consistent, it thrives; when recovery is needed, it asks for rest. The app connects to Garmin Connect (through a local backend), fetches training signals, and maps them to pet mood/stats.

![Pixel Runner Pet UI](./docs/screenshot.png)

> No screenshot yet? Remove or replace the image path above before publishing.

---

## ✨ Features

- 🎮 Pixel-art runner pet with animated stride and mood states
- 📉 Real-time pet lifecycle (fuel, morale, energy, legs, health)
- 🏃 Running-focused actions: Fuel Up, Easy Run, Intervals, Long Run, Recovery, Sleep
- ⌚ Garmin Connect sync via local Node backend
- 🧠 Training adaptation logic (progressing / maintaining / recovering / detraining)
- 💾 Local persistence (pet continues between sessions)
- 🖥️ Desktop packaging via **Tauri**

---

## 🧱 Tech Stack

- Frontend: HTML, CSS, Vanilla JavaScript
- Backend: Node.js + Express
- Garmin integration: `garmin-connect`
- Desktop: Tauri (Rust)

---

## 🚀 Quick Start (Web)

### 1) Install dependencies

```bash
npm install
```

### 2) Run server

```bash
PORT=4312 npm start
```

### 3) Open app

Visit: `http://localhost:4312`

---

## 🖥️ Desktop App (Tauri)

### Dev mode

```bash
npm run tauri:dev
```

### Build macOS app bundle

```bash
npm run tauri:build
```

Build output is generated under:
`src-tauri/target/release/bundle/`

---

## 🔐 Security & Privacy Notes

- Garmin credentials are sent only to your local backend (`localhost`).
- Do **not** commit credentials, token JSON, or personal data files.
- This repository includes a `.gitignore` and `.env.example` to help avoid leaks.
- Before publishing, review git history for accidental secrets.

### Recommended pre-publish checks

```bash
# Show what will be committed
git status

# Inspect staged content
git diff --staged

# Optional: quick secret pattern scan
grep -RIn "password\|oauth\|token\|secret\|api[_-]key" . --exclude-dir=node_modules --exclude-dir=src-tauri/target
```

---

## 🗂️ Project Structure

```text
.
├── index.html
├── styles.css
├── script.js
├── server.js
├── package.json
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/main.rs
└── scripts/
    └── build-desktop-assets.js
```

---

## 🛠️ Troubleshooting

### Port already in use

If `3000` or `4312` is busy, run on another port:

```bash
PORT=4321 npm start
```

Then update `src-tauri/tauri.conf.json` `devUrl` accordingly for `tauri:dev`.

### Rust version issues during Tauri build

If cargo reports unsupported Rust versions, align Tauri crate versions in `src-tauri/Cargo.toml` and regenerate lockfile.

---

## 🧭 Roadmap Ideas

- Weekly plan mode (base/build/peak/taper)
- Pet evolution by consistency streaks
- Better trend charts for training load + recovery
- Optional secure token storage via OS keychain

---

## 🤝 Contributing

PRs and ideas are welcome.

If you open a PR:
1. Keep changes small and focused.
2. Include clear reproduction/validation steps.
3. Avoid committing generated binaries or local secrets.

---

## 📄 License

Choose and add a license file before publishing publicly (MIT is common for projects like this).
