#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")"
echo "Abre en tu navegador: http://127.0.0.1:8080"
python -m http.server 8080
