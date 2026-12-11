#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${GITHUB_REPO:-aemarcos/FlingEngine}"
BRANCH="main"
WORK="$HOME/FlingEngine_053_GITHUB_$(date +%Y%m%d_%H%M%S)"
OUT="$HOME/FlingEngine_053_APK"

command -v gh >/dev/null 2>&1 || { echo "Falta gh: pkg install gh -y"; exit 1; }
command -v git >/dev/null 2>&1 || { echo "Falta git: pkg install git -y"; exit 1; }
gh auth status || exit 1

echo "=== COMPROBANDO FIRMA ESTABLE DE ANDROID ==="
SECRET_NAMES="$(gh secret list --repo "$REPO" --json name --jq '.[].name')" || exit 1
NEED_KEY=0
for secret in FLINGENGINE_KEYSTORE_BASE64 FLINGENGINE_KEYSTORE_PASSWORD; do
  if ! printf '%s\n' "$SECRET_NAMES" | grep -qx "$secret"; then NEED_KEY=1; fi
done
if [[ "$NEED_KEY" == 1 ]]; then
  command -v keytool >/dev/null 2>&1 || pkg install -y openjdk-21
  command -v openssl >/dev/null 2>&1 || pkg install -y openssl-tool
  command -v keytool >/dev/null 2>&1 || { echo "Falta keytool después de instalar openjdk-21."; exit 1; }
  command -v openssl >/dev/null 2>&1 || { echo "Falta openssl después de instalar openssl-tool."; exit 1; }
  KEY_DIR="$HOME/.config/flingengine"
  KEYSTORE="$KEY_DIR/flingengine-ci.jks"
  mkdir -p "$KEY_DIR"
  chmod 700 "$KEY_DIR"
  STORE_PASS="$(openssl rand -hex 24)"
  rm -f "$KEYSTORE"
  keytool -genkeypair -noprompt -keystore "$KEYSTORE" \
    -storetype PKCS12 -storepass "$STORE_PASS" -keypass "$STORE_PASS" -alias flingengine \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=FlingEngine Android, OU=Development, O=FlingEngine, L=Santo Domingo, ST=DN, C=DO"
  chmod 600 "$KEYSTORE"
  KEY_B64="$(base64 "$KEYSTORE" | tr -d '\n')"
  printf '%s' "$KEY_B64" | gh secret set FLINGENGINE_KEYSTORE_BASE64 --repo "$REPO"
  printf '%s' "$STORE_PASS" | gh secret set FLINGENGINE_KEYSTORE_PASSWORD --repo "$REPO"
  unset KEY_B64 STORE_PASS
  echo "Firma estable creada y guardada en GitHub Secrets."
else
  echo "Ya existe una firma estable en GitHub Secrets."
fi

echo "=== CLONANDO $REPO ==="
git -c http.version=HTTP/1.1 clone --depth 1 "https://github.com/${REPO}.git" "$WORK"

# Replace tracked project files but retain the cloned .git directory.
find "$WORK" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$ROOT/." "$WORK/"
cd "$WORK"
chmod +x gradlew publish-build-termux.sh capture-game-crash-termux.sh

USER_GH="$(gh api user --jq .login)"
USER_ID="$(gh api user --jq .id)"
git config user.name "$USER_GH"
git config user.email "${USER_ID}+${USER_GH}@users.noreply.github.com"
git add -A
if git diff --cached --quiet; then
  echo "No hay cambios para subir."
  exit 1
fi

git commit -m "FlingEngine 0.5.3 session and native game stability"
git push origin "$BRANCH"
SHA="$(git rev-parse HEAD)"

RUN_ID=""
for i in $(seq 1 30); do
  RUN_ID="$(gh run list --repo "$REPO" --workflow android-build.yml --branch "$BRANCH" \
    --limit 20 --json databaseId,headSha \
    --jq ".[] | select(.headSha == \"$SHA\") | .databaseId" 2>/dev/null | head -n 1)"
  [[ -n "$RUN_ID" ]] && break
  sleep 3
done

if [[ -z "$RUN_ID" ]]; then
  echo "No pude consultar la ejecución desde Termux. Revisa:"
  echo "https://github.com/$REPO/actions"
  exit 1
fi

echo "=== COMPILANDO APK EN GITHUB (RUN $RUN_ID) ==="
if ! gh run watch "$RUN_ID" --repo "$REPO" --exit-status; then
  gh run view "$RUN_ID" --repo "$REPO" --log-failed || true
  exit 1
fi

mkdir -p "$OUT"
gh run download "$RUN_ID" --repo "$REPO" \
  --name FlingEngine-v0.5.3-debug-apk --dir "$OUT"
echo "=== APK ==="
find "$OUT" -type f -name '*.apk' -print
