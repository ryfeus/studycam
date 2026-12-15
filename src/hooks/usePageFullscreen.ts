import { useEffect, useRef, useState } from "react";

export function usePageFullscreen() {
  const pageRef = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const page = pageRef.current!;
    const sync = () => setFull(document.fullscreenElement === page);
    page.addEventListener("fullscreenchange", sync);
    return () => page.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (!full) return;
    const page = pageRef.current!;
    let timer: number;
    function showControls() {
      page.removeAttribute("data-idle");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => page.setAttribute("data-idle", ""), 2200);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && document.fullscreenElement !== page) setFull(false);
    }
    showControls();
    page.addEventListener("pointermove", showControls);
    page.addEventListener("pointerdown", showControls);
    document.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(timer);
      page.removeAttribute("data-idle");
      page.removeEventListener("pointermove", showControls);
      page.removeEventListener("pointerdown", showControls);
      document.removeEventListener("keydown", escape);
    };
  }, [full]);

  async function toggleFull() {
    const page = pageRef.current;
    if (!page) return;
    try {
      if (document.fullscreenElement === page) {
        await document.exitFullscreen();
      } else if (!full && document.fullscreenEnabled) {
        await page.requestFullscreen();
      } else {
        setFull(!full);
      }
    } catch {
      // Fill the window if the browser refuses entry. Keep the exit control
      // available if the browser is still fullscreen after an exit attempt.
      setFull(!full || document.fullscreenElement === page);
    }
  }

  return { pageRef, full, toggleFull };
}
