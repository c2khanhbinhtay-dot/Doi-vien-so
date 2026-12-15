#!/usr/bin/env bash
# Đóng gói bản Windows: build web → Electron → gắn icon → bộ cài NSIS + bản chạy ngay (zip)
set -e
cd "$(dirname "$0")"
(cd ../web && npx vite build)
rm -rf app release && cp -r ../web/dist app
sed -i 's/"win": { "icon"/"win": { "signAndEditExecutable": false, "icon"/' package.json
npx electron-builder --win dir --x64
sed -i 's/"signAndEditExecutable": false, //' package.json
rm -f release/win-unpacked/resources/app-update.yml
node set-icon.mjs "release/win-unpacked/Doi Vien So.exe" icon.ico
mv "release/win-unpacked/Doi Vien So.exe" release/win-unpacked/DoiVienSo.exe
N=$(ls -d ~/.cache/electron-builder/nsis-3.0.4.1/nsis-*/ | head -1)
NSISDIR=$N "$N/linux/makensis" -V2 installer.nsi
(cd release && rm -rf DoiVienSo && cp -r win-unpacked DoiVienSo && zip -qr9 DoiVienSo-Portable-1.5.0.zip DoiVienSo)
ls -la release/*.exe release/*.zip
