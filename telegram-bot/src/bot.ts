import {
  BOT_DESCRIPTION,
  BOT_MENU_LABELS,
  BOT_SHORT_DESCRIPTION,
  buildAboutMessage,
  buildFallbackGuideMessage,
  buildHelpMessage,
  buildMarketplaceMessage,
  buildSecurityRedirectMessage,
  buildWelcomeMessage,
  getVerifiedWebsiteUrls,
  type VerifiedWebsiteUrls,
} from "./branding.js";
import type { BotConfig } from "./config.js";
import type {
  BotCommand,
  TelegramApiClient,
  TelegramReplyMarkup,
  TelegramUpdate,
} from "./telegramApi.js";

const SENSITIVE_OR_PAYMENT_PATTERN =
  /\b(password|passcode|otp|verification code|2fa|pin|cvv|card number|bank account|telebirr|deposit|withdraw|refund|escrow|pay now|transfer money)\b/i;

export const BOT_COMMANDS: BotCommand[] = [
  { command: "start", description: "Welcome & main menu" },
  { command: "website", description: "Visit Hulu Market website" },
  { command: "marketplace", description: "Explore the Marketplace" },
  { command: "about", description: "About Hulu Market" },
  { command: "help", description: "Open Customer Help Center" },
];

export function buildMainMenuInlineKeyboard(
  urls: VerifiedWebsiteUrls,
  miniAppUrl?: string
): TelegramReplyMarkup {
  const rows: TelegramReplyMarkup["inline_keyboard"] = [
    [
      { text: `🌐 ${BOT_MENU_LABELS.VISIT_WEBSITE}`, url: urls.home },
      { text: `🛒 ${BOT_MENU_LABELS.EXPLORE_MARKETPLACE}`, url: urls.marketplace },
    ],
    [
      { text: `ℹ️ ${BOT_MENU_LABELS.ABOUT_HULU_MARKET}`, callback_data: "menu:about" },
      { text: `📚 ${BOT_MENU_LABELS.CUSTOMER_HELP}`, url: urls.help },
    ],
  ];

  if (miniAppUrl) {
    rows.unshift([{ text: "✨ Open Hulu Market Mini App", web_app: { url: miniAppUrl } }]);
  }

  return { inline_keyboard: rows };
}

