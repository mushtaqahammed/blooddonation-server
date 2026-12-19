import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { env } from "../config/env.js"
import {
  FUNDING_CURRENCY,
  FUNDING_DESCRIPTION,
  FUNDING_KIND,
  FUNDING_OPTION_ID,
  FUNDING_OPTION_NAME,
  FUNDING_PURPOSE,
  parseFundingAmountToMinor,
} from "../config/funding.js"
import {
  PAYMENT_OPTIONS,
  PAYMENT_TYPE_ONE_TIME,
  findPaymentOption,
} from "../config/payment-options.js"
import { getStripeClient } from "../config/stripe.js"
import { ApiError } from "../utils/api-error.js"
import {
  serializePayment,
  serializePaymentOption,
} from "../utils/serializers.js"
import {
  isValidObjectId,
  readJsonBody,
  readRequiredString,
} from "../utils/validation.js"

const PENDING_CHECKOUT_STALE_MS = 2 * 60 * 1000
const CHECKOUT_SESSION_PATTERN = /^cs_(?:test|live)_[A-Za-z0-9]+$/

let paymentIndexesPromise = null

function ensurePaymentIndexes() {
  if (!paymentIndexesPromise) {
    const { payments, stripeWebhookEvents } = collections()

    paymentIndexesPromise = Promise.all([
      payments.createIndex(
        { stripeSessionId: 1 },
        { unique: true, sparse: true }
      ),
      payments.createIndex(
        { userId: 1, optionId: 1 },
        {
          unique: true,
          partialFilterExpression: { status: "pending" },
        }
      ),
      payments.createIndex({ userId: 1, createdAt: -1 }),
      payments.createIndex({ kind: 1, status: 1, paidAt: -1 }),
      stripeWebhookEvents.createIndex(
        { processedAt: 1 },
        { expireAfterSeconds: 30 * 24 * 60 * 60 }
      ),
    ])
      .then(() => undefined)
      .catch((error) => {
        paymentIndexesPromise = null
        throw error
      })
  }

  return paymentIndexesPromise
}

function logStripeError(context, error) {
  console.error(context, {
    type: error?.type,
    code: error?.code,
    statusCode: error?.statusCode,
    requestId: error?.requestId,
  })
}

function mapStripeError(error, fallbackMessage) {
  if (error instanceof ApiError) {
    return error
  }

  logStripeError("Stripe request failed:", error)

  if (
    error?.type === "StripeAuthenticationError" ||
    error?.type === "StripePermissionError"
  ) {
    return new ApiError(
      503,
      "Online payments are temporarily unavailable. Please try again later.",
      "PAYMENTS_UNAVAILABLE"
    )
  }

  if (error?.type === "StripeRateLimitError") {
    return new ApiError(
      429,
      "Too many payment requests. Please wait a moment and try again.",
      "RATE_LIMITED"
    )
  }

  if (error?.type === "StripeInvalidRequestError") {
    return new ApiError(
      400,
      "Unable to start checkout for this payment option.",
      "CHECKOUT_REQUEST_INVALID"
    )
  }

  return new ApiError(502, fallbackMessage, "CHECKOUT_FAILED")
}

function parseUserId(user) {
  if (!user?.id || !isValidObjectId(user.id)) {
    throw new ApiError(
      401,
      "You must be signed in to continue.",
      "UNAUTHORIZED"
    )
  }

  return new ObjectId(user.id)
}

function paymentIntentIdFromSession(session) {
  if (typeof session.payment_intent === "string") {
    return session.payment_intent
  }

  if (session.payment_intent && typeof session.payment_intent.id === "string") {
    return session.payment_intent.id
  }

  return null
}

