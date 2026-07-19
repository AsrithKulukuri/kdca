import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const playerId = searchParams.get('playerId')

    if (!playerId) {
      return NextResponse.json({ error: 'playerId is required' }, { status: 400 })
    }

    // Fetch all attendance logs for this player
    const { data: logs, error } = await supabaseAdmin
      .from('attendance_logs')
      .select('id, scanned_at, location_note')
      .eq('camp_registration_id', playerId)
      .order('scanned_at', { ascending: false })

    if (error) throw error

    // Build last 7 days attendance log
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const today = new Date()
    const weekLog = []

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      const dayName = days[d.getDay()]
      const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })

      // Check if any log entry falls on this calendar day
      const dayStart = new Date(d)
      dayStart.setHours(0, 0, 0, 0)
      const dayEnd = new Date(d)
      dayEnd.setHours(23, 59, 59, 999)

      const wasPresent = (logs || []).some(log => {
        const scanTime = new Date(log.scanned_at)
        return scanTime >= dayStart && scanTime <= dayEnd
      })

      weekLog.push({
        day: dayName,
        date: dateStr,
        status: wasPresent ? 'present' : 'absent'
      })
    }

    // Calculate monthly attendance percentage (last 30 days)
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(today.getDate() - 30)

    const monthlyLogs = (logs || []).filter(log => new Date(log.scanned_at) >= thirtyDaysAgo)

    // Count unique days present in the last 30 days
    const uniqueDaysPresent = new Set(
      monthlyLogs.map(log => new Date(log.scanned_at).toDateString())
    ).size

    const monthlyPct = Math.round((uniqueDaysPresent / 30) * 100)

    return NextResponse.json({
      weekLog,
      monthlyPct,
      totalCheckins: (logs || []).length,
      lastCheckin: logs && logs.length > 0 ? logs[0].scanned_at : null
    })
  } catch (error: any) {
    console.error('Error fetching player attendance:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
