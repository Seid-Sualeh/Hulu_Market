import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createTelegramWebhookHandler,
  type WebhookRequest,
  type WebhookResponse,
} from "../src/webhook.js";

type VercelRequest = IncomingMessage & { body?: unknown };

const handler = createTelegramWebhookHandler();

export default function telegramWebhook(
  request: VercelRequest,
  response: ServerResponse
): Promise<void> {
  return handler(request as WebhookRequest, response as WebhookResponse);
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "1mb",
    },
  },
};
