import QRCode from 'qrcode'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function POST(req: Request) {
  try {
    const { id, name, type, age_group } = await req.json()
    const data = `KDCA|${type}|${id}`

    const buffer = await QRCode.toBuffer(data, {
      width: 512,
      margin: 4,
      errorCorrectionLevel: 'H',
      color: { dark: '#000000', light: '#FFFFFF' }
    })

    // Ensure the qr-codes storage bucket exists
    try {
      await supabaseAdmin.storage.createBucket('qr-codes', {
        public: true
      })
    } catch (e) {
      // Ignore errors if the bucket already exists
    }

    // Upload to Supabase storage qr-codes bucket
    const path = `${type}/${id}.png`
    const { error: uploadError } = await supabaseAdmin.storage
      .from('qr-codes')
      .upload(path, buffer, { contentType: 'image/png', upsert: true })

    if (uploadError) {
      console.error('Error uploading QR code:', uploadError)
      return Response.json({ error: uploadError.message }, { status: 500 })
    }

    const { data: urlData, error: urlError } = await supabaseAdmin.storage
      .from('qr-codes')
      .createSignedUrl(path, 31536000) // 1 year expiry

    if (urlError || !urlData) {
      console.error('Error creating signed URL for QR code:', urlError)
      return Response.json({ error: urlError?.message || 'Failed to create signed URL' }, { status: 500 })
    }

    // Save URL to profiles or camp_registrations
    const table = type === 'player' ? 'profiles' : 'camp_registrations'
    const { error: dbError } = await supabaseAdmin
      .from(table)
      .update({ qr_code_url: urlData.signedUrl })
      .eq('id', id)

    if (dbError) {
      console.error(`Error updating ${table} qr_code_url:`, dbError)
      return Response.json({ error: dbError.message }, { status: 500 })
    }

    return Response.json({ qr_url: urlData.signedUrl })
  } catch (error: any) {
    console.error('Error in QR code generation API:', error)
    return Response.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
