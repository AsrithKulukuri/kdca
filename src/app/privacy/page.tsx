import React from 'react';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#050001] py-10 sm:py-16 px-4 sm:px-5 md:px-10">
      <div className="max-w-4xl mx-auto bg-[#0a0a0a] p-5 sm:p-8 md:p-12 rounded-xl border border-white/10 shadow-2xl">
        <div className="mb-12 text-center">
          <h1 className="text-3xl md:text-4xl font-sans uppercase tracking-[2px] text-gold mb-4">Privacy Policy</h1>
          <p className="text-xs text-text-muted font-sans">Last updated: {new Date().toLocaleDateString()}</p>
        </div>
        
        <div className="space-y-10 text-[14px] md:text-[15px] text-white/80 font-sans leading-[1.8]">
          <p>
            The New Khammam District Cricket Association (KDCA) is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you visit our website and use our services.
          </p>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">1. Information Collected</h2>
            <p className="mb-3">When you register for academies, tournaments, memberships, or make payments on our platform, we may collect the following personal information:</p>
            <ul className="list-disc pl-5 space-y-2 text-text-muted">
              <li>Full Name</li>
              <li>Email Address</li>
              <li>Phone Number</li>
              <li>Residential Address</li>
              <li>Payment Details (processed securely via PhonePe; we do not store full credit/debit card numbers on our servers)</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">2. Purpose of Data Collection</h2>
            <p className="mb-3">We collect your information for the following purposes:</p>
            <ul className="list-disc pl-5 space-y-2 text-text-muted">
              <li>Processing registrations and managing memberships.</li>
              <li>Facilitating secure transactions.</li>
              <li>Communicating important updates regarding events, schedules, and association news.</li>
              <li>Improving our website and user experience.</li>
              <li>Complying with legal and regulatory obligations.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">3. Data Security</h2>
            <p>
              We implement a variety of security measures to maintain the safety of your personal information. Our website uses secure protocols (HTTPS) to encrypt data during transmission. However, no method of transmission over the internet is 100% secure, and we cannot guarantee absolute security.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">4. Third-Party Payment Processing</h2>
            <p>
              All financial transactions on our platform are securely processed through the <strong className="text-white">PhonePe Payment Gateway</strong>. PhonePe adheres to strict security standards and Reserve Bank of India (RBI) regulations. KDCA does not store your sensitive payment information (like card numbers or UPI PINs). Please refer to PhonePe's Privacy Policy for more information on how they handle your payment data.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">5. Cookies</h2>
            <p>
              Our website may use "cookies" to enhance user experience. Cookies are small files placed on your device to understand site usage and improve content and offerings. You may choose to set your web browser to refuse cookies, but doing so may affect the functionality of certain parts of the site.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">6. User Rights</h2>
            <p>
              You have the right to request access to the personal information we hold about you. You may also request corrections to any inaccurate data or ask for the deletion of your personal information, subject to our legal and administrative obligations.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">7. Contact Information</h2>
            <p className="mb-3">If you have any questions or concerns about this Privacy Policy or our data practices, please contact us at:</p>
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
