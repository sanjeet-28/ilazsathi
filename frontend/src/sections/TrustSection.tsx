import { SectionHeading } from '../components/SectionHeading';

export function TrustSection() {
  return (
    <section id="trust" className="section section--tint">
      <div className="container">
        <SectionHeading
          eyebrow="Safety &amp; Credibility"
          title="Our Doctor Verification Approach"
          description="Trust in healthcare starts with verifying credentials before profiles go live."
        />

        <div className="trust-card">
          <div className="trust-points">
            <div className="trust-point">
              <h3>Manual Admin Review</h3>
              <p>
                Every doctor registration and medical registration document will be reviewed by a
                platform administrator before the profile becomes publicly discoverable.
              </p>
            </div>
            <div className="trust-point">
              <h3>No Paid Verification</h3>
              <p>
                Professional verification is strictly based on credential review. Paid promotion or
                visibility never grants verification status.
              </p>
            </div>
            <div className="trust-point">
              <h3>Protected Booking Rules</h3>
              <p>
                Patients will only be able to request appointments with doctors who have completed
                and passed the verification process.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
