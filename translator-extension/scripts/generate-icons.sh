#!/bin/bash

# Generate PNG icons from SVG
# Requires ImageMagick: brew install imagemagick

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ICONS_DIR="$SCRIPT_DIR/../assets/icons"

cd "$ICONS_DIR"

if command -v convert &> /dev/null; then
    echo "Generating icons..."
    convert -background none icon.svg -resize 16x16 icon16.png
    convert -background none icon.svg -resize 32x32 icon32.png
    convert -background none icon.svg -resize 48x48 icon48.png
    convert -background none icon.svg -resize 128x128 icon128.png
    echo "Icons generated successfully!"
else
    echo "ImageMagick not found. Please install it:"
    echo "  macOS: brew install imagemagick"
    echo "  Ubuntu: sudo apt-get install imagemagick"
    echo ""
    echo "Or manually convert icon.svg to PNG files:"
    echo "  - icon16.png (16x16)"
    echo "  - icon32.png (32x32)"
    echo "  - icon48.png (48x48)"
    echo "  - icon128.png (128x128)"
fi
