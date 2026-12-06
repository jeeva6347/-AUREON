# AUREON

Static website for a fictional luxury watch collection. Run `python -m http.server 8000` in this directory and open http://localhost:8000.

Select **Explore the watch** to enter the five-chapter tour. Scroll to move through the animation in either direction, or use the chapter buttons, arrows, or timeline to choose a position. With reduced motion enabled, the tour starts in manual mode and offers a scroll animation toggle.

The tour uses a 9.6 MB H.264 encode with all 240 native 1920 × 1080 frames and keyframes every four frames. The progress indicator tracks delivered bytes. Once the download and first decode finish, scrolling and the timeline render exclusively from a local Blob. Cache Storage retains the versioned file for repeat visits when available. On slow connections or with Data Saver enabled, chapter navigation starts in stills mode with native lossless WebP images and a manual download option. The canvas is sized for the display and device pixel ratio.

The email form is a local demonstration. The site represents a fictional concept collection.
