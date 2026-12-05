const GATEWAY_BASE_URL = (
  process.env.PAYMENT_GATEWAY_URL || "https://payments.jamestimothy.com"
).replace(/\/$/, "")

const GATEWAY_API_KEY =
  process.env.PAYMENT_GATEWAY_API_KEY ||
  "lcgBd74oNqAVKgyviKVgnxnGnfuQbw6J9dAqCUw9JGECrUw2OhFSyC9WSBCWbBV5kNnyyMQvF7c891tX"

export interface CreateQrisResponse {
  qris_id: string
  trx_id: string
  qris_url: string
  qris_code: string
  amount: number
  expires_at: string
  expires_in: string
}

export interface CheckPaymentResponse {
  success: boolean
  paid: boolean
  transaction?: {
    transaction_id: string
    order_id: string
    amount: number
    payer_issuer?: string
    payment_type?: string
    transaction_time?: string
  }
  message?: string
}

export async function createDynamicQris(amount: number): Promise<CreateQrisResponse> {
  const res = await fetch(`${GATEWAY_BASE_URL}/create-qris`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": GATEWAY_API_KEY,
    },
    body: JSON.stringify({ amount: Math.round(amount) }),
    cache: "no-store",
  })

  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.success || !json?.data) {
    throw new Error(json?.message || json?.error || `Gagal membuat QRIS (HTTP ${res.status})`)
  }

  const data = json.data as CreateQrisResponse
  // Ensure qris_url uses the configured public HTTPS domain if gateway returns internal URL
  if (data.qris_id && (!data.qris_url || data.qris_url.includes("localhost") || data.qris_url.startsWith("http://"))) {
    data.qris_url = `${GATEWAY_BASE_URL}/qr/${data.qris_id}`
  }

  return data
}

export async function checkGatewayPayment(params: {
  amount: number
  trxId: string
  startTime?: string
}): Promise<CheckPaymentResponse> {
  const qs = new URLSearchParams({
    amount: String(Math.round(params.amount)),
    trx_id: params.trxId,
  })
  if (params.startTime) {
    qs.set("startTime", params.startTime)
  }

  const res = await fetch(`${GATEWAY_BASE_URL}/check-payment?${qs.toString()}`, {
    method: "GET",
    headers: {
      "X-Api-Key": GATEWAY_API_KEY,
    },
    cache: "no-store",
  })

  const json = await res.json().catch(() => null)
  if (!res.ok || !json) {
    throw new Error(json?.message || json?.error || `Gagal mengecek status pembayaran (HTTP ${res.status})`)
  }

  return json as CheckPaymentResponse
}

export async function checkGatewayTokenStatus() {
  const res = await fetch(`${GATEWAY_BASE_URL}/token-status`, {
    method: "GET",
    headers: {
      "X-Api-Key": GATEWAY_API_KEY,
    },
    cache: "no-store",
  })
  return res.json()
}
