import { useCallback, useEffect, useRef, useState } from "react";
import { MUSIC_PREVIEW_URLS, type PreviewStyle } from "@/lib/music";

/**
 * Plays the 5-second music preview clips, one at a time, only after a tap.
 * Render `<audio ref={audioRef} onEnded={onEnded} />` once; call `toggle(id)`
 * from the Listen buttons and `stop()` when leaving the picker.
 */
export function useMusicPreview() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestRef = useRef(0);
  const [playingId, setPlayingId] = useState<PreviewStyle | null>(null);

  const stop = useCallback(() => {
    requestRef.current++;
    const a = audioRef.current;
    if (a) {
      a.pause();
      a.currentTime = 0;
    }
    setPlayingId(null);
  }, []);

  const toggle = useCallback(
    (id: PreviewStyle) => {
      const a = audioRef.current;
      if (!a) return;
      if (playingId === id) {
        stop();
        return;
      }
      const request = ++requestRef.current;
      a.pause();
      a.src = MUSIC_PREVIEW_URLS[id];
      a.currentTime = 0;
      setPlayingId(id);
      Promise.resolve(a.play()).catch(() => {
        // Ignore rejections from a play() that a newer tap already replaced.
        if (requestRef.current === request) setPlayingId(null);
      });
    },
    [playingId, stop],
  );

  const onEnded = useCallback(() => setPlayingId(null), []);

  // Never keep playing after the picker goes away.
  useEffect(() => () => audioRef.current?.pause(), []);

  return { audioRef, playingId, toggle, stop, onEnded };
}
