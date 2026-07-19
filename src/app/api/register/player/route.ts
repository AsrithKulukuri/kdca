import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { encrypt } from '@/lib/encryption'

export async function POST(req: Request) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized. Please verify OTP first.' }, { status: 401 })
    }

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
      photoPath,
      aadhaarPath
    } = await req.json()

    if (!fullName || !dob || !ageGroup || !role || !experience || !aadhaarNumber || !photoPath || !aadhaarPath) {
      return NextResponse.json({ error: 'Missing required profile parameters.' }, { status: 400 })
    }

    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '')
    if (cleanAadhaar.length !== 12) {
      return NextResponse.json({ error: 'Aadhaar must be exactly 12 numerical digits.' }, { status: 400 })
    }

    const aadhaarLast4 = cleanAadhaar.slice(-4)
    const aadhaarEncrypted = encrypt(cleanAadhaar)

    // Using authenticated user's RLS policy to insert profile
    const { error: profileError } = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        full_name: fullName,
        phone: phone || user.phone || `+91${Date.now()}`, // Fallback if phone not populated
        email: email || user.email || null,
        dob,
        age_group: ageGroup,
        role,
        experience,
        cricheros_link: cricherosLink || null,
        aadhaar_last4: aadhaarLast4,
        aadhaar_encrypted: aadhaarEncrypted,
        status: 'pending'
      })

    if (profileError) {
      console.error('Error creating profile in Supabase:', profileError)
      return NextResponse.json({ error: profileError.message }, { status: 500 })
    }

    // Insert photo document into documents table
    const { error: photoDocError } = await supabase
      .from('documents')
      .insert({
        profile_id: user.id,
        doc_type: 'portrait_photo',
        storage_path: photoPath
      })

    if (photoDocError) {
      console.error('Error creating photo document:', photoDocError)
    }

    // Insert Aadhaar document into documents table
    const { error: aadhaarDocError } = await supabase
      .from('documents')
      .insert({
        profile_id: user.id,
        doc_type: 'aadhaar_card',
        storage_path: aadhaarPath
      })

    if (aadhaarDocError) {
      console.error('Error creating Aadhaar document:', aadhaarDocError)
    }

    return NextResponse.json({ success: true, userId: user.id })
  } catch (error: any) {
    console.error('Player registration API error:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
