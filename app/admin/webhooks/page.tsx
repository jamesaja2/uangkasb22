import { getWebhookLogs } from "@/app/actions/admin"
import WebhooksClient from "./webhooks-client"

export default async function WebhooksPage() {
  const logs = await getWebhookLogs(100)
  return <WebhooksClient initialLogs={logs} />
}
