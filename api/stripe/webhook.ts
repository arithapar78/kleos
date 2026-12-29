// POST /api/stripe/webhook: Stripe tells us about payments here.
//
// Written differently from the other routes on purpose. Given a (req, res)
// handler, Vercel parses the JSON first, which loses the exact text Stripe's
// signature covers, and every real payment would be refused. A function named
// POST gets the untouched request instead.

import { handleStripeMessage } from '../../server/stripeWebhook.js'

export async function POST(request: Request): Promise<Response> {
  const { status, body } = await handleStripeMessage(await request.text(), request.headers.get('stripe-signature') ?? undefined)
  return Response.json(body, { status })
}
