import type { IncomingMessage, ServerResponse } from "node:http";
import { handleHealthRequest } from "../src/health.js";
import type { WebhookRequest, WebhookResponse } from "../src/webhook.js";

export default function health(
  request: IncomingMessage,
  response: ServerResponse
): void {
  handleHealthRequest(request as WebhookRequest, response as WebhookResponse);
}
