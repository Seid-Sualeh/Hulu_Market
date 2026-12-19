import type { WebhookRequest, WebhookResponse } from "./webhook.js";

export function handleHealthRequest(
  request: WebhookRequest,
  response: WebhookResponse
): void {
  response.statusCode = request.method === "GET" ? 200 : 405;
  if (request.method !== "GET") response.setHeader("Allow", "GET");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(
    JSON.stringify({ status: request.method === "GET" ? "ok" : "method_not_allowed" })
  );
}
