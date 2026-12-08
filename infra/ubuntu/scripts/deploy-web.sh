#!/bin/sh

# Atomically replaces the served Flutter web build for one environment.
set -eu

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <build_dir> <dev|prod>" >&2
  exit 1
fi

BUILD_DIR=$1
TARGET_ENV=$2
WEB_ROOT=${WEB_ROOT:-/opt/zakupy/web}

case "$TARGET_ENV" in
  dev|prod) ;;
  *)
    echo "Unknown environment: $TARGET_ENV" >&2
    exit 1
    ;;
esac

if [ ! -f "$BUILD_DIR/index.html" ]; then
  echo "No index.html in $BUILD_DIR" >&2
  exit 1
fi

TARGET_DIR="$WEB_ROOT/$TARGET_ENV"
mkdir -p "$WEB_ROOT"
chmod 755 "$WEB_ROOT"

rm -rf "$TARGET_DIR.new" "$TARGET_DIR.old"
cp -R "$BUILD_DIR" "$TARGET_DIR.new"
chmod -R a+rX "$TARGET_DIR.new"

if [ -d "$TARGET_DIR" ]; then
  mv "$TARGET_DIR" "$TARGET_DIR.old"
fi
mv "$TARGET_DIR.new" "$TARGET_DIR"
rm -rf "$TARGET_DIR.old"

echo "Deployed web build to $TARGET_DIR"
