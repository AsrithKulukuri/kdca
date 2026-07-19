import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  recipientId?: string,
  recipientType?: string
) {
  try {
    const from = process.env.RESEND_FROM_EMAIL || 'noreply@kdca.org.in'

    // Lazily initialize Resend client inside helper
    const resend = new Resend(process.env.RESEND_API_KEY || 're_dummy_key')

    const result = await resend.emails.send({
      from,
      to,
      subject,
      html
    })

    if (result.error) {
      throw new Error(result.error.message)
    }

    // Log success to notifications_log
    await supabaseAdmin.from('notifications_log').insert({
      recipient_id: recipientId || null,
      recipient_type: recipientType || null,
      channel: 'email',
      message_body: `Subject: ${subject}`,
      status: 'sent'
    })

    return { success: true, id: result.data?.id }
  } catch (error: any) {
    console.error('Resend email error:', error)
    
    // Log failure to notifications_log
    await supabaseAdmin.from('notifications_log').insert({
      recipient_id: recipientId || null,
      recipient_type: recipientType || null,
      channel: 'email',
      message_body: `Subject: ${subject}`,
      status: 'failed'
    })

    return { success: false, error: error.message || error }
  }
}

export async function POST(req: Request) {
  try {
    const { to, subject, html, recipientId, recipientType } = await req.json()
    if (!to || !subject || !html) {
      return NextResponse.json({ success: false, error: 'to, subject, and html are required' }, { status: 400 })
    }
    const result = await sendEmail(to, subject, html, recipientId, recipientType)
    return NextResponse.json(result)
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
