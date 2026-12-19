Zentra Radio — bundled music
============================

All MP3 files in this folder are excerpts of tracks by Kevin MacLeod
(incompetech.com), licensed under Creative Commons: By Attribution 4.0
(http://creativecommons.org/licenses/by/4.0/). 37 tracks, grouped into 12
curated stations in six categories (see frontend/src/lib/radio.ts).

Each file is trimmed to a 100-110 second excerpt with a 3-second fade-out and
transcoded to stereo MP3 (96-112 kbps), with title/artist metadata tags set.
Attribution is shown in-app (Audio Studio station cards and Now Playing,
bottom bar station panel, Settings > درباره) as:

  "{title}" Kevin MacLeod (incompetech.com)
  / Licensed under Creative Commons: By Attribution 4.0 License
  / http://creativecommons.org/licenses/by/4.0/

Full inventory and source URLs: docs/THIRD_PARTY_ASSETS.md
Research and licensing decision: docs/RADIO_RESEARCH.md

Do not hotlink or stream from third-party services: SomaFM's terms forbid
third-party clients, Lofi Girl is a closed platform, and this folder exists
so the radio needs no network.
