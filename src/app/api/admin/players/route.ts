import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { loadMockPlayers } from '@/lib/dbServer'

export async function GET(req: Request) {
  try {
    const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')

    // ==============================================================================
    // LOCAL DEV MOCK MODE
    // ==============================================================================
    if (!isSupabaseConfigured) {
      const players = loadMockPlayers()

      if (id) {
        const dbPlayer = players.find(p => p.id === id)
        if (!dbPlayer) {
          return NextResponse.json({ error: 'Player not found in local mock registry.' }, { status: 404 })
        }

        const player = {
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
          photoData: dbPlayer.photoData || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(dbPlayer.full_name)}`,
          aadhaarFile: dbPlayer.aadhaarFile || "mock_aadhaar_file",
          status: dbPlayer.status,
          paymentStatus: dbPlayer.payment_status || "pending",
          paymentRef: dbPlayer.payment_ref || "",
          rejectionReason: dbPlayer.rejection_reason,
          qrCodeUrl: dbPlayer.qr_code_url,
          notificationSent: dbPlayer.notification_sent,
          createdAt: dbPlayer.created_at || new Date().toISOString(),
          appliedOn: new Date(dbPlayer.created_at || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
        }

        return NextResponse.json({ player })
      }

      const mappedPlayers = players.map(dbPlayer => ({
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
        photoData: dbPlayer.photoData || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(dbPlayer.full_name)}`,
        aadhaarFile: dbPlayer.aadhaarFile || "mock_aadhaar_file",
        status: dbPlayer.status,
        paymentStatus: dbPlayer.payment_status || "pending",
        paymentRef: dbPlayer.payment_ref || "",
        rejectionReason: dbPlayer.rejection_reason,
        qrCodeUrl: dbPlayer.qr_code_url,
        notificationSent: dbPlayer.notification_sent,
        regNumber: dbPlayer.reg_number || "",
        password: dbPlayer.password || "",
        appliedOn: new Date(dbPlayer.created_at || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      }))

      return NextResponse.json({ players: mappedPlayers })
    }

    // ==============================================================================
    // REAL SUPABASE PRODUCTION MODE (Bypasses RLS using supabaseAdmin)
    // ==============================================================================
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized access.' }, { status: 401 })
    }

    // Verify authorization: either user is requesting their own profile OR is an admin
    let isAuthorized = false
    
    if (id && user.id === id) {
      isAuthorized = true
    } else {
      // Check if user is admin
      const { data: admin } = await supabase
        .from('admins')
        .select('id, role')
        .eq('id', user.id)
        .single()
      if (admin && (admin.role === 'admin' || admin.role === 'superadmin')) {
        isAuthorized = true
      }
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: 'Access Denied: Unauthorized profile access.' }, { status: 403 })
    }

    if (id) {
      const { data: dbPlayer, error: fetchError } = await supabaseAdmin
        .from('profiles')
        .select('*, documents(*)')
        .eq('id', id)
        .single()

      if (fetchError || !dbPlayer) {
        return NextResponse.json({ error: 'Player registration profile not found.' }, { status: 404 })
      }

      const photoDoc = dbPlayer.documents?.find((d: any) => d.doc_type === "portrait_photo");
      const aadhaarDoc = dbPlayer.documents?.find((d: any) => d.doc_type === "aadhaar_card");

      const player = {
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
        photoData: photoDoc?.storage_path || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(dbPlayer.full_name)}`,
        aadhaarFile: aadhaarDoc?.storage_path || "manually_uploaded_by_admin",
        status: dbPlayer.status,
        paymentStatus: dbPlayer.payment_status || "pending",
        paymentRef: dbPlayer.payment_ref || "",
        rejectionReason: dbPlayer.rejection_reason,
        qrCodeUrl: dbPlayer.qr_code_url,
        notificationSent: dbPlayer.notification_sent,
        regNumber: dbPlayer.reg_number || "",
        password: dbPlayer.password || "",
        createdAt: dbPlayer.created_at || new Date().toISOString(),
        appliedOn: new Date(dbPlayer.created_at || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      }

      return NextResponse.json({ player })
    }

    const { data: playersData, error: fetchError } = await supabaseAdmin
      .from('profiles')
      .select('*, documents(*)')
      .order('created_at', { ascending: false })

    if (fetchError) throw fetchError

    const mappedPlayers = (playersData || []).map((dbPlayer: any) => {
      const photoDoc = dbPlayer.documents?.find((d: any) => d.doc_type === "portrait_photo");
      const aadhaarDoc = dbPlayer.documents?.find((d: any) => d.doc_type === "aadhaar_card");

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
        photoData: photoDoc?.storage_path || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(dbPlayer.full_name)}`,
        aadhaarFile: aadhaarDoc?.storage_path || "manually_uploaded_by_admin",
        status: dbPlayer.status,
        paymentStatus: dbPlayer.payment_status || "pending",
        paymentRef: dbPlayer.payment_ref || "",
        rejectionReason: dbPlayer.rejection_reason,
        qrCodeUrl: dbPlayer.qr_code_url,
        notificationSent: dbPlayer.notification_sent,
        regNumber: dbPlayer.reg_number || "",
        password: dbPlayer.password || "",
        createdAt: dbPlayer.created_at || new Date().toISOString(),
        appliedOn: new Date(dbPlayer.created_at || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      }
    })

    return NextResponse.json({ players: mappedPlayers })
  } catch (error: any) {
    console.error('Error in administrative players query route:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
