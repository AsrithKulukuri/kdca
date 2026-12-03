import { NextResponse } from 'next/server'
import { authorizePlayerSelfLookup, requireAdminSession } from '@/lib/adminAuth'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { loadMockPlayers } from '@/lib/dbServer'

interface PlayerDocRecord {
  doc_type?: string
  storage_path?: string
}

type PlayerRow = Record<string, unknown> & {
  documents?: PlayerDocRecord[]
}

function mapPlayerRecord(dbPlayer: PlayerRow, useDocFallback: boolean) {
  const fullName = String(dbPlayer.full_name || 'Player')
  const photoDoc = useDocFallback
    ? dbPlayer.documents?.find((d) => d.doc_type === 'portrait_photo')?.storage_path
    : (dbPlayer.photoData as string | undefined)
  const aadhaarDoc = useDocFallback
    ? dbPlayer.documents?.find((d) => d.doc_type === 'aadhaar_card')?.storage_path
    : (dbPlayer.aadhaarFile as string | undefined)

  return {
    id: dbPlayer.id,
    fullName: dbPlayer.full_name,
    phone: dbPlayer.phone,
    email: dbPlayer.email,
    dob: dbPlayer.dob,
    ageGroup: dbPlayer.age_group,
    role: dbPlayer.role,
    experience: dbPlayer.experience,
    cricherosLink: dbPlayer.cricheros_link,
    aadhaarLast4: dbPlayer.aadhaar_last4,
    aadhaarEncrypted: dbPlayer.aadhaar_encrypted,
    photoData: photoDoc || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(fullName)}`,
    aadhaarFile: aadhaarDoc || (useDocFallback ? 'manually_uploaded_by_admin' : 'mock_aadhaar_file'),
    status: dbPlayer.status,
    paymentStatus: dbPlayer.payment_status || 'pending',
    paymentRef: dbPlayer.payment_ref || '',
    rejectionReason: dbPlayer.rejection_reason,
    qrCodeUrl: dbPlayer.qr_code_url,
    notificationSent: dbPlayer.notification_sent,
    regNumber: dbPlayer.reg_number || '',
    password: dbPlayer.password || '',
    createdAt: dbPlayer.created_at || new Date().toISOString(),
    appliedOn: new Date(String(dbPlayer.created_at || Date.now())).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')

    const admin = await requireAdminSession()
    const selfLookup = !admin && id ? await authorizePlayerSelfLookup(id) : null

    if (!admin && !selfLookup) {
      return NextResponse.json({ error: 'Unauthorized access.' }, { status: 401 })
    }

    const useMock = Boolean(admin?.isMock || selfLookup?.isMock)

    // ==============================================================================
    // LOCAL DEV MOCK MODE
    // ==============================================================================
    if (useMock) {
      const players = loadMockPlayers()

      if (id) {
        const dbPlayer = players.find(p => p.id === id)
        if (!dbPlayer) {
          return NextResponse.json({ error: 'Player not found in local mock registry.' }, { status: 404 })
        }
        return NextResponse.json({ player: mapPlayerRecord(dbPlayer, false) })
      }

      return NextResponse.json({ players: players.map(p => mapPlayerRecord(p, false)) })
    }

    // ==============================================================================
    // REAL SUPABASE PRODUCTION MODE (Bypasses RLS using supabaseAdmin)
    // ==============================================================================
    if (id) {
      const { data: dbPlayer, error: fetchError } = await supabaseAdmin
        .from('profiles')
        .select('*, documents(*)')
        .eq('id', id)
        .single()

      if (fetchError || !dbPlayer) {
        return NextResponse.json({ error: 'Player registration profile not found.' }, { status: 404 })
      }

      return NextResponse.json({ player: mapPlayerRecord(dbPlayer, true) })
    }

    const { data: playersData, error: fetchError } = await supabaseAdmin
      .from('profiles')
      .select('*, documents(*)')
      .order('created_at', { ascending: false })

    if (fetchError) throw fetchError

    return NextResponse.json({ players: (playersData || []).map((p: PlayerRow) => mapPlayerRecord(p, true)) })
  } catch (error: unknown) {
    console.error('Error in administrative players query route:', error)
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
