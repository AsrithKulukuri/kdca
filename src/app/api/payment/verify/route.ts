import crypto from 'crypto'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function POST(req: Request) {
  try {
    const { order_id, payment_id, signature, registration_id } = await req.json()
    
    const body = order_id + '|' + payment_id
    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
      .update(body)
      .digest('hex')

    if (expected !== signature) {
      return Response.json({ error: 'Invalid signature' }, { status: 400 })
    }

    // Update camp_registrations payment_status = 'paid'
    const { error } = await supabaseAdmin
      .from('camp_registrations')
      .update({
        payment_status: 'paid',
        razorpay_order_id: order_id,
        razorpay_payment_id: payment_id
      })
      .eq('id', registration_id)

    if (error) {
      console.error('Error updating camp registration payment status:', error)
      return Response.json({ error: error.message }, { status: 500 })
    }

    return Response.json({ success: true })
  } catch (error: any) {
    console.error('Error in verification API:', error)
    return Response.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
