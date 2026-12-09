import React, { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { useRouter } from "../context/RouterContext";

export const MobilePreviewSwitch = () => {
  const { currentPath, navigate } = useRouter();
  const isInsideIframe = typeof window !== "undefined" && window.self !== window.top;

  const [isMobileView, setIsMobileView] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const iframeRef = useRef(null);

  const openMobileView = () => {
    setPreviewUrl(window.location.href);
    setIsMobileView(true);
  };

  const closeMobileView = () => {
    try {
      const nextPath = iframeRef.current?.contentWindow?.location?.pathname;
      if (nextPath && nextPath !== currentPath) {
        navigate(nextPath);
      }
    } catch {
      // ignore cross-origin check if navigated externally
    }
    setIsMobileView(false);
  };

  useEffect(() => {
    if (!isMobileView) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") setIsMobileView(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileView]);

  if (isInsideIframe) return null;

  return (
    <>
      {isMobileView && (
        <div
          className="mobile-preview-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau tampilan mobile"
        >
          <div className="mobile-preview-device">
            <iframe
              ref={iframeRef}
              src={previewUrl}
              title="Pratinjau Tampilan Mobile Apotek Hadinata"
              className="mobile-preview-iframe"
            />
          </div>
        </div>
      )}

      <div className="mobile-switch-dock" role="group" aria-label="Ganti tampilan Desktop atau Mobile">
        <button
          type="button"
          className={`mobile-switch-btn ${!isMobileView ? "is-active" : ""}`}
          onClick={() => (isMobileView ? closeMobileView() : null)}
          aria-pressed={!isMobileView}
        >
          <Monitor size={15} />
          <span>Desktop</span>
        </button>
        <button
          type="button"
          className={`mobile-switch-btn ${isMobileView ? "is-active" : ""}`}
          onClick={() => (!isMobileView ? openMobileView() : null)}
          aria-pressed={isMobileView}
        >
          <Smartphone size={15} />
          <span>Mobile</span>
        </button>
      </div>
    </>
  );
};