function validatePaidSession(payment, session) {
  if (session.amount_total !== payment.amount) {
    throw new Error(
      "Stripe checkout session amount does not match the payment record."
    )
  }

  const sessionCurrency =
    typeof session.currency === "string"
      ? session.currency.toLowerCase()
      : ""

  if (sessionCurrency !== payment.currency) {
    throw new Error(
      "Stripe checkout session currency does not match the payment record."
    )
  }

  const metadataPaymentId = session.metadata?.paymentId

  if (
    metadataPaymentId !== undefined &&
    metadataPaymentId !== payment._id.toString()
  ) {
    throw new Error(
      "Stripe checkout session metadata does not match the payment record."
    )
  }

  const metadataUserId = session.metadata?.userId

  if (
    metadataUserId !== undefined &&
    metadataUserId !== payment.userId.toString()
  ) {
    throw new Error(
      "Stripe checkout session user metadata does not match the payment record."
    )
  }

  const metadataOptionId = session.metadata?.optionId

  if (
    metadataOptionId !== undefined &&
    metadataOptionId !== payment.optionId
  ) {
    throw new Error(
      "Stripe checkout session option metadata does not match the payment record."
    )
  }

  const metadataKind = session.metadata?.kind

  if (
    metadataKind !== undefined &&
    payment.kind !== undefined &&
    metadataKind !== payment.kind
  ) {
    throw new Error(
      "Stripe checkout session kind metadata does not match the payment record."
    )
  }
}

async function markPaymentPaid(payment, session, eventCreated) {
  validatePaidSession(payment, session)

  const { payments } = collections()
  const now = new Date()
  const eventDate =
    typeof eventCreated === "number" && Number.isFinite(eventCreated)
      ? new Date(eventCreated * 1000)
      : null
  const paidAt =
    payment.paidAt ??
    (eventDate && !Number.isNaN(eventDate.getTime()) ? eventDate : now)

  await payments.updateOne(
    { _id: payment._id, status: { $ne: "paid" } },
    {
      $set: {
        status: "paid",
        stripePaymentIntentId: paymentIntentIdFromSession(session),
        paidAt,
        updatedAt: now,
      },
    }
  )

  return payments.findOne({ _id: payment._id })
}

async function markPaymentExpired(payment, eventCreated) {
  const { payments } = collections()
  const now = new Date()
  const eventDate =
    typeof eventCreated === "number" && Number.isFinite(eventCreated)
      ? new Date(eventCreated * 1000)
      : now

  await payments.updateOne(
    { _id: payment._id, status: "pending" },
    {
      $set: {
        status: "expired",
        expiredAt: eventDate,
        updatedAt: now,
      },
    }
  )

  return payments.findOne({ _id: payment._id })
}

async function markPaymentFailed(payment, eventCreated) {
  const { payments } = collections()
  const now = new Date()
  const eventDate =
    typeof eventCreated === "number" && Number.isFinite(eventCreated)
      ? new Date(eventCreated * 1000)
      : now

  await payments.updateOne(
    { _id: payment._id, status: "pending" },
    {
      $set: {
        status: "failed",
        failedAt: eventDate,
        updatedAt: now,
      },
    }
  )

  return payments.findOne({ _id: payment._id })
}

async function applyPaidSession(session, eventCreated) {
  const { payments } = collections()
  const payment = await payments.findOne({
    stripeSessionId: session.id,
  })

  if (!payment) {
    return null
  }

  if (session.payment_status !== "paid") {
    return payment
  }

  return markPaymentPaid(payment, session, eventCreated)
}

async function applyFailedSession(session, eventCreated) {
  const { payments } = collections()
  const payment = await payments.findOne({
    stripeSessionId: session.id,
  })

  if (!payment || payment.status !== "pending") {
    return payment
  }

  return markPaymentFailed(payment, eventCreated)
}

async function applyExpiredSession(session, eventCreated) {
  const { payments } = collections()
  const payment = await payments.findOne({
    stripeSessionId: session.id,
  })

  if (!payment || payment.status !== "pending") {
    return payment
  }

  return markPaymentExpired(payment, eventCreated)
}

async function processStripeEvent(event) {
  const session = event?.data?.object

  if (
    !session ||
    session.object !== "checkout.session" ||
    typeof session.id !== "string"
  ) {
    return
  }

  if (session.mode && session.mode !== "payment") {
    return
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await applyPaidSession(session, event.created)
      return
    case "checkout.session.async_payment_failed":
      await applyFailedSession(session, event.created)
      return
    case "checkout.session.expired":
      await applyExpiredSession(session, event.created)
      return
    default:
      return
  }
}

