import React from 'react';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#050001] py-10 sm:py-16 px-4 sm:px-5 md:px-10">
      <div className="max-w-4xl mx-auto bg-[#0a0a0a] p-5 sm:p-8 md:p-12 rounded-xl border border-white/10 shadow-2xl">
        <div className="mb-12 text-center">
          <h1 className="text-3xl md:text-4xl font-sans uppercase tracking-[2px] text-gold mb-4">Terms and Conditions</h1>
          <p className="text-xs text-text-muted font-sans">Last updated: {new Date().toLocaleDateString()}</p>
        </div>
        
        <div className="space-y-10 text-[14px] md:text-[15px] text-white/80 font-sans leading-[1.8]">
          <p>
            Welcome to the official website of the New Khammam District Cricket Association (KDCA). By accessing our website and utilizing our services, you agree to comply with and be bound by the following Terms & Conditions. Please review them carefully.
          </p>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">1. User Eligibility</h2>
            <p>
              To register for events, academies, memberships, or make payments on this website, you must be at least 18 years of age. Minors must have the consent and supervision of a parent or legal guardian to use our services and make transactions.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">2. Registration Process</h2>
            <p>
              When registering for academy enrollments, tournaments, events, or memberships, you agree to provide accurate, current, and complete information. KDCA reserves the right to verify the information provided and may suspend or terminate registrations that are found to be fraudulent or inaccurate.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">3. Payment Terms</h2>
            <p className="mb-3">We use <strong className="text-white">PhonePe Payment Gateway</strong> for secure online transactions. We accept payments for:</p>
            <ul className="list-disc pl-5 space-y-2 mb-3 text-text-muted">
              <li>Cricket academy registrations</li>
              <li>Tournament registrations</li>
              <li>Membership fees</li>
              <li>Coaching fees</li>
              <li>Event registrations</li>
              <li>Donations (where applicable)</li>
              <li>Merchandise</li>
            </ul>
            <p>
              By initiating a payment, you agree to the pricing and payment terms presented at the time of checkout. All payments are processed in Indian Rupees (INR) and comply with the Reserve Bank of India (RBI) guidelines.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">4. User Responsibilities</h2>
            <p>
              Users agree to use the website only for lawful purposes. You shall not post, submit, or transmit any material that is offensive, defamatory, or violates the rights of any third party. You are responsible for maintaining the confidentiality of any account credentials created on this platform.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">5. Intellectual Property</h2>
            <p>
              All content, logos, graphics, and materials on this website are the property of KDCA or its content suppliers and are protected by applicable copyright and trademark laws. You may not reproduce, distribute, or modify any content without explicit written consent from KDCA.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">6. Limitation of Liability</h2>
            <p>
              KDCA shall not be liable for any direct, indirect, incidental, or consequential damages arising out of your use of the website, registration for events, or participation in any KDCA-affiliated activities. Participation in physical sports involves inherent risks, and KDCA is not responsible for injuries sustained during training or matches.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">7. Governing Law</h2>
            <p>
              These Terms & Conditions are governed by and construed in accordance with the laws of India. Any disputes arising from these terms or your use of the website shall be subject to the exclusive jurisdiction of the courts located in Khammam, Telangana, India.
            </p>
          </section>

          <section>
            <h2 className="text-[16px] tracking-[1px] uppercase text-gold mb-4">8. Contact Information</h2>
            <p className="mb-3">For any questions regarding these Terms & Conditions, please contact us at:</p>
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
