import React from 'react';

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen bg-[#050001] py-10 sm:py-16 px-4 sm:px-5 md:px-10">
      <div className="max-w-4xl mx-auto bg-[#0a0a0a] p-5 sm:p-8 md:p-12 rounded-xl border border-white/10 shadow-2xl">
        <div className="mb-12 text-center">
          <h1 className="text-3xl md:text-4xl font-sans uppercase tracking-[2px] text-gold mb-4">Refund & Cancellation Policy</h1>
          <p className="text-xs text-text-muted font-sans">Last updated: {new Date().toLocaleDateString()}</p>
        </div>
        
        <div className="space-y-10 text-[14px] md:text-[15px] text-white/80 font-sans leading-[1.8]">
          <p>
            The New Khammam District Cricket Association (KDCA) strives to provide a seamless experience for all its members and participants. Please read our Refund & Cancellation Policy carefully before making any payments for registrations, memberships, or events.
          </p>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">1. General Refund Policy</h2>
            <p>
              Registration fees, membership fees, coaching fees, donations, and merchandise payments are <strong className="text-white">generally non-refundable</strong> once successfully processed. By completing a transaction on our website, you acknowledge and agree to these terms.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">2. Event Cancellation by KDCA</h2>
            <p>
              If an event, tournament, or academy session is officially cancelled by KDCA due to unforeseen circumstances, eligible participants will be notified, and a full refund will be initiated.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">3. Processing of Eligible Refunds</h2>
            <p className="mb-3">For eligible cancellations (as determined by KDCA):</p>
            <ul className="list-disc pl-5 space-y-2 text-text-muted">
              <li>Refunds will be processed back to the <strong className="text-white">original payment method</strong> used during the transaction.</li>
              <li>Please allow <strong className="text-white">7 to 10 business days</strong> for the refunded amount to reflect in your bank account or credit card statement, depending on your bank's processing times.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">4. Failed or Duplicate Transactions</h2>
            <p className="mb-3">In the event of a technical error resulting in a failed transaction where money has been deducted, or if a duplicate payment occurs:</p>
            <ul className="list-disc pl-5 space-y-2 text-text-muted">
              <li>The transaction will be verified with our payment partner (PhonePe).</li>
              <li>Upon successful verification, the deducted amount will be refunded to the original payment method within standard banking timelines (usually 7-10 business days).</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">5. Contact Details for Refund Requests</h2>
            <p className="mb-3">To report a duplicate transaction or request a refund under the permitted conditions, please reach out to our support team with your transaction ID and payment details:</p>
            <ul className="list-disc pl-5 space-y-2 text-text-muted">
              <li><strong className="text-white">Email:</strong> <a href="mailto:kdca@kdcacric.com" className="text-gold hover:underline inline-block py-0.5 break-all">kdca@kdcacric.com</a></li>
              <li><strong className="text-white">Phone:</strong> <a href="tel:+919849292125" className="text-gold hover:underline inline-block py-0.5">+91 98492 92125</a></li>
              <li><strong className="text-white">Address:</strong> New Khammam District Cricket Association (KDCA), Khammam, Telangana, India.</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
