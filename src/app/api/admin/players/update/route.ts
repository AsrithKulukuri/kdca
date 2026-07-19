import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { loadMockPlayers, saveMockPlayers } from '@/lib/dbServer'

export async function POST(req: Request) {
  try {
    const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");
    const { player } = await req.json()

    if (!player || !player.id) {
      return NextResponse.json({ error: 'Player payload and ID are required.' }, { status: 400 })
    }

    // ==============================================================================
    // LOCAL DEV MOCK MODE
    // ==============================================================================
    if (!isSupabaseConfigured) {
      const players = loadMockPlayers()
      const idx = players.findIndex(p => p.id === player.id)

      if (idx === -1) {
        return NextResponse.json({ error: 'Player not found in local mock registry.' }, { status: 404 })
      }

      players[idx] = {
        ...players[idx],
        full_name: player.fullName,
        phone: player.phone,
        email: player.email,
        dob: player.dob,
        age_group: player.ageGroup,
        role: player.role,
        experience: player.experience,
        cricheros_link: player.cricherosLink,
        status: player.status,
        rejection_reason: player.rejectionReason,
        qr_code_url: player.qrCodeUrl,
        notification_sent: player.notificationSent,
        password: player.password,
        payment_status: player.paymentStatus,
        payment_ref: player.paymentRef,
        updated_at: new Date().toISOString()
      }

      saveMockPlayers(players)
      return NextResponse.json({ success: true })
    }

    // ==============================================================================
    // REAL SUPABASE PRODUCTION MODE (Bypasses RLS using supabaseAdmin)
    // ==============================================================================
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized admin access.' }, { status: 401 })
    }

    // Verify requesting user is admin
    const { data: admin, error: adminError } = await supabase
      .from('admins')
      .select('id, role')
      .eq('id', user.id)
      .single()

    if (adminError || !admin) {
      return NextResponse.json({ error: 'Access Denied: Admin role required.' }, { status: 403 })
    }

    const { error: updateError } = await supabaseAdmin
      .from('profiles')
      .update({
        full_name: player.fullName,
        phone: player.phone,
        email: player.email,
        dob: player.dob,
        age_group: player.ageGroup,
        role: player.role,
        experience: player.experience,
        cricheros_link: player.cricherosLink,
        status: player.status,
        rejection_reason: player.rejectionReason,
        qr_code_url: player.qrCodeUrl,
        notification_sent: player.notificationSent,
        password: player.password,
        payment_status: player.paymentStatus,
        payment_ref: player.paymentRef,
        updated_at: new Date().toISOString()
      })
      .eq('id', player.id)

    if (updateError) throw updateError

    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1'
    
    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      target_id: player.id,
      target_type: 'player',
      action: 'admin_manage',
      notes: `Admin manually updated profile details for ${player.fullName}.`,
      ip_address: ip
    })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Error in mock players update route:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
