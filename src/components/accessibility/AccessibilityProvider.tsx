"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type FontStep = 90 | 100 | 112 | 125;

interface AccessibilityContextValue {
  fontScale: FontStep;
  highContrast: boolean;
  increaseFont: () => void;
  decreaseFont: () => void;
  resetFont: () => void;
  toggleHighContrast: () => void;
}

const FONT_STEPS: FontStep[] = [90, 100, 112, 125];
const STORAGE_KEY_FONT = "camara_a11y_font";
const STORAGE_KEY_CONTRAST = "camara_a11y_contrast";

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);

export function AccessibilityProvider({ children }: { children: React.ReactNode }) {
  const [fontScale, setFontScale] = useState<FontStep>(100);
  const [highContrast, setHighContrast] = useState(false);

  useEffect(() => {
    try {
      const savedFont = Number(window.localStorage.getItem(STORAGE_KEY_FONT));
      if (FONT_STEPS.includes(savedFont as FontStep)) {
        setFontScale(savedFont as FontStep);
      }
      const savedContrast = window.localStorage.getItem(STORAGE_KEY_CONTRAST) === "true";
      setHighContrast(savedContrast);
    } catch {
      // Ignora erro de localStorage em navegação restrita
    }
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty("--font-scale", `${fontScale}%`);
    try {
      window.localStorage.setItem(STORAGE_KEY_FONT, String(fontScale));
    } catch {
      // noop
    }
  }, [fontScale]);

  useEffect(() => {
    if (highContrast) {
      document.documentElement.setAttribute("data-contrast", "high");
    } else {
      document.documentElement.removeAttribute("data-contrast");
    }
    try {
      window.localStorage.setItem(STORAGE_KEY_CONTRAST, String(highContrast));
    } catch {
      // noop
    }
  }, [highContrast]);

  const increaseFont = () => {
    setFontScale((prev) => {
      const idx = FONT_STEPS.indexOf(prev);
      return idx < FONT_STEPS.length - 1 ? FONT_STEPS[idx + 1] : prev;
    });
  };

  const decreaseFont = () => {
    setFontScale((prev) => {
      const idx = FONT_STEPS.indexOf(prev);
      return idx > 0 ? FONT_STEPS[idx - 1] : prev;
    });
  };

  const resetFont = () => setFontScale(100);
  const toggleHighContrast = () => setHighContrast((prev) => !prev);

  return (
    <AccessibilityContext.Provider
      value={{
        fontScale,
        highContrast,
        increaseFont,
        decreaseFont,
        resetFont,
        toggleHighContrast,
      }}
    >
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility() {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) {
    throw new Error("useAccessibility deve ser usado dentro de AccessibilityProvider.");
  }
  return ctx;
}
