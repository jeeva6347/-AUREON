# AUREON

Static website for a fictional luxury watch collection. Run `python -m http.server 8000` in this directory and open http://localhost:8000.

Select **Explore the watch** to enter the five-chapter tour. Scroll to move through the animation in either direction, or use the chapter buttons, arrows, or timeline to choose a position. With reduced motion enabled, the tour starts in manual mode and offers a scroll animation toggle.

The tour draws all 240 native 1920 × 1080 source frames as you scroll. It starts with native WebCodecs frame packets or exact WebP images. On connections that can sustain a background download, it also preloads the original H.264 clip and hands off at the frame already on the canvas. Data Saver keeps the image renderer. The canvas is sized for the display and device pixel ratio. Run `python scripts/prepare-watch.py` to regenerate the packet index, source packets, and lossless files with FFmpeg.

The email form is a local demonstration. The site represents a fictional concept collection.
