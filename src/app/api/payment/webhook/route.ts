import crypto from 'crypto'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function POST(req: Request) {
  try {
    const rawBody = await req.text()
    const signature = req.headers.get('x-razorpay-signature')

    if (!signature) {
      return Response.json({ error: 'Missing signature' }, { status: 400 })
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!)
      .update(rawBody)
      .digest('hex')

    if (expectedSignature !== signature) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 400 })
    }

    const event = JSON.parse(rawBody)
    const { event: eventName, payload } = event

    if (eventName === 'payment.captured') {
      const payment = payload.payment.entity
      const orderId = payment.order_id
      const paymentId = payment.id
      const registrationId = payment.notes?.registration_id || payment.receipt

      if (registrationId || orderId) {
        let query = supabaseAdmin.from('camp_registrations').update({
          payment_status: 'paid',
          razorpay_payment_id: paymentId,
          razorpay_order_id: orderId
        })

        if (registrationId) {
          query = query.eq('id', registrationId)
        } else {
          query = query.eq('razorpay_order_id', orderId)
        }

        const { error } = await query
        if (error) {
          console.error('Webhook error marking registration paid:', error)
        }
      }
    } else if (eventName === 'payment.failed') {
      const payment = payload.payment.entity
      const orderId = payment.order_id
      const registrationId = payment.notes?.registration_id || payment.receipt

      if (registrationId || orderId) {
        let query = supabaseAdmin.from('camp_registrations').update({
          payment_status: 'failed',
          razorpay_order_id: orderId
        })

        if (registrationId) {
          query = query.eq('id', registrationId)
        } else {
          query = query.eq('razorpay_order_id', orderId)
        }

        const { error } = await query
        if (error) {
          console.error('Webhook error marking registration failed:', error)
        }
      }
    }

    return Response.json({ success: true })
  } catch (error: any) {
    console.error('Error in Razorpay Webhook:', error)
    // Per instructions, always return 200 to Razorpay immediately
    return Response.json({ error: error.message }, { status: 200 })
  }
}
