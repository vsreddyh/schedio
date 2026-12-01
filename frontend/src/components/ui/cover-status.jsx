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

// <img> with a hang watchdog and error fallback. A stalled GridFS stream
// never fires onError, so without this galleries keep broken/blank tiles
// (#182). Failed or missing sources render fallbackSrc (default /Plogo.png,
// matching the existing gallery behavior); pass fallbackSrc={null} to render
// nothing instead, revealing whatever sits underneath (e.g. initials) —
// identical to the old hide-on-error pattern, plus stall coverage. The
// fallback itself carries no error handler, so a missing placeholder cannot
// loop.
export function SafeImage({
  src,
  alt = "",
  fallbackSrc = "/Plogo.png",
  timeoutMs = 10000,
  ...imgProps
}) {
  const { showCover, markCoverLoaded, markCoverFailed } = useCoverStatus(
    src,
    timeoutMs
  );
  if (!showCover) {
    if (fallbackSrc == null) return null;
    return <img src={fallbackSrc} alt={alt} {...imgProps} />;
  }
  return (
    <img
      src={src}
      alt={alt}
      onLoad={markCoverLoaded}
      onError={markCoverFailed}
      {...imgProps}
    />
  );
}

// <video> with the same hang watchdog: without it a stalled stream leaves a
// black box (video has no useful error event for stalls). Failure hides the
// player and shows the Plogo placeholder, mirroring the existing onError
// behavior in the detail views. The fallback shares the video's className so
// reserved space (e.g. aspect-video) survives the swap.
export function SafeVideo({ src, timeoutMs = 10000, className = "h-full w-full" }) {
  const {
    showCover: showVideo,
    markCoverLoaded: markVideoReady,
    markCoverFailed: markVideoFailed,
  } = useCoverStatus(src, timeoutMs);
  if (!showVideo) {
    return (
      <img
        src="/Plogo.png"
        alt="Project video unavailable"
        className={`${className} object-contain`}
      />
    );
  }
  return (
    <video
      className={className}
      src={src}
      onLoadedData={markVideoReady}
      onError={markVideoFailed}
      controls
    />
  );
}
