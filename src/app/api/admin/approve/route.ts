import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/adminAuth'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { sendWhatsApp } from '@/app/api/notify/whatsapp/route'
import { sendNotificationEmail as sendEmail } from '@/lib/mailer'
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
    const admin = await requireAdminSession()
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized admin access.' }, { status: 401 })
    }

    const { id, type, action, reason } = await req.json()

    if (!id || !type || !action) {
      return NextResponse.json({ error: 'id, type, and action are required parameters.' }, { status: 400 })
    }

    const cleanAction = action.toLowerCase() // 'approved' or 'rejected'

    // ==============================================================================
    // LOCAL DEV MOCK MODE FALLBACK
    // ==============================================================================
    if (admin.isMock) {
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

        // 3 & 4. Send BOTH WhatsApp and Email in parallel for all age groups
        await Promise.allSettled([
          player.phone
            ? sendWhatsApp(
                player.phone,
                `Hi ${player.full_name} 🏏 Your KDCA player registration has been APPROVED!\nPlayer ID: ${player.id}\nRole: ${player.role.toUpperCase()}\nAge Group: ${player.age_group}\nScan your check-in QR code pass at selection sessions.\n— New Khammam District Cricket Association`,
                player.id,
                'player'
              )
            : Promise.resolve(null),
          player.email
            ? sendEmail(
                player.email,
                '🏏 KDCA Player Membership Approved!',
                approvalTemplate(player.full_name, player.id, player.role, player.age_group, qrUrl || ''),
                player.id,
                'player',
                { skipWhatsApp: true }
              )
            : Promise.resolve(null),
        ])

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

        // 2 & 3. Send BOTH WhatsApp and Email in parallel
        await Promise.allSettled([
          player.phone
            ? sendWhatsApp(
                player.phone,
                `Hi ${player.full_name}, your KDCA registration was not approved.\nReason: ${reason || 'Details mismatched'}\nPlease register again with correct details: https://kdca.org.in/register\n— New Khammam District Cricket Association`,
                player.id,
                'player'
              )
            : Promise.resolve(null),
          player.email
            ? sendEmail(
                player.email,
                'KDCA Player Registration Update',
                rejectionTemplate(player.full_name, reason || 'Details mismatched or documents illegible', 'https://kdca.org.in/register'),
                player.id,
                'player',
                { skipWhatsApp: true }
              )
            : Promise.resolve(null),
        ])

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

        // 3 & 4. Send BOTH WhatsApp and Email in parallel
        await Promise.allSettled([
          camp.phone
            ? sendWhatsApp(
                camp.phone,
                `Hi ${camp.full_name} ✅ Your Summer Elite Training Camp registration is CONFIRMED!\nCamp ID: ${camp.id}\nYour fee transaction has been verified. Present your QR check-in pass at the entrance gates.\n— New Khammam District Cricket Association`,
                camp.id,
                'camp'
              )
            : Promise.resolve(null),
          camp.email
            ? sendEmail(
                camp.email,
                '✅ KDCA Training Camp Booking Confirmed!',
                campApprovalTemplate(camp.full_name, camp.id, qrUrl || ''),
                camp.id,
                'camp',
                { skipWhatsApp: true }
              )
            : Promise.resolve(null),
        ])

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

        // 2 & 3. Send BOTH WhatsApp and Email in parallel
        await Promise.allSettled([
          camp.phone
            ? sendWhatsApp(
                camp.phone,
                `Hi ${camp.full_name}, your KDCA Summer Camp booking was not approved.\nReason: ${reason || 'Details mismatched'}\nYour Razorpay transaction will be reversed back to your source account.\n— New Khammam District Cricket Association`,
                camp.id,
                'camp'
              )
            : Promise.resolve(null),
          camp.email
            ? sendEmail(
                camp.email,
                'KDCA Training Camp Registration Update',
                rejectionTemplate(camp.full_name, reason || 'Profile details mismatched or portrait photo incorrect', 'https://kdca.org.in/register/camp'),
                camp.id,
                'camp',
                { skipWhatsApp: true }
              )
            : Promise.resolve(null),
        ])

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
  } catch (error: unknown) {
    console.error('Error in administrative approval route:', error)
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
