export type FetchLike = typeof fetch;

export interface InlineKeyboardButton {
  text: string;
  url?: string;
  callback_data?: string;
  web_app?: { url: string };
}

export interface ReplyKeyboardButton {
  text: string;
}

export interface TelegramReplyMarkup {
  inline_keyboard?: InlineKeyboardButton[][];
  keyboard?: ReplyKeyboardButton[][];
  resize_keyboard?: boolean;
  is_persistent?: boolean;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: {
      id: number;
      type: string;
    };
    text?: string;
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: {
      chat: {
        id: number;
      };
    };
  };
}

export interface BotCommand {
  command: string;
  description: string;
}

export class TelegramApiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchLike;
  private readonly requestTimeoutMs?: number;

  constructor(botToken: string, fetchFn: FetchLike = fetch, requestTimeoutMs?: number) {
    this.baseUrl = `https://api.telegram.org/bot${botToken}`;
    this.fetchFn = fetchFn;
    this.requestTimeoutMs = requestTimeoutMs;
  }

  private async call<T>(
    method: string,
    payload?: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<T> {
    const timeoutSignal =
      this.requestTimeoutMs === undefined
        ? undefined
        : AbortSignal.timeout(this.requestTimeoutMs);
    const requestSignal =
      signal && timeoutSignal
        ? AbortSignal.any([signal, timeoutSignal])
        : signal ?? timeoutSignal;
    const res = await this.fetchFn(`${this.baseUrl}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: requestSignal,
    });

    const data = (await res.json()) as {
      ok: boolean;
      result?: T;
      description?: string;
      error_code?: number;
    };

    if (!res.ok || !data.ok) {
      throw new Error(
        `Telegram API ${method} failed (${data.error_code ?? res.status}): ${data.description || "Unknown error"}`
      );
    }

    return data.result as T;
  }

  async getMe(): Promise<{ id: number; username?: string; first_name: string }> {
    return this.call("getMe");
  }

  async deleteWebhook(dropPendingUpdates = false): Promise<boolean> {
    return this.call("deleteWebhook", { drop_pending_updates: dropPendingUpdates });
  }

  async setMyCommands(commands: BotCommand[]): Promise<boolean> {
    return this.call("setMyCommands", { commands });
  }

  async setMyDescription(description: string): Promise<boolean> {
    return this.call("setMyDescription", { description });
  }

  async setMyShortDescription(shortDescription: string): Promise<boolean> {
    return this.call("setMyShortDescription", { short_description: shortDescription });
  }

  async setChatMenuButton(miniAppUrl: string, text = "Open Hulu Market"): Promise<boolean> {
    return this.call("setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text,
        web_app: { url: miniAppUrl },
      },
    });
  }

  async getUpdates(offset: number, timeoutSeconds: number, signal?: AbortSignal): Promise<TelegramUpdate[]> {
    return this.call(
      "getUpdates",
      {
        offset,
        timeout: timeoutSeconds,
        allowed_updates: ["message", "callback_query"],
      },
      signal
    );
  }

  async sendMessage(params: {
    chatId: number;
    text: string;
    replyMarkup?: TelegramReplyMarkup;
    disableWebPagePreview?: boolean;
  }): Promise<unknown> {
    return this.call("sendMessage", {
      chat_id: params.chatId,
      text: params.text,
      parse_mode: "HTML",
      disable_web_page_preview: params.disableWebPagePreview ?? false,
      reply_markup: params.replyMarkup,
    });
  }

  async sendPhoto(params: {
    chatId: number;
    photoUrl: string;
    caption: string;
    replyMarkup?: TelegramReplyMarkup;
  }): Promise<unknown> {
    return this.call("sendPhoto", {
      chat_id: params.chatId,
      photo: params.photoUrl,
      caption: params.caption,
      parse_mode: "HTML",
      reply_markup: params.replyMarkup,
    });
  }

  async answerCallbackQuery(callbackQueryId: string, text?: string): Promise<boolean> {
    return this.call("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      text,
    });
  }
}
