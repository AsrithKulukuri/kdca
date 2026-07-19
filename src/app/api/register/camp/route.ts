import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import Razorpay from 'razorpay'

export async function POST(req: Request) {
  try {
    const {
      fullName,
      phone,
      email,
      dob,
      experience,
      photoPath,
      amount
    } = await req.json()

    if (!fullName || !phone || !email || !dob || !photoPath || !amount) {
      return NextResponse.json({ error: 'Missing required parameters.' }, { status: 400 })
    }

    // 1. Insert camp registration with payment_status = 'pending'
    const { data: registration, error: dbError } = await supabaseAdmin
      .from('camp_registrations')
      .insert({
        full_name: fullName,
        phone,
        email,
        dob,
        profile_image_path: photoPath,
        payment_status: 'pending',
        status: 'pending'
      })
      .select('id')
      .single()

    if (dbError || !registration) {
      console.error('Error inserting camp registration:', dbError)
      return NextResponse.json({ error: dbError?.message || 'Database registration failed.' }, { status: 500 })
    }

    // Lazily initialize Razorpay client inside route handler
    const razorpay = new Razorpay({
      key_id: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_placeholder',
      key_secret: process.env.RAZORPAY_KEY_SECRET || 'placeholder_secret',
    })

    // 2. Create Razorpay order referencing the registration ID
    const order = await razorpay.orders.create({
      amount: amount * 100, // paise
      currency: 'INR',
      receipt: registration.id,
      notes: {
        registration_id: registration.id
      }
    })

    // 3. Update the registration with the order ID
    const { error: updateError } = await supabaseAdmin
      .from('camp_registrations')
      .update({ razorpay_order_id: order.id })
      .eq('id', registration.id)

    if (updateError) {
      console.error('Error updating order_id in database:', updateError)
    }

    return NextResponse.json({
      order_id: order.id,
      registration_id: registration.id
    })
  } catch (error: any) {
    console.error('Error in camp registration API:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
