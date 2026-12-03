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

    const { playerId } = await req.json()

    if (!playerId) {
      return NextResponse.json({ error: 'Player ID is required.' }, { status: 400 })
    }

    // ==============================================================================
    // LOCAL DEV MOCK MODE
    // ==============================================================================
    if (admin.isMock) {
      const players = loadMockPlayers()
      const idx = players.findIndex(p => p.id === playerId)

      if (idx === -1) {
        return NextResponse.json({ error: 'Player not found in local mock registry.' }, { status: 404 })
      }

      players.splice(idx, 1)
      saveMockPlayers(players)
      return NextResponse.json({ success: true })
    }

    // ==============================================================================
    // REAL SUPABASE PRODUCTION MODE (Bypasses RLS using supabaseAdmin)
    // ==============================================================================
    // 1. Get player name for audit logging
    const { data: targetPlayer } = await supabaseAdmin
      .from('profiles')
      .select('full_name')
      .eq('id', playerId)
      .single()

    const targetName = targetPlayer ? targetPlayer.full_name : 'Unknown Athlete'

    // 2. Delete the auth user using admin API (cascade deletes profile and documents due to foreign key cascade)
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(playerId)

    if (deleteError) {
      // If auth user delete fails or user doesn't exist in Auth, try deleting from profiles directly
      const { error: profileDeleteError } = await supabaseAdmin
        .from('profiles')
        .delete()
        .eq('id', playerId)
      
      if (profileDeleteError) throw profileDeleteError
    }

    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1'
    
    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      target_id: playerId,
      target_type: 'player',
      action: 'deleted',
      notes: `Permanently deleted player registration: ${targetName}`,
      ip_address: ip
    })

    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error('Error in mock players delete route:', error)
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