async function syncPendingPaymentWithStripe(payment) {
  if (payment.status !== "pending" || !payment.stripeSessionId) {
    return payment
  }

  let session

  try {
    session = await getStripeClient().checkout.sessions.retrieve(
      payment.stripeSessionId
    )
  } catch (error) {
    if (error instanceof ApiError) {
      return payment
    }

    logStripeError("Unable to verify Stripe checkout session:", error)
    return payment
  }

  try {
    if (session.payment_status === "paid") {
      return await markPaymentPaid(payment, session)
    }

    if (session.status === "expired") {
      return await markPaymentExpired(payment)
    }
  } catch (error) {
    console.error(
      "Unable to verify Stripe payment details:",
      error instanceof Error ? error.message : "unknown error"
    )
  }

  return payment
}

const RECONCILE_PENDING_LIMIT = 20
let fundingReconciliationPromise = null

function buildPendingFundingPaymentsFilter() {
  return {
    status: "pending",
    stripeSessionId: { $type: "string", $regex: CHECKOUT_SESSION_PATTERN },
    $or: [
      { kind: FUNDING_KIND },
      { optionId: FUNDING_OPTION_ID },
      { purpose: FUNDING_PURPOSE },
    ],
  }
}

async function reconcilePendingFundingPaymentsNow() {
  if (!env.stripeSecretKey) {
    return
  }

  const { payments } = collections()
  const pending = await payments
    .find(buildPendingFundingPaymentsFilter())
    .sort({ createdAt: -1 })
    .limit(RECONCILE_PENDING_LIMIT)
    .toArray()

  if (pending.length === 0) {
    return
  }

  await Promise.allSettled(
    pending.map(async (payment) => {
      try {
        const session = await getStripeClient().checkout.sessions.retrieve(
          payment.stripeSessionId,
          {},
          { timeout: 5000, maxNetworkRetries: 0 }
        )

        if (session.payment_status === "paid") {
          await markPaymentPaid(payment, session)
          return
        }

        if (session.status === "expired") {
          await markPaymentExpired(payment)
        }
      } catch (error) {
        if (error?.code === "resource_missing") {
          await markPaymentFailed(payment)
          return
        }

        logStripeError("Unable to reconcile Stripe funding payment:", error)
      }
    })
  )
}

/**
 * Re-verifies pending funding checkouts with Stripe so a completed payment is
 * reflected in funding totals even if the webhook or success redirect was
 * missed. Failed Stripe lookups never break dashboard reads.
 */
export async function reconcilePendingFundingPayments() {
  if (!env.stripeSecretKey) {
    return
  }

  if (!fundingReconciliationPromise) {
    fundingReconciliationPromise = reconcilePendingFundingPaymentsNow()
      .catch((error) => {
        console.error(
          "Unable to reconcile pending funding payments:",
          error instanceof Error ? error.message : error
        )
      })
      .finally(() => {
        fundingReconciliationPromise = null
      })
  }

  await fundingReconciliationPromise
}

export function listPaymentOptions() {
  return PAYMENT_OPTIONS.map(serializePaymentOption)
}

export async function listUserPayments(user) {
  const userId = parseUserId(user)
  const { payments } = collections()
  const docs = await payments
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray()

  return docs.map(serializePayment)
}

export async function getUserPayment(user, id) {
  const userId = parseUserId(user)

  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Payment record not found.", "NOT_FOUND")
  }

  const { payments } = collections()
  const payment = await payments.findOne({
    _id: new ObjectId(id),
    userId,
  })

  if (!payment) {
    throw new ApiError(404, "Payment record not found.", "NOT_FOUND")
  }

  return serializePayment(payment)
}

