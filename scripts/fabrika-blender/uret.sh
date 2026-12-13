#!/usr/bin/env bash
# Tek varlığı baştan üretir: model betiği -> .blend, AO + gölge bake -> ham GLB, meshopt -> public/fabrika/<ad>.glb
# Kullanım (site kökünden): bash scripts/fabrika-blender/uret.sh <betik.py> <kok> <ad> [ao] [ornek] [golge] [betik argümanı]
# Örnek: bash scripts/fabrika-blender/uret.sh robot.py ROB rob-kaynak 1024 256 1 kaynak
# Aynı anda tek Blender çalışır; adımlar sırayla.
set -euo pipefail
B="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
D="scripts/fabrika-blender"
BETIK="$1"; KOK="$2"; AD="$3"; AO="${4:-1024}"; ORNEK="${5:-256}"; GOLGE="${6:-1}"; ARG="${7:-}"
"$B" --background --factory-startup --python "$D/$BETIK" -- "cikti=$AD" $ARG > "$D/cikti/$AD-model.log" 2>&1 || { tail -30 "$D/cikti/$AD-model.log"; exit 1; }
grep -E "TOPLAM|kaydedildi" "$D/cikti/$AD-model.log" || true
"$B" --background --factory-startup "$D/$AD.blend" --python "$D/aktar.py" -- "kok=$KOK" "ad=$AD" "ao=$AO" "ornek=$ORNEK" "golge=$GOLGE" > "$D/cikti/$AD-aktar.log" 2>&1 || { tail -30 "$D/cikti/$AD-aktar.log"; exit 1; }
grep -E "AO bake|Gölge bake|GLB ham|Traceback|Error" "$D/cikti/$AD-aktar.log" || true
npx --no-install gltf-transform meshopt "$D/cikti/$AD-ham.glb" "public/fabrika/$AD.glb" > "$D/cikti/$AD-meshopt.log" 2>&1 || { tail -20 "$D/cikti/$AD-meshopt.log"; exit 1; }
ls -la "public/fabrika/$AD.glb"
