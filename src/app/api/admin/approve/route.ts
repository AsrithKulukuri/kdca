import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/app/api/notify/whatsapp/route'
import { sendEmail } from '@/app/api/notify/email/route'
import { loadMockPlayers, saveMockPlayers } from '@/lib/dbServer'
import {
  approvalTemplate,
  rejectionTemplate,
  campApprovalTemplate
} from '@/lib/emailTemplates'

// Recalculate age group on server side
function getAgeGroup(dobString: string): string {
  if (!dobString) return "Senior";
  const dob = new Date(dobString);
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age < 14 ? "U14" : (age >= 25 ? "Senior" : `U${age + 1}`);
}

export async function POST(req: Request) {
  try {
    const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");
    const { id, type, action, reason } = await req.json()

    if (!id || !type || !action) {
      return NextResponse.json({ error: 'id, type, and action are required parameters.' }, { status: 400 })
    }

    const cleanAction = action.toLowerCase() // 'approved' or 'rejected'

    // ==============================================================================
    // LOCAL DEV MOCK MODE FALLBACK
    // ==============================================================================
    if (!isSupabaseConfigured) {
      if (type === 'player') {
        const players = loadMockPlayers()
        const idx = players.findIndex(p => p.id === id)
        if (idx !== -1) {
          players[idx].status = cleanAction
          if (cleanAction === 'rejected') {
            players[idx].rejection_reason = reason || 'Details mismatched'
          } else {
            players[idx].rejection_reason = null
            players[idx].qr_code_url = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(`KDCA|player|${players[idx].id}`)}`
          }
          saveMockPlayers(players)
        }
      }
      return NextResponse.json({ success: true })
    }

    // ==============================================================================
    // REAL SUPABASE PRODUCTION MODE
    // ==============================================================================
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized admin access.' }, { status: 401 })
    }

    // Verify requesting user is admin
    const { data: admin, error: adminError } = await supabase
      .from('admins')
      .select('id, email, full_name')
      .eq('id', user.id)
      .single()

    if (adminError || !admin) {
      return NextResponse.json({ error: 'Access Denied: Admin role required.' }, { status: 403 })
    }

    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1'

    if (type === 'player') {
      // Fetch target player profile details
      const { data: player, error: playerFetchError } = await supabaseAdmin
        .from('profiles')
        .select('*')
        .eq('id', id)
        .single()

      if (playerFetchError || !player) {
        return NextResponse.json({ error: 'Player registration profile not found.' }, { status: 404 })
      }

      if (cleanAction === 'approved') {
        // 1. Update profiles table status
        const { error: updateError } = await supabaseAdmin
          .from('profiles')
          .update({ status: 'approved', rejection_reason: null })
          .eq('id', id)

        if (updateError) throw updateError

        // 2. Call /api/qr/generate internally
        let qrUrl = player.qr_code_url
        try {
          const qrRes = await fetch(new URL('/api/qr/generate', req.url).toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: player.id,
              name: player.full_name,
              type: 'player',
              age_group: player.age_group
            })
          })
          const qrData = await qrRes.json()
          if (qrData.qr_url) {
            qrUrl = qrData.qr_url
          }
        } catch (e) {
          console.error('QR code loopback request error:', e)
        }

        // 3. WhatsApp notification
        if (player.age_group !== 'Senior' && player.phone) {
          const waMsg = `Hi ${player.full_name} 🏏 Your KDCA player registration has been APPROVED!\nPlayer ID: ${player.id}\nRole: ${player.role.toUpperCase()}\nAge Group: ${player.age_group}\nScan your check-in QR code pass at selection sessions.\n— KDCA Office`
          await sendWhatsApp(player.phone, waMsg, player.id, 'player')
        }

        // 4. Email notification (Always)
        if (player.email) {
          const emailHtml = approvalTemplate(player.full_name, player.id, player.role, player.age_group, qrUrl || '')
          await sendEmail(player.email, '🏏 KDCA Player Membership Approved!', emailHtml, player.id, 'player')
        }

        // 5. Flag notification sent
        await supabaseAdmin
          .from('profiles')
          .update({ notification_sent: true })
          .eq('id', id)

        // 6. Audit logging
        await supabaseAdmin.from('audit_logs').insert({
          admin_id: admin.id,
          target_id: player.id,
          target_type: 'player',
          action: 'approved',
          notes: `Approved player registration for ${player.full_name}.`,
          ip_address: ip
        })

      } else if (cleanAction === 'rejected') {
        // 1. Update status and reason
        const { error: updateError } = await supabaseAdmin
          .from('profiles')
          .update({ status: 'rejected', rejection_reason: reason || 'Mismatched details' })
          .eq('id', id)

        if (updateError) throw updateError

        // 2. WhatsApp notification
        if (player.age_group !== 'Senior' && player.phone) {
          const waMsg = `Hi ${player.full_name}, your KDCA registration was not approved.\\nReason: ${reason || 'Details mismatched'}\\nPlease register again with correct details: https://kdca.org.in/register\\n— KDCA Office`
          await sendWhatsApp(player.phone, waMsg, player.id, 'player')
        }

        // 3. Email notification (Always)
        if (player.email) {
          const emailHtml = rejectionTemplate(player.full_name, reason || 'Details mismatched or documents illegible', 'https://kdca.org.in/register')
          await sendEmail(player.email, 'KDCA Player Registration Update', emailHtml, player.id, 'player')
        }

        // 4. Audit logging
        await supabaseAdmin.from('audit_logs').insert({
          admin_id: admin.id,
          target_id: player.id,
          target_type: 'player',
          action: 'rejected',
          notes: `Rejected player registration for ${player.full_name}. Reason: ${reason || 'Details mismatched'}`,
          ip_address: ip
        })
      }

    } else if (type === 'camp') {
      // Fetch target camp booking details
      const { data: camp, error: campFetchError } = await supabaseAdmin
        .from('camp_registrations')
        .select('*')
        .eq('id', id)
        .single()

      if (campFetchError || !camp) {
        return NextResponse.json({ error: 'Camp registration booking not found.' }, { status: 404 })
      }

      const campAgeGroup = getAgeGroup(camp.dob)

      if (cleanAction === 'approved') {
        // 1. Update camp status
        const { error: updateError } = await supabaseAdmin
          .from('camp_registrations')
          .update({ status: 'approved', rejection_reason: null })
          .eq('id', id)

        if (updateError) throw updateError

        // 2. Generate QR pass
        let qrUrl = camp.qr_code_url
        try {
          const qrRes = await fetch(new URL('/api/qr/generate', req.url).toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: camp.id,
              name: camp.full_name,
              type: 'camp',
              age_group: campAgeGroup
            })
          })
          const qrData = await qrRes.json()
          if (qrData.qr_url) {
            qrUrl = qrData.qr_url
          }
        } catch (e) {
          console.error('QR code camp loopback request error:', e)
        }

        // 3. WhatsApp notification
        if (camp.phone) {
          const waMsg = `Hi ${camp.full_name} ✅ Your Summer Elite Training Camp registration is CONFIRMED!\nCamp ID: ${camp.id}\nYour fee transaction has been verified. Present your QR check-in pass at the entrance gates.\n— KDCA Academy`
          await sendWhatsApp(camp.phone, waMsg, camp.id, 'camp')
        }

        // 4. Email notification (Always)
        if (camp.email) {
          const emailHtml = campApprovalTemplate(camp.full_name, camp.id, qrUrl || '')
          await sendEmail(camp.email, '✅ KDCA Training Camp Booking Confirmed!', emailHtml, camp.id, 'camp')
        }

        // 5. Flag notification sent
        await supabaseAdmin
          .from('camp_registrations')
          .update({ notification_sent: true })
          .eq('id', id)

        // 6. Audit logging
        await supabaseAdmin.from('audit_logs').insert({
          admin_id: admin.id,
          target_id: camp.id,
          target_type: 'camp',
          action: 'approved',
          notes: `Approved Summer Camp registration booking for ${camp.full_name}.`,
          ip_address: ip
        })

      } else if (cleanAction === 'rejected') {
        // 1. Update camp status
        const { error: updateError } = await supabaseAdmin
          .from('camp_registrations')
          .update({ status: 'rejected', rejection_reason: reason || 'Mismatched details' })
          .eq('id', id)

        if (updateError) throw updateError

        // 2. WhatsApp notification
        if (camp.phone) {
          const waMsg = `Hi ${camp.full_name}, your KDCA Summer Camp booking was not approved.\nReason: ${reason || 'Details mismatched'}\nYour Razorpay transaction will be reversed back to your source account.\n— KDCA Academy`
          await sendWhatsApp(camp.phone, waMsg, camp.id, 'camp')
        }

        // 3. Email notification (Always)
        if (camp.email) {
          const emailHtml = rejectionTemplate(camp.full_name, reason || 'Profile details mismatched or portrait photo incorrect', 'https://kdca.org.in/register/camp')
          await sendEmail(camp.email, 'KDCA Training Camp Registration Update', emailHtml, camp.id, 'camp')
        }

        // 4. Audit logging
        await supabaseAdmin.from('audit_logs').insert({
          admin_id: admin.id,
          target_id: camp.id,
          target_type: 'camp',
          action: 'rejected',
          notes: `Rejected Summer Camp registration booking for ${camp.full_name}. Reason: ${reason || 'Details mismatched'}`,
          ip_address: ip
        })
      }
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Error in administrative approval route:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
