import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

// Public endpoint — looks up a player by their registration number (reg_number).
// Only returns non-sensitive fields needed for the public attendance lookup widget.
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const regNumber = searchParams.get('regNumber')?.trim()

    if (!regNumber) {
      return NextResponse.json({ error: 'regNumber query param is required' }, { status: 400 })
    }

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, age_group, role, reg_number, status')
      .ilike('reg_number', regNumber)
      .single()

    if (error || !data) {
      return NextResponse.json({ player: null }, { status: 404 })
    }

    // Only return safe, non-sensitive fields for the public widget
    return NextResponse.json({
      player: {
        id: data.id,
        fullName: data.full_name,
        ageGroup: data.age_group,
        role: data.role,
        regNumber: data.reg_number,
        status: data.status,
      }
    })
  } catch (error: any) {
    console.error('Public player lookup error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
