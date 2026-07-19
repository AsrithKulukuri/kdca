import { NextResponse } from 'next/server'
import twilio from 'twilio'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function sendWhatsApp(
  phone: string, 
  message: string, 
  recipientId?: string, 
  recipientType?: string
) {
  try {
    const cleanPhone = phone.replace(/[^0-9]/g, '')
    const toPhone = cleanPhone.startsWith('91') && cleanPhone.length > 10
      ? `whatsapp:+${cleanPhone}`
      : `whatsapp:+91${cleanPhone}`

    // Lazily initialize Twilio client inside helper
    const client = twilio(
      process.env.TWILIO_ACCOUNT_SID || 'AC_dummy_sid',
      process.env.TWILIO_AUTH_TOKEN || 'dummy_token'
    )

    const result = await client.messages.create({
      from: process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886',
      to: toPhone,
      body: message
    })

    // Log success to notifications_log
    await supabaseAdmin.from('notifications_log').insert({
      recipient_id: recipientId || null,
      recipient_type: recipientType || null,
      channel: 'whatsapp',
      message_body: message,
      status: 'sent'
    })

    return { success: true, messageId: result.sid }
  } catch (error: any) {
    console.error('Twilio WhatsApp error:', error)
    
    // Log failure to notifications_log
    await supabaseAdmin.from('notifications_log').insert({
      recipient_id: recipientId || null,
      recipient_type: recipientType || null,
      channel: 'whatsapp',
      message_body: message,
      status: 'failed'
    })

    return { success: false, error: error.message || error }
  }
}

export async function POST(req: Request) {
  try {
    const { phone, message, recipientId, recipientType } = await req.json()
    if (!phone || !message) {
      return NextResponse.json({ success: false, error: 'Phone and message are required' }, { status: 400 })
    }
    const result = await sendWhatsApp(phone, message, recipientId, recipientType)
    return NextResponse.json(result)
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
