#!/usr/bin/env bash
# Copertina itch (630x500) + screenshot (960x720), audio muto. Usa agent-browser (headless) sulla build locale.
# Uscita: itch/cover.png, itch/out/screenshots/*.png
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/itch/out/screenshots"
mkdir -p "$OUT"
bun run build >/dev/null
bunx serve dist -l 5187 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; agent-browser close >/dev/null 2>&1 || true' EXIT
until curl -s -o /dev/null localhost:5187/; do sleep 0.5; done
ab() { agent-browser "$@" >/dev/null; }

# copertina: logo e frutti del titolo, niente interfaccia
ab set viewport 630 500
ab open http://localhost:5187/
ab eval 'localStorage.setItem("cc-muted","1"); 1'
ab open "http://localhost:5187/?cover"
sleep 3
ab eval 'const s=document.createElement("style"); s.textContent="#hud,.tag,.cta,#title-board{display:none!important} .logo{margin-top:20px!important} .logo span{font-size:96px!important}"; document.head.append(s); document.activeElement.blur(); 1'
sleep 0.5
ab screenshot "$PWD/itch/cover.png"

ab set viewport 960 720
ab open http://localhost:5187/
sleep 3
ab eval 'document.activeElement.blur(); 1'
ab screenshot "$OUT/01-titolo.png"
ab open "http://localhost:5187/?bot"
for i in 1 2 3 4 5 6; do sleep 1.4; ab screenshot "$OUT/0$((i + 1))-gioco.png"; done
ls "$OUT"