export function buildPersistentReplyKeyboard(): TelegramReplyMarkup {
  return {
    keyboard: [
      [{ text: BOT_MENU_LABELS.VISIT_WEBSITE }, { text: BOT_MENU_LABELS.EXPLORE_MARKETPLACE }],
      [{ text: BOT_MENU_LABELS.ABOUT_HULU_MARKET }, { text: BOT_MENU_LABELS.CUSTOMER_HELP }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

export class HuluMarketingBot {
  private readonly api: TelegramApiClient;
  private readonly config: BotConfig;
  private readonly urls: VerifiedWebsiteUrls;

  constructor(api: TelegramApiClient, config: BotConfig) {
    this.api = api;
    this.config = config;
    this.urls = getVerifiedWebsiteUrls(config.websiteBaseUrl);
  }

  async syncTelegramProfile(): Promise<void> {
    await this.api.setMyCommands(BOT_COMMANDS);
    await this.api.setMyShortDescription(BOT_SHORT_DESCRIPTION);
    await this.api.setMyDescription(BOT_DESCRIPTION);
    if (this.config.miniAppUrl) {
      await this.api.setChatMenuButton(this.config.miniAppUrl, "Open Hulu Market");
    }
  }

  private async sendWelcome(chatId: number): Promise<void> {
    const caption = buildWelcomeMessage(this.urls);
    const inlineMarkup = buildMainMenuInlineKeyboard(this.urls, this.config.miniAppUrl);

    try {
      await this.api.sendPhoto({
        chatId,
        photoUrl: this.config.logoUrl,
        caption,
        replyMarkup: inlineMarkup,
      });
    } catch {
      // Fallback gracefully if Telegram cannot fetch the logo image URL
      await this.api.sendMessage({
        chatId,
        text: caption,
        replyMarkup: inlineMarkup,
      });
    }

    await this.api.sendMessage({
      chatId,
      text: "Use the quick menu below anytime:",
      replyMarkup: buildPersistentReplyKeyboard(),
    });
  }

  private async sendVisitWebsite(chatId: number): Promise<void> {
    await this.api.sendMessage({
      chatId,
      text: `🌐 <b>Visit Hulu Market</b>\n\nOpen our official marketplace website:\n👉 ${this.urls.home}`,
      replyMarkup: {
        inline_keyboard: [[{ text: `🌐 ${BOT_MENU_LABELS.VISIT_WEBSITE}`, url: this.urls.home }]],
      },
    });
  }

  private async sendExploreMarketplace(chatId: number): Promise<void> {
    await this.api.sendMessage({
      chatId,
      text: buildMarketplaceMessage(this.urls),
      replyMarkup: {
        inline_keyboard: [
          [{ text: `🛒 ${BOT_MENU_LABELS.EXPLORE_MARKETPLACE}`, url: this.urls.marketplace }],
        ],
      },
    });
  }

  private async sendAbout(chatId: number): Promise<void> {
    await this.api.sendMessage({
      chatId,
      text: buildAboutMessage(this.urls),
      replyMarkup: {
        inline_keyboard: [
          [
            { text: `🌐 ${BOT_MENU_LABELS.VISIT_WEBSITE}`, url: this.urls.home },
            { text: `🛒 ${BOT_MENU_LABELS.EXPLORE_MARKETPLACE}`, url: this.urls.marketplace },
          ],
        ],
      },
    });
  }

  private async sendCustomerHelp(chatId: number): Promise<void> {
    await this.api.sendMessage({
      chatId,
      text: buildHelpMessage(this.urls),
      replyMarkup: {
        inline_keyboard: [[{ text: `📚 ${BOT_MENU_LABELS.CUSTOMER_HELP}`, url: this.urls.help }]],
      },
    });
  }

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    if (update.callback_query) {
      const cq = update.callback_query;
      await this.api.answerCallbackQuery(cq.id);
      const chatId = cq.message?.chat.id;
      if (!chatId) return;

      if (cq.data === "menu:about") {
        await this.sendAbout(chatId);
      } else if (cq.data === "menu:help") {
        await this.sendCustomerHelp(chatId);
      }
      return;
    }

    const msg = update.message;
    if (!msg || typeof msg.text !== "string") return;

    const chatId = msg.chat.id;
    const text = msg.text.trim();
    const normalized = text.split("@")[0].toLowerCase();

    if (normalized === "/start" || normalized === "start") {
      await this.sendWelcome(chatId);
      return;
    }

    if (normalized === "/website" || text === BOT_MENU_LABELS.VISIT_WEBSITE) {
      await this.sendVisitWebsite(chatId);
      return;
    }

    if (normalized === "/marketplace" || text === BOT_MENU_LABELS.EXPLORE_MARKETPLACE) {
      await this.sendExploreMarketplace(chatId);
      return;
    }

    if (normalized === "/about" || text === BOT_MENU_LABELS.ABOUT_HULU_MARKET) {
      await this.sendAbout(chatId);
      return;
    }

    if (normalized === "/help" || text === BOT_MENU_LABELS.CUSTOMER_HELP) {
      await this.sendCustomerHelp(chatId);
      return;
    }

    if (SENSITIVE_OR_PAYMENT_PATTERN.test(text)) {
      await this.api.sendMessage({
        chatId,
        text: buildSecurityRedirectMessage(this.urls),
        replyMarkup: buildMainMenuInlineKeyboard(this.urls),
      });
      return;
    }

    await this.api.sendMessage({
      chatId,
      text: buildFallbackGuideMessage(this.urls),
      replyMarkup: buildMainMenuInlineKeyboard(this.urls),
    });
  }
}
