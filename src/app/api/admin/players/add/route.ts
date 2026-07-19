import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { encrypt } from '@/lib/encryption'
import { loadMockPlayers, saveMockPlayers } from '@/lib/dbServer'

export async function POST(req: Request) {
  try {
    const isSupabaseConfigured = process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("placeholder");

    const {
      fullName,
      phone,
      email,
      dob,
      ageGroup,
      role,
      experience,
      cricherosLink,
      aadhaarNumber,
      paymentStatus,
      paymentRef,
      password,
      status
    } = await req.json()

    if (!fullName || !dob || !ageGroup || !role || !experience || !aadhaarNumber || !password) {
      return NextResponse.json({ error: 'Missing required parameters.' }, { status: 400 })
    }

    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '')
    if (cleanAadhaar.length !== 12) {
      return NextResponse.json({ error: 'Aadhaar must be exactly 12 numerical digits.' }, { status: 400 })
    }

    const aadhaarLast4 = cleanAadhaar.slice(-4)
    const randomSuffix = Math.floor(10000 + Math.random() * 90000)
    const regNumber = `KDCA-2026-${randomSuffix}`
    const authEmail = `${regNumber.toLowerCase()}@kdca.org.in`

    // ==============================================================================
    // LOCAL DEV MOCK MODE FALLBACK
    // ==============================================================================
    if (!isSupabaseConfigured) {
      const mockId = `mock-user-${Date.now()}`
      const newMockPlayer = {
        id: mockId,
        reg_number: regNumber,
        password: password,
        full_name: fullName,
        phone: phone || `+91${randomSuffix}${Date.now().toString().slice(-4)}`,
        email: email || null,
        dob,
        age_group: ageGroup,
        role,
        experience,
        cricheros_link: cricherosLink || null,
        aadhaar_last4: aadhaarLast4,
        aadhaar_encrypted: btoa(`AES-256-KEY-KDCA::${cleanAadhaar}::SECURE`),
        status: status || 'approved',
        payment_status: paymentStatus || 'pending',
        payment_ref: paymentRef || null,
        qr_code_url: `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(`KDCA|player|${mockId}`)}`,
        notification_sent: false,
        created_at: new Date().toISOString()
      }

      const players = loadMockPlayers()
      players.push(newMockPlayer)
      saveMockPlayers(players)

      return NextResponse.json({ success: true, regNumber, email: authEmail, id: mockId })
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

    const aadhaarEncrypted = encrypt(cleanAadhaar)

    // Create the Auth User using service role
    const { data: authUser, error: createUserError } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: password,
      email_confirm: true
    })

    if (createUserError || !authUser.user) {
      console.error('Error creating auth user:', createUserError)
      return NextResponse.json({ error: createUserError?.message || 'Failed to create student authentication user account.' }, { status: 500 })
    }

    // Insert profile row
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .insert({
        id: authUser.user.id,
        full_name: fullName,
        phone: phone || `+91${randomSuffix}${Date.now().toString().slice(-4)}`,
        email: email || null,
        dob,
        age_group: ageGroup,
        role,
        experience,
        cricheros_link: cricherosLink || null,
        aadhaar_last4: aadhaarLast4,
        aadhaar_encrypted: aadhaarEncrypted,
        reg_number: regNumber,
        password: password,
        payment_status: paymentStatus || 'pending',
        payment_ref: paymentRef || null,
        status: status || 'approved'
      })

    if (profileError) {
      console.error('Error creating profile row:', profileError)
      // Cleanup auth user if profile creation fails
      await supabaseAdmin.auth.admin.deleteUser(authUser.user.id)
      return NextResponse.json({ error: profileError.message }, { status: 500 })
    }

    // Insert documents
    await supabaseAdmin
      .from('documents')
      .insert([
        {
          profile_id: authUser.user.id,
          doc_type: 'portrait_photo',
          storage_path: `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(fullName)}`
        },
        {
          profile_id: authUser.user.id,
          doc_type: 'aadhaar_card',
          storage_path: 'manually_uploaded_by_admin'
        }
      ])

    // Generate QR code internally
    let qrUrl = ''
    try {
      const qrRes = await fetch(new URL('/api/qr/generate', req.url).toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: authUser.user.id,
          name: fullName,
          type: 'player',
          age_group: ageGroup
        })
      })
      const qrData = await qrRes.json()
      if (qrData.qr_url) {
        qrUrl = qrData.qr_url
      }
    } catch (e) {
      console.error('QR code generation error:', e)
    }

    if (qrUrl) {
      await supabaseAdmin
        .from('profiles')
        .update({ qr_code_url: qrUrl })
        .eq('id', authUser.user.id)
    }

    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1'

    await supabaseAdmin.from('audit_logs').insert({
      admin_id: admin.id,
      target_id: authUser.user.id,
      target_type: 'player',
      action: 'created_player',
      notes: `Admin manually added student/player ${fullName} (Reg No: ${regNumber}).`,
      ip_address: ip
    })

    return NextResponse.json({ success: true, regNumber, email: authEmail, id: authUser.user.id })
  } catch (error: any) {
    console.error('Error in administrative student creation route:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
