#!/bin/sh
# Regenerate the two checked-in platform assets when the approved PNG changes.
# Only this export step uses ImageMagick and macOS iconutil.
set -eu
cd "$(dirname "$0")/../assets/notch/icons"
source_png=Toda.icon/Assets/Toda.png
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
setdir="$tmp/Toda.iconset"
mkdir "$setdir"
for size in 16 32 128 256 512; do
    for scale in 1 2; do
        suffix=""
        if [ "$scale" = 2 ]; then suffix="@2x"; fi
        edge=$((size * scale))
        magick "$source_png" -resize "${edge}x${edge}" -strip "PNG32:$setdir/icon_${size}x${size}${suffix}.png"
    done
done
iconutil -c icns "$setdir" -o "$tmp/Toda.icns"
magick "$source_png" -strip -define icon:auto-resize=256,128,96,64,48,40,32,24,20,16 "$tmp/Toda.ico"
mv "$tmp/Toda.icns" "$tmp/Toda.ico" .
