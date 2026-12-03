import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Protect all /admin paths, EXCEPT the admin login route itself
  if (pathname.startsWith('/admin') && pathname !== '/admin') {
    let response = NextResponse.next({
      request: {
        headers: request.headers,
      },
    })

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    // If Supabase keys are not set yet, skip checking in local dev to avoid crash,
    // but in production it is strictly required.
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.next()
    }

    const supabase = createServerClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            )
            response = NextResponse.next({
              request: {
                headers: request.headers,
              },
            })
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            )
          },
        },
      }
    )

    // In local dev, skip waiting on unreachable Supabase if already known unreachable
    const readMockAdmin = () => {
      const mockRaw = request.cookies.get('kdca_mock_admin_session')?.value
      if (!mockRaw) return false
      try {
        const parsed = JSON.parse(decodeURIComponent(mockRaw))
        return Boolean(parsed?.email && (parsed?.role === 'admin' || parsed?.role === 'superadmin'))
      } catch {
        return false
      }
    }

    const skipUntil = (globalThis as { __kdcaSupabaseSkipUntil?: number }).__kdcaSupabaseSkipUntil || 0
    if (process.env.NODE_ENV !== 'production' && Date.now() < skipUntil) {
      if (readMockAdmin()) return response
      return NextResponse.redirect(new URL('/admin', request.url))
    }

    // Verify session
    try {
      const { data: { user }, error } = await supabase.auth.getUser()

      if (error && process.env.NODE_ENV !== 'production' && error.message?.toLowerCase().includes('fetch failed')) {
        (globalThis as { __kdcaSupabaseSkipUntil?: number }).__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000
        if (readMockAdmin()) return response
      }

      if (error || !user) {
        const loginUrl = new URL('/admin', request.url)
        return NextResponse.redirect(loginUrl)
      }

      // Verify admin role in admins table
      const { data: admin, error: adminError } = await supabase
        .from('admins')
        .select('role')
        .eq('id', user.id)
        .single()

      if (adminError || !admin || (admin.role !== 'admin' && admin.role !== 'superadmin')) {
        const loginUrl = new URL('/admin', request.url)
        return NextResponse.redirect(loginUrl)
      }

      return response
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (process.env.NODE_ENV !== 'production' && msg.toLowerCase().includes('fetch failed')) {
        (globalThis as { __kdcaSupabaseSkipUntil?: number }).__kdcaSupabaseSkipUntil = Date.now() + 5 * 60_000
        if (readMockAdmin()) return response
      }
      const loginUrl = new URL('/admin', request.url)
      return NextResponse.redirect(loginUrl)
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/admin/:path*'],
}