export async function getUserPaymentBySession(user, rawSessionId) {
  const userId = parseUserId(user)
  const sessionId =
    typeof rawSessionId === "string" ? rawSessionId.trim() : ""

  if (!CHECKOUT_SESSION_PATTERN.test(sessionId)) {
    throw new ApiError(404, "Payment record not found.", "NOT_FOUND")
  }

  const { payments } = collections()
  const payment = await payments.findOne({
    stripeSessionId: sessionId,
    userId,
  })

  if (!payment) {
    throw new ApiError(404, "Payment record not found.", "NOT_FOUND")
  }

  const current = await syncPendingPaymentWithStripe(payment)
  return serializePayment(current)
}

async function findReusablePendingCheckout(payment, option) {
  const { payments } = collections()

  if (!payment.stripeSessionId) {
    const ageMs = Date.now() - payment.createdAt.getTime()

    if (ageMs < PENDING_CHECKOUT_STALE_MS) {
      throw new ApiError(
        409,
        "A checkout session is already being prepared. Please try again in a moment.",
        "CHECKOUT_IN_PROGRESS"
      )
    }

    await payments.deleteOne({
      _id: payment._id,
      status: "pending",
      stripeSessionId: { $exists: false },
    })
    return null
  }

  let session

  try {
    session = await getStripeClient().checkout.sessions.retrieve(
      payment.stripeSessionId
    )
  } catch (error) {
    if (error?.code === "resource_missing") {
      await markPaymentFailed(payment)
      return null
    }

    throw mapStripeError(
      error,
      "Unable to verify your existing checkout session. Please try again."
    )
  }

  if (session.status === "open" && typeof session.url === "string" && session.url) {
    return { payment, checkoutUrl: session.url, reused: true }
  }

  if (session.payment_status === "paid") {
    validatePaidSession(payment, session)
    await markPaymentPaid(payment, session)
    const updated = await payments.findOne({ _id: payment._id })

    return {
      payment: updated,
      checkoutUrl: null,
      reused: true,
      alreadyPaid: true,
    }
  }

  if (session.status === "expired") {
    await markPaymentExpired(payment)
    return null
  }

  throw new ApiError(
    409,
    `Your previous ${option.name} payment is still being processed. Please check your payment history shortly.`,
    "PAYMENT_PROCESSING"
  )
}

function buildCheckoutSessionParams(user, option, paymentId) {
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: option.currency,
          unit_amount: option.amount,
          product_data: {
            name: `LifeDrop ${option.name}`,
            description: option.description,
          },
        },
      },
    ],
    client_reference_id: user.id,
    customer_email: user.email,
    metadata: {
      paymentId: paymentId.toString(),
      userId: user.id,
      optionId: option.id,
      purpose: option.purpose,
    },
    success_url: `${env.clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.clientUrl}/payment/cancel`,
  }
}

function buildFundingCheckoutSessionParams(user, amount, paymentId) {
  return {
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: FUNDING_CURRENCY,
          unit_amount: amount,
          product_data: {
            name: FUNDING_OPTION_NAME,
            description: FUNDING_DESCRIPTION,
          },
        },
      },
    ],
    client_reference_id: user.id,
    customer_email: user.email,
    metadata: {
      paymentId: paymentId.toString(),
      userId: user.id,
      optionId: FUNDING_OPTION_ID,
      purpose: FUNDING_PURPOSE,
      kind: FUNDING_KIND,
    },
    success_url: `${env.clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}&from=funding`,
    cancel_url: `${env.clientUrl}/funding?payment=cancelled`,
  }
}

