import crypto from "crypto"

const GATEWAY_BASE_URL = (
  process.env.PAYMENT_GATEWAY_URL || "https://payments.jamestimothy.com"
).replace(/\/$/, "")

const GATEWAY_API_KEY =
  process.env.PAYMENT_GATEWAY_API_KEY ||
  "lcgBd74oNqAVKgyviKVgnxnGnfuQbw6J9dAqCUw9JGECrUw2OhFSyC9WSBCWbBV5kNnyyMQvF7c891tX"

export interface QrisItem {
  name: string
  qty: number
  price: number
}

export interface CreateQrisInput {
  amount: number
  external_id?: string
  customer_name?: string
  customer_email?: string
  customer_phone?: string
  items?: QrisItem[]
  notes?: string
  webhook_url?: string
  redirect_url?: string
}

export interface CreateQrisResponse {
  qris_id: string
  trx_id: string
  external_id?: string
  site?: string
  qris_url: string
  qris_code: string
  amount: number
  redirect_url?: string
  expires_at: string
  expires_in: string
}

export interface CheckPaymentResponse {
  success: boolean
  paid: boolean
  status?: "PENDING" | "PAID" | "EXPIRED" | "NOT_FOUND" | string
  transaction?: {
    transaction_id: string
    order_id: string
    amount?: number
    payer_issuer?: string
    payment_type?: string
    transaction_time?: string
  }
  message?: string
}

export async function createDynamicQris(input: CreateQrisInput): Promise<CreateQrisResponse> {
  const payload: CreateQrisInput = {
    ...input,
    amount: Math.round(input.amount),
  }

  const res = await fetch(`${GATEWAY_BASE_URL}/create-qris`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": GATEWAY_API_KEY,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  })

  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.success || !json?.data) {
    throw new Error(json?.message || json?.error || `Gagal membuat QRIS (HTTP ${res.status})`)
  }

  const data = json.data as CreateQrisResponse
  if (data.qris_id && (!data.qris_url || data.qris_url.includes("localhost") || data.qris_url.startsWith("http://"))) {
    data.qris_url = `${GATEWAY_BASE_URL}/qr/${data.qris_id}`
  }

  return data
}

/**
 * Server-to-server check: POST /check-payment (sesuai API_DOCS.md Bagian 2.E)
 */
export async function checkGatewayPayment(params: {
  trxId?: string
  qrisId?: string
  amount?: number
  startTime?: string
}): Promise<CheckPaymentResponse> {
  const body: Record<string, unknown> = {}
  if (params.trxId) body.trx_id = params.trxId
  if (params.qrisId) body.qris_id = params.qrisId
  if (typeof params.amount === "number") body.amount = Math.round(params.amount)
  if (params.startTime) body.startTime = params.startTime

  const res = await fetch(`${GATEWAY_BASE_URL}/check-payment`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": GATEWAY_API_KEY,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  })

  const json = await res.json().catch(() => null)
  if (!res.ok || !json) {
    throw new Error(json?.message || json?.error || `Gagal mengecek status pembayaran (HTTP ${res.status})`)
  }

  return json as CheckPaymentResponse
}

export function getWebhookSecret(): string | null {
  return process.env.GATEWAY_WEBHOOK_SECRET || process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET || null
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = getWebhookSecret()
  if (!secret) return false
  if (!signatureHeader) return false

  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, "")
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex")

  try {
    const a = Buffer.from(cleanSig, "hex")
    const b = Buffer.from(expected, "hex")
    if (a.length !== b.length || a.length === 0) return false
    return crypto.timingSafeEqual(a, b)
  } catch {
    return false
  }
}

export async function checkGatewayHealth() {
  const res = await fetch(`${GATEWAY_BASE_URL}/health`, {
    method: "GET",
    cache: "no-store",
  })
  return res.json()
}

export async function checkGatewayTokenStatus() {
  const res = await fetch(`${GATEWAY_BASE_URL}/token-status`, {
    method: "GET",
    headers: {
      "x-api-key": GATEWAY_API_KEY,
    },
    cache: "no-store",
  })
  return res.json()
}
