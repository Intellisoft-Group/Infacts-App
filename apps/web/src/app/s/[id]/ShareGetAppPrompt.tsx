"use client";

import { useCallback, useEffect, useState } from "react";

const PLAY_DEFAULT = "https://play.google.com/store/apps/details?id=com.infacts.reader";
const SESSION_KEY = "infacts_share_get_app_dismissed";

type Props = {
  storyId: string;
  playUrl?: string;
  appStoreUrl?: string;
};

function isMobileUa() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export default function ShareGetAppPrompt({ storyId, playUrl, appStoreUrl }: Props) {
  const [open, setOpen] = useState(false);
  const play = playUrl && playUrl !== "#" ? playUrl : PLAY_DEFAULT;
  const appStore = appStoreUrl && appStoreUrl !== "#" ? appStoreUrl : "";

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === "1") return;
    } catch {
      /* private mode */
    }
    if (isMobileUa()) setOpen(true);
  }, []);

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    setOpen(false);
  }, []);

  const openAppOrPrompt = useCallback(() => {
    const deep = `infacts://app/story/${storyId}`;
    const started = Date.now();
    window.location.href = deep;
    window.setTimeout(() => {
      // If still on this page after a beat, deep link likely failed — show store prompt.
      if (Date.now() - started < 2200 && document.visibilityState === "visible") {
        setOpen(true);
      }
    }, 900);
  }, [storyId]);

  return (
    <>
      <button type="button" className="sw-open" onClick={openAppOrPrompt}>
        Open app
      </button>

      {open && (
        <div className="sw-prompt" role="dialog" aria-modal="true" aria-labelledby="sw-prompt-title">
          <button type="button" className="sw-prompt-backdrop" aria-label="Dismiss" onClick={dismiss} />
          <div className="sw-prompt-sheet">
            <div className="sw-prompt-handle" aria-hidden="true" />
            <h2 id="sw-prompt-title">Get the Infacts app</h2>
            <p>Read this story and more from your area — install Infacts Reader.</p>
            <div className="sw-prompt-actions">
              <a className="sw-prompt-primary" href={play} rel="noopener noreferrer">
                Get it on Google Play
              </a>
              {appStore ? (
                <a className="sw-prompt-secondary" href={appStore} rel="noopener noreferrer">
                  App Store
                </a>
              ) : null}
              <button type="button" className="sw-prompt-ghost" onClick={dismiss}>
                Continue on web
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