async function prepareExistingFundingCheckout(existing, requestedAmount) {
  if (
    existing.amount === requestedAmount &&
    existing.currency === FUNDING_CURRENCY
  ) {
    return true
  }

  if (!existing.stripeSessionId) {
    const ageMs = Date.now() - existing.createdAt.getTime()

    if (ageMs < PENDING_CHECKOUT_STALE_MS) {
      throw new ApiError(
        409,
        "A checkout session is already being prepared. Please try again in a moment.",
        "CHECKOUT_IN_PROGRESS"
      )
    }

    const { payments } = collections()
    await payments.deleteOne({
      _id: existing._id,
      status: "pending",
      stripeSessionId: { $exists: false },
    })
    return false
  }

  let session

  try {
    session = await getStripeClient().checkout.sessions.retrieve(
      existing.stripeSessionId
    )
  } catch (error) {
    if (error?.code === "resource_missing") {
      await markPaymentFailed(existing)
      return false
    }

    throw mapStripeError(
      error,
      "Unable to verify your existing checkout session. Please try again."
    )
  }

  if (session.payment_status === "paid") {
    validatePaidSession(existing, session)
    await markPaymentPaid(existing, session)
    return false
  }

  if (session.status === "expired") {
    await markPaymentExpired(existing)
    return false
  }

  if (session.status === "open") {
    try {
      await getStripeClient().checkout.sessions.expire(session.id)
    } catch (error) {
      if (error?.code !== "resource_missing") {
        throw mapStripeError(
          error,
          "Unable to replace your previous checkout session. Please try again."
        )
      }
    }

    await markPaymentExpired(existing)
    return false
  }

  throw new ApiError(
    409,
    "Your previous funding payment is still being processed. Please check your payment history shortly.",
    "PAYMENT_PROCESSING"
  )
}

async function createPendingCheckoutSession({
  user,
  userId,
  optionId,
  optionName,
  description,
  purpose,
  amount,
  currency,
  kind,
  buildSessionParams,
  prepareExisting,
}) {
  await ensurePaymentIndexes()

  const { payments } = collections()
  let existing = await payments.findOne({
    userId,
    optionId,
    status: "pending",
  })

  if (existing && prepareExisting) {
    const keepExisting = await prepareExisting(existing)

    if (!keepExisting) {
      existing = null
    }
  }

  if (existing) {
    const reused = await findReusablePendingCheckout(existing, {
      name: optionName,
    })

    if (reused?.alreadyPaid) {
      throw new ApiError(
        409,
        "This payment has already been completed. You can view it in your payment history.",
        "PAYMENT_ALREADY_COMPLETED"
      )
    }

    if (reused) {
      return {
        payment: serializePayment(reused.payment),
        checkoutUrl: reused.checkoutUrl,
        reused: true,
      }
    }
  }

  const paymentId = new ObjectId()
  const now = new Date()
  const paymentDoc = {
    _id: paymentId,
    userId,
    userEmail: user.email,
    userName: user.name ?? "",
    optionId,
    optionName,
    description,
    purpose,
    paymentType: PAYMENT_TYPE_ONE_TIME,
    amount,
    currency,
    status: "pending",
    ...(kind ? { kind, gateway: "stripe" } : {}),
    stripePaymentIntentId: null,
    checkoutExpiresAt: null,
    paidAt: null,
    expiredAt: null,
    failedAt: null,
    createdAt: now,
    updatedAt: now,
  }

  try {
    await payments.insertOne(paymentDoc)
  } catch (error) {
    if (error?.code === 11000) {
      throw new ApiError(
        409,
        "A checkout session is already being prepared. Please try again in a moment.",
        "CHECKOUT_IN_PROGRESS"
      )
    }

    throw error
  }

  let session

  try {
    const stripe = getStripeClient()
    session = await stripe.checkout.sessions.create(
      buildSessionParams(paymentId),
      { idempotencyKey: `payment-checkout-${paymentId.toString()}` }
    )

    if (
      !session ||
      typeof session.id !== "string" ||
      typeof session.url !== "string" ||
      !session.url
    ) {
      throw new Error("Stripe did not return a checkout URL.")
    }
  } catch (error) {
    await payments.deleteOne({ _id: paymentId }).catch(() => {})

    if (session?.id) {
      await getStripeClient()
        .checkout.sessions.expire(session.id)
        .catch(() => {})
    }

    throw mapStripeError(
      error,
      "Unable to start checkout with Stripe right now. Please try again."
    )
  }

  const updatedAt = new Date()
  const checkoutExpiresAt =
    typeof session.expires_at === "number"
      ? new Date(session.expires_at * 1000)
      : null

  try {
    await payments.updateOne(
      { _id: paymentId },
      {
        $set: {
          stripeSessionId: session.id,
          checkoutExpiresAt,
          updatedAt,
        },
      }
    )
  } catch (error) {
    await payments.deleteOne({ _id: paymentId }).catch(() => {})
    await getStripeClient()
      .checkout.sessions.expire(session.id)
      .catch(() => {})

    throw new ApiError(
      500,
      "Unable to save your payment session. Please try again.",
      "CHECKOUT_SAVE_FAILED"
    )
  }

  return {
    payment: serializePayment({
      ...paymentDoc,
      stripeSessionId: session.id,
      checkoutExpiresAt,
      updatedAt,
    }),
    checkoutUrl: session.url,
    reused: false,
  }
}

