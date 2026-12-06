import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="bg-[#050001] border-t border-gold/15 px-5 md:px-10 py-10 md:py-12">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 mb-10">
        <div className="max-w-xs">
          <div className="text-[14px] tracking-[2px] text-gold font-sans uppercase mb-2.5">New Khammam District Cricket Association</div>
          <p className="text-xs text-text-muted font-sans leading-[1.7] max-w-[240px]">
            Official cricket body of Khammam District, dedicated to structured coaching, trials, and player development.
          </p>
        </div>
        <div className="flex flex-col">
          <h4 className="text-[11px] tracking-[2px] text-gold uppercase font-sans mb-3">Programs</h4>
          <Link href="#" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Junior academy</Link>
          <Link href="#" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Senior elite</Link>
          <Link href="#" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Women&apos;s cricket</Link>
          <Link href="#" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Coaching courses</Link>
        </div>
        <div className="flex flex-col">
          <h4 className="text-[11px] tracking-[2px] text-gold uppercase font-sans mb-3">Quick links</h4>
          <Link href="/register" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Register</Link>
          <Link href="/book" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Book ground</Link>
          <Link href="/dashboard" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">Membership status</Link>
          <a href="tel:+919849292125" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">KDCA contacts</a>
        </div>
        <div className="flex flex-col">
          <h4 className="text-[11px] tracking-[2px] text-gold uppercase font-sans mb-3">Contact</h4>
          <span className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5">Khammam HQ</span>
          <a href="mailto:kdca@kdcacric.com" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit break-all">kdca@kdcacric.com</a>
          <a href="tel:+919849292125" className="text-sm sm:text-[13px] text-text-muted font-sans py-1.5 hover:text-gold transition-colors w-fit">+91 98492 92125</a>
        </div>
      </div>
      <div className="border-t border-white/5 pt-6 flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
        <div className="text-xs text-text-muted font-sans">© 2026 New Khammam District Cricket Association (KDCA). All rights reserved.</div>
        <div className="text-xs text-text-muted font-sans flex flex-wrap items-center justify-center md:justify-end gap-x-2.5 gap-y-2">
          <Link href="/privacy" className="py-1 hover:text-gold transition-colors">Privacy Policy</Link>
          <span>·</span>
          <Link href="/terms" className="py-1 hover:text-gold transition-colors">Terms of Use</Link>
          <span>·</span>
          <Link href="/refund" className="py-1 hover:text-gold transition-colors">Refund Policy</Link>
          <span>·</span>
          <Link href="/admin" className="py-1 hover:text-gold transition-colors font-bold uppercase tracking-[0.5px]">Admin Portal</Link>
        </div>
      </div>
    </footer>
  );
}
