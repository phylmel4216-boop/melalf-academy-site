# Melalf Cyber Academy v5.0

Book-style academy: **11 books, 630 chapters, 4,320 pages**.
- 8 cybersecurity books (600 chapters, 7 pages each) plus new **Termux Mastery**, **Kotlin Programming** and **Backend Engineering** books (10 chapters each, 4 pages each).
- Pick a book, then a chapter, then flip through pages with Previous/Next. Progress and quiz scores are saved in the browser.
- **Terminal tab**: a safe *simulated* Kali/Termux shell (ls, cd, cat, echo, mkdir, grep, pipes, `>` redirects, pkg/apt, git, nmap/ping/curl against a synthetic lab only). It never runs real OS commands or touches real networks.

## Run (Termux)
`cd web && python -m http.server 8080` then open http://127.0.0.1:8080

## Android app
Open in Android Studio. `web/` is bundled as assets and served by WebViewAssetLoader (offline, no file:// access).

## Push to GitHub
`bash scripts/push-to-github.sh REPO_NAME` (after `gh auth login`).
