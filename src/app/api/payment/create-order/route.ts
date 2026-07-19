import Razorpay from 'razorpay'

export async function POST(req: Request) {
  try {
    const { amount, camp_registration_id } = await req.json()
    
    // Lazily initialize Razorpay client inside route handler
    const razorpay = new Razorpay({
      key_id: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_placeholder',
      key_secret: process.env.RAZORPAY_KEY_SECRET || 'placeholder_secret',
    })

    const order = await razorpay.orders.create({
      amount: amount * 100, // paise
      currency: 'INR',
      receipt: camp_registration_id,
    })
    
    return Response.json({ order_id: order.id })
  } catch (error: any) {
    console.error('Error in create-order API:', error)
    return Response.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