export async function createPaymentCheckoutSession(user, rawBody) {
  const userId = parseUserId(user)
  const body = readJsonBody(rawBody)
  const optionId = readRequiredString(body.optionId, "Payment option", 60)
  const option = findPaymentOption(optionId)

  if (!option) {
    throw new ApiError(
      400,
      "Please select a valid payment option.",
      "INVALID_PAYMENT_OPTION"
    )
  }

  return createPendingCheckoutSession({
    user,
    userId,
    optionId: option.id,
    optionName: option.name,
    description: option.description,
    purpose: option.purpose,
    amount: option.amount,
    currency: option.currency,
    buildSessionParams: (paymentId) =>
      buildCheckoutSessionParams(user, option, paymentId),
  })
}

export async function createFundingCheckoutSession(user, rawBody) {
  const userId = parseUserId(user)
  const body = readJsonBody(rawBody)
  const amount = parseFundingAmountToMinor(body.amount)

  return createPendingCheckoutSession({
    user,
    userId,
    optionId: FUNDING_OPTION_ID,
    optionName: FUNDING_OPTION_NAME,
    description: FUNDING_DESCRIPTION,
    purpose: FUNDING_PURPOSE,
    amount,
    currency: FUNDING_CURRENCY,
    kind: FUNDING_KIND,
    buildSessionParams: (paymentId) =>
      buildFundingCheckoutSessionParams(user, amount, paymentId),
    prepareExisting: (existing) =>
      prepareExistingFundingCheckout(existing, amount),
  })
}

export async function handleStripeWebhook(rawBody, signature) {
  if (!env.stripeWebhookSecret) {
    throw new ApiError(
      503,
      "Stripe webhook is not configured.",
      "WEBHOOK_NOT_CONFIGURED"
    )
  }

  if (!Buffer.isBuffer(rawBody)) {
    throw new ApiError(
      400,
      "Invalid webhook payload.",
      "INVALID_WEBHOOK_PAYLOAD"
    )
  }

  if (typeof signature !== "string" || !signature.trim()) {
    throw new ApiError(
      400,
      "Missing Stripe webhook signature.",
      "MISSING_SIGNATURE"
    )
  }

  let event

  try {
    event = getStripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      env.stripeWebhookSecret
    )
  } catch {
    console.warn("Rejected Stripe webhook event with an invalid signature.")
    throw new ApiError(
      400,
      "Invalid Stripe webhook signature.",
      "INVALID_SIGNATURE"
    )
  }

  await ensurePaymentIndexes()

  const { stripeWebhookEvents } = collections()

  try {
    await stripeWebhookEvents.insertOne({
      _id: event.id,
      type: event.type,
      status: "processing",
      createdAt: new Date(),
    })
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await stripeWebhookEvents.findOne({ _id: event.id })

      if (existing?.status === "processed") {
        return { received: true, duplicate: true }
      }

      throw new ApiError(
        409,
        "Webhook event is already being processed.",
        "WEBHOOK_IN_PROGRESS"
      )
    }

    throw error
  }

  try {
    await processStripeEvent(event)
    await stripeWebhookEvents.updateOne(
      { _id: event.id },
      { $set: { status: "processed", processedAt: new Date() } }
    )
  } catch (error) {
    await stripeWebhookEvents.deleteOne({ _id: event.id }).catch(() => {})
    throw error
  }

  return { received: true }
}
