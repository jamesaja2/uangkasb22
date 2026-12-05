import { NextRequest } from "next/server"
import { handleQrisWebhook } from "@/app/api/webhook/qris/route"

export async function POST(req: NextRequest) {
  return handleQrisWebhook(req)
}
