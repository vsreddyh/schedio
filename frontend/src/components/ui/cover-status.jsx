import { useEffect, useRef, useState } from "react";

// Cover art streams from GridFS, which can stall on a wedged connection: a
// stalled <img> never fires onError, so without a watchdog the card keeps a
// blank cover forever (#182: complete=false, naturalWidth=0). Treat "not
// loaded within the grace period" as failed so every consumer falls back to
// its placeholder (initials/Plogo) instead of rendering blank.
export function useCoverStatus(cover, timeoutMs = 10000) {
  const [failed, setFailed] = useState(false);
  const timer = useRef(null);
  useEffect(() => {
    setFailed(false);
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (cover) {
      timer.current = setTimeout(() => {
        timer.current = null;
        setFailed(true);
      }, timeoutMs);
    }
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [cover, timeoutMs]);
  return {
    showCover: Boolean(cover) && !failed,
    markCoverLoaded: () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    },
    markCoverFailed: () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      setFailed(true);
    },
  };
}
