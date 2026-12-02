# Third-party licenses

## Music

GifSpark can add a short background track to the final MP4. Both tracks are by Kevin MacLeod and are used under the Creative Commons Attribution 4.0 license. The credit is shown on the Legal page (`/legal#music-credits`), next to the music picker, and written into the metadata of every final MP4 that uses the track.

| Style | Track | Source | Downloaded | File in repo | SHA-256 |
|---|---|---|---|---|---|
| Cheerful | "Pinball Spring" | incompetech.com | 2026-12-01 | `render-worker/audio/cheerful-pinball-spring.mp3` | `481cb04facdc75769ec2ab30b5bf5016ce9949dbdb56930364630cc47eb012f2` |
| Chill | "Carefree" | incompetech.com | 2026-12-01 | `render-worker/audio/chill-carefree.mp3` | `8433b770a630d9b1594fd484442c677907ece899a4d149954cd2e74fd733e311` |

Credits (exact text):

```
"Pinball Spring" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0 License
http://creativecommons.org/licenses/by/4.0/

"Carefree" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0 License
http://creativecommons.org/licenses/by/4.0/
```

License: <http://creativecommons.org/licenses/by/4.0/>

Preview clips: the app plays these exact 5-second excerpts before the user chooses a track. They're stored as `public/audio/preview-cheerful.mp3` and `public/audio/preview-chill.mp3`, made by `render-worker/scripts/make-previews.mjs`, with the same credit in their MP3 tags.

Changes made: a 5-second excerpt is trimmed (Pinball Spring from 0:17, Carefree from 0:00), its level set to about -16 LUFS and a short fade added, then mixed under the generated video. Settings are in `render-worker/tracks.json`.
