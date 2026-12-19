export interface TelegramThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  header_bg_color?: string;
  accent_text_color?: string;
  section_bg_color?: string;
  section_header_text_color?: string;
  subtitle_text_color?: string;
}

export interface TelegramBackButton {
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

export interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  onEvent?: (eventType: "themeChanged", eventHandler: () => void) => void;
  offEvent?: (eventType: "themeChanged", eventHandler: () => void) => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  openTelegramLink?: (url: string) => void;
  themeParams?: TelegramThemeParams;
  colorScheme?: "light" | "dark";
  BackButton?: TelegramBackButton;
  platform?: string;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  return window.Telegram?.WebApp ?? null;
}

export function supportsTelegramBackButton(
  telegram: Pick<TelegramWebApp, "BackButton" | "version" | "isVersionAtLeast"> | null
): boolean {
  if (!telegram?.BackButton) return false;
  if (telegram.isVersionAtLeast) return telegram.isVersionAtLeast("6.1");
  if (!telegram.version) return true;

  const [major, minor] = telegram.version.split(".").map(Number);
  return Number.isFinite(major) && Number.isFinite(minor) &&
    (major > 6 || (major === 6 && minor >= 1));
}

function validThemeColor(color: string | undefined, fallback: string): string {
  return color && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)
    ? color
    : fallback;
}

export function getTelegramThemeVariables(
  themeParams: TelegramThemeParams = {},
  colorScheme: "light" | "dark" = "dark"
): Record<string, string> {
  const isLight = colorScheme === "light";
  const fallback = isLight
    ? {
        bg: "#F4F5F7",
        surface: "#FFFFFF",
        raised: "#EEF1F5",
        header: "#FFFFFF",
        text: "#1B1F24",
        muted: "#667085",
        goldText: "#795E08",
        buttonText: "#0B0F17",
      }
    : {
        bg: "#0B0F17",
        surface: "#121826",
        raised: "#151E30",
        header: "#0B0F17",
        text: "#F1F5F9",
        muted: "#94A3B8",
        goldText: "#D4AF37",
        buttonText: "#0B0F17",
      };

  const text = validThemeColor(themeParams.text_color, fallback.text);
  const surface = validThemeColor(
    themeParams.section_bg_color || themeParams.secondary_bg_color,
    fallback.surface
  );

  return {
    "--mini-bg": validThemeColor(themeParams.bg_color, fallback.bg),
    "--mini-surface": surface,
    "--mini-surface-raised": validThemeColor(
      themeParams.secondary_bg_color || themeParams.section_bg_color,
      fallback.raised
    ),
    "--mini-header-bg": validThemeColor(themeParams.header_bg_color, fallback.header),
    "--mini-text": text,
    "--mini-heading": validThemeColor(themeParams.section_header_text_color, text),
    "--mini-muted": validThemeColor(
      themeParams.subtitle_text_color || themeParams.hint_color,
      fallback.muted
    ),
    "--mini-gold-text": fallback.goldText,
    "--mini-border": `color-mix(in srgb, ${text} 14%, transparent)`,
    "--mini-link": validThemeColor(
      themeParams.link_color || themeParams.accent_text_color,
      fallback.goldText
    ),
    "--mini-button-color": validThemeColor(themeParams.button_color, "#D4AF37"),
    "--mini-button-text": validThemeColor(themeParams.button_text_color, fallback.buttonText),
  };
}

export function applyTelegramTheme(
  telegram: Pick<TelegramWebApp, "themeParams" | "colorScheme"> | null
): void {
  const root = document.documentElement;
  const colorScheme = telegram?.colorScheme || "dark";
  root.dataset.telegramTheme = colorScheme;
  root.style.colorScheme = colorScheme;

  for (const [name, value] of Object.entries(
    getTelegramThemeVariables(telegram?.themeParams, colorScheme)
  )) {
    root.style.setProperty(name, value);
  }
}

export function openExternalWebsite(url: string): void {
  const tg = getTelegramWebApp();
  if (tg?.openLink) {
    tg.openLink(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function openTelegramShare(shareUrl: string): void {
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
    return;
  }
  window.open(shareUrl, "_blank", "noopener,noreferrer");
}
