import { NextResponse } from 'next/server'
import { requireAdminSession } from '@/lib/adminAuth'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { loadMockPlayers, saveMockPlayers } from '@/lib/dbServer'

export async function POST(req: Request) {
  try {
    const admin = await requireAdminSession()
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized admin access.' }, { status: 401 })
    }

    const { playerId, newPassword } = await req.json()

    if (!playerId || !newPassword || newPassword.length < 6) {
      return NextResponse.json({ error: 'Player ID and a password of at least 6 characters are required.' }, { status: 400 })
    }

    // ==============================================================================
    // LOCAL DEV MOCK MODE FALLBACK
    // ==============================================================================
    if (admin.isMock) {
      const players = loadMockPlayers()
      const idx = players.findIndex(p => p.id === playerId)

      if (idx === -1) {
        return NextResponse.json({ error: 'Player profile record not found in local mock registry.' }, { status: 404 })
      }

      players[idx].password = newPassword
      saveMockPlayers(players)

      return NextResponse.json({ success: true })
    }

    // ==============================================================================
    // REAL SUPABASE PRODUCTION MODE
    // ==============================================================================
    // 1. Fetch player details to get their name/regNumber
    const { data: player, error: playerError } = await supabaseAdmin
      .from('profiles')
      .select('full_name, reg_number')
      .eq('id', playerId)
      .single()

    if (playerError || !player) {
      return NextResponse.json({ error: 'Player profile record not found.' }, { status: 404 })
    }

    // 2. Update password in Supabase Auth via Admin API
    const { error: updateAuthError } = await supabaseAdmin.auth.admin.updateUserById(
      playerId,
      { password: newPassword }
    )

    if (updateAuthError) {
      console.error('Error updating auth password:', updateAuthError)
      return NextResponse.json({ error: updateAuthError.message || 'Failed to update authentication account password.' }, { status: 500 })
    }

    // 3. Update password plain text stored in profiles table
    const { error: updateProfileError } = await supabaseAdmin
      .from('profiles')
      .update({ password: newPassword, updated_at: new Date().toISOString() })
      .eq('id', playerId)

    if (updateProfileError) {
      console.error('Error updating profile password:', updateProfileError)
      return NextResponse.json({ error: updateProfileError.message }, { status: 500 })
    }

    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1'
    
    // 4. Log in audit log
    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      target_id: playerId,
      target_type: 'player',
      action: 'changed_password',
      notes: `Admin changed password for student/player ${player.full_name} (${player.reg_number}).`,
      ip_address: ip
    })

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error('Error in administration password update route:', error)
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
