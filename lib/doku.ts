import crypto from "crypto"

const DOKU_BASE_URL = "https://api.doku.com"
const DOKU_SANDBOX_URL = "https://api-sandbox.doku.com"

function getBaseUrl() {
  const isSandbox = (process.env.DOKU_SANDBOX || "").toLowerCase().replace(/['"]/g, "").trim() === "true"
  return isSandbox ? DOKU_SANDBOX_URL : DOKU_BASE_URL
}

function generateRequestId() {
  return crypto.randomUUID()
}

function generateTimestamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
}

function generateSignatureAndDigest({
  clientId,
  requestId,
  requestTimestamp,
  requestTarget,
  body,
  secretKey,
}: {
  clientId: string
  requestId: string
  requestTimestamp: string
  requestTarget: string
  body: string
  secretKey: string
}) {
  const digest = body
    ? crypto.createHash("sha256").update(body, "utf8").digest("base64")
    : ""

  const componentToSign = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${requestTimestamp}`,
    `Request-Target:${requestTarget}`,
    digest ? `Digest:${digest}` : "",
  ]
    .filter(Boolean)
    .join("\n")

  const signature = crypto
    .createHmac("sha256", secretKey)
    .update(componentToSign, "utf8")
    .digest("base64")

  return {
    signature: `HMACSHA256=${signature}`,
    digest,
    componentToSign,
  }
}

function generateSignature(params: {
  clientId: string
  requestId: string
  requestTimestamp: string
  requestTarget: string
  body: string
  secretKey: string
}) {
  return generateSignatureAndDigest(params).signature
}

export async function createQrisOrder(params: {
  orderId: string
  amount: number // in IDR
  email: string
  name: string
  description: string
  invoiceId?: string
  appUrl?: string
}) {
  const clientId = (process.env.DOKU_CLIENT_ID || "").trim()
  const secretKey = (process.env.DOKU_SECRET_KEY || "").trim()
  const baseUrl = getBaseUrl()

  const requestId = generateRequestId()
  const requestTimestamp = generateTimestamp()
  const requestTarget = "/checkout/v1/payment"

  const appUrl =
    params.appUrl ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")

  const returnUrl = params.invoiceId
    ? `${appUrl}/member/invoices/${params.invoiceId}`
    : `${appUrl}/member`

  const body = JSON.stringify({
    order: {
      invoice_number: params.orderId,
      line_items: [
        {
          name: params.description,
          price: params.amount,
          quantity: 1,
        },
      ],
      amount: params.amount,
      currency: "IDR",
      callback_url: returnUrl, // Back to Merchant link
      callback_url_result: returnUrl, // Link on result page
      auto_redirect: true, // Otomatis redirect setelah dibayar
    },
    customer: {
      name: params.name || params.email,
      email: params.email,
    },
    payment: {
      payment_due_date: 60, // minutes
      payment_method_types: ["QRIS"], // Hanya tampilkan metode QRIS
    },
  })

  const { signature, digest, componentToSign } = generateSignatureAndDigest({
    clientId,
    requestId,
    requestTimestamp,
    requestTarget,
    body,
    secretKey,
  })

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Client-Id": clientId,
    "Request-Id": requestId,
    "Request-Timestamp": requestTimestamp,
    Signature: signature,
  }
  if (digest) {
    headers["Digest"] = digest
  }

  const response = await fetch(`${baseUrl}${requestTarget}`, {
    method: "POST",
    headers,
    body,
  })

  if (!response.ok) {
    const err = await response.text()
    console.error(`[DOKU] Failed request to: ${baseUrl}${requestTarget} | Client ID: ${clientId}`)
    console.error(`[DOKU] Component to sign:\n${componentToSign}\n---`)
    console.error(`[DOKU] Request Headers sent:`, headers)
    throw new Error(`DOKU API error: ${err}`)
  }

  const data = await response.json()
  console.log("[DOKU] Order creation successful:", JSON.stringify(data))
  return data as {
    response?: {
      payment?: { url?: string; expired_date?: string }
      order?: { invoice_number?: string }
      payment_url?: string
      expired_time?: string
    }
    payment?: { url?: string; expired_date?: string }
    order?: { invoice_number?: string }
  }
}

export function verifyDokuCallback(body: string, headers: Record<string, string>): boolean {
  const secretKey = (process.env.DOKU_SECRET_KEY || "").trim()
  const clientId = (process.env.DOKU_CLIENT_ID || "").trim()

  const requestId = headers["request-id"]
  const requestTimestamp = headers["request-timestamp"]
  const requestTarget = "/api/doku/callback"
  const signature = headers["signature"]

  if (!requestId || !requestTimestamp || !signature) return false

  const expected = generateSignature({
    clientId,
    requestId,
    requestTimestamp,
    requestTarget,
    body,
    secretKey,
  })

  return expected === signature
}

export async function checkDokuOrderStatus(orderId: string) {
  const clientId = (process.env.DOKU_CLIENT_ID || "").trim()
  const secretKey = (process.env.DOKU_SECRET_KEY || "").trim()
  const baseUrl = getBaseUrl()
  const requestId = generateRequestId()
  const requestTimestamp = generateTimestamp()
  const requestTarget = `/orders/v1/status/${orderId}`

  const { signature } = generateSignatureAndDigest({
    clientId,
    requestId,
    requestTimestamp,
    requestTarget,
    body: "",
    secretKey,
  })

  const headers = {
    "Client-Id": clientId,
    "Request-Id": requestId,
    "Request-Timestamp": requestTimestamp,
    "Signature": signature,
  }

  try {
    const res = await fetch(`${baseUrl}${requestTarget}`, {
      method: "GET",
      headers,
    })

    if (!res.ok) {
      const errText = await res.text()
      console.error(`[DOKU Check Status] Failed for ${orderId}: ${res.status} ${errText}`)
      return null
    }

    const data = await res.json()
    console.log(`[DOKU Check Status] Result for ${orderId}:`, JSON.stringify(data))
    return data as {
      transaction?: { status?: string; payment_channel?: string; date?: string }
      order?: { invoice_number?: string; amount?: number; status?: string }
    }
  } catch (err: any) {
    console.error("[DOKU Check Status] Exception:", err)
    return null
  }
}

