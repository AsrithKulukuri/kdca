import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="bg-[#050001] border-t border-gold/15 px-5 md:px-10 py-10 md:py-12">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 mb-10">
        <div className="max-w-xs">
          <div className="text-[14px] tracking-[2px] text-gold font-sans uppercase mb-2.5">Khammam District Cricket Association</div>
          <p className="text-xs text-text-muted font-sans leading-[1.7] max-w-[240px]">
            Official cricket body of Khammam District, affiliated to Hyderabad Cricket Association (HCA).
          </p>
        </div>
        <div className="flex flex-col">
          <h4 className="text-[11px] tracking-[2px] text-gold uppercase font-sans mb-4">Programs</h4>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Junior academy</Link>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Senior elite</Link>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Women's cricket</Link>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Coaching courses</Link>
        </div>
        <div className="flex flex-col">
          <h4 className="text-[11px] tracking-[2px] text-gold uppercase font-sans mb-4">Quick links</h4>
          <Link href="/register" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Register</Link>
          <Link href="/dashboard" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Membership status</Link>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">KDCA contacts</Link>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">HCA affiliation</Link>
        </div>
        <div className="flex flex-col">
          <h4 className="text-[11px] tracking-[2px] text-gold uppercase font-sans mb-4">Contact</h4>
          <Link href="#" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">Khammam HQ</Link>
          <Link href="mailto:info@kdca.org.in" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">info@kdca.org.in</Link>
          <Link href="tel:+914012345678" className="text-[13px] text-text-muted font-sans mb-2 hover:text-gold transition-colors">+91 40 1234 5678</Link>
        </div>
      </div>
      <div className="border-t border-white/5 pt-6 flex flex-col md:flex-row justify-between items-center gap-4 text-center md:text-left">
        <div className="text-xs text-text-muted font-sans">© 2026 Khammam District Cricket Association (KDCA). Affiliated by Hyderabad Cricket Association (HCA). All rights reserved.</div>
        <div className="text-xs text-text-muted font-sans flex items-center justify-center md:justify-end gap-2.5">
          <Link href="/privacy" className="hover:text-gold transition-colors">Privacy Policy</Link>
          <span>·</span>
          <Link href="/terms" className="hover:text-gold transition-colors">Terms of Use</Link>
          <span>·</span>
          <Link href="/refund" className="hover:text-gold transition-colors">Refund Policy</Link>
          <span>·</span>
          <Link href="/admin" className="hover:text-gold transition-colors font-bold uppercase tracking-[0.5px]">Admin Portal</Link>
        </div>
      </div>
    </footer>
  );
}
