import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getHealth } from '../api/client.js';
import './HomePage.css';

const steps = [
  ['01', 'Find your pathway', 'Explore NFST and NOS schemes, with requirements and versioned rules in one place.'],
  ['02', 'Build your application', 'Bring your details and documents together, with a clear history of every revision.'],
  ['03', 'Move forward with clarity', 'Understand extracted evidence and rule checks with read-only AI guidance.']
];

export function HomePage() {
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['health'], queryFn: getHealth, retry: false });
  const health = data?.data;

  return (
    <div className="landing-page">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
          <p className="landing-eyebrow"><span /> OPPORTUNITY, WITH A CLEARER PATH</p>
          <h1 id="landing-title">Your ambition.<br />A world of<br /><em>possibilities.</em></h1>
          <p className="landing-intro">A clearer path from scholarship application to review. Discover NFST and NOS opportunities with TribalScholar AI.</p>
          <div className="landing-actions">
            <Link className="landing-button" to="/schemes">Explore scholarships <span aria-hidden="true">↗</span></Link>
            <a className="landing-text-link" href="#how-it-works">See how it works <span aria-hidden="true">↓</span></a>
          </div>
          <div className="landing-hero-note"><span aria-hidden="true">✧</span> Built for applicants. Designed for transparent review.</div>
        </div>
        <div className="landing-art" role="img" aria-label="Illustration of an application journey connecting documents, evidence and review">
          <div className="landing-orbit landing-orbit-one" /><div className="landing-orbit landing-orbit-two" />
          <span className="landing-art-star star-one">✳</span><span className="landing-art-star star-two">✧</span>
          <div className="landing-art-label">BIG DREAMS. CLEAR NEXT STEPS.</div>
          <div className="landing-document">
            <div className="landing-document-top"><span className="landing-mark">T<span>↗</span></span><span>YOUR NEXT CHAPTER<br /><b>Starts here.</b></span></div>
            <div className="landing-document-line" /><div className="landing-document-line short" />
            <div className="landing-document-row"><span>01</span><div><b>Your application</b><small>Every detail, together</small></div><i>✓</i></div>
            <div className="landing-document-row"><span>02</span><div><b>Your evidence</b><small>Connected to the source</small></div><i>✓</i></div>
            <div className="landing-document-row"><span>03</span><div><b>Your next step</b><small>Clarity at every stage</small></div><i>↗</i></div>
            <div className="landing-document-footer"><span /> A more informed journey</div>
          </div>
          <div className="landing-floating landing-floating-top"><span>↗</span><div>Go further<b>Research & discovery</b></div></div>
          <div className="landing-floating landing-floating-bottom"><span>◎</span><div>Think bigger<b>Opportunities abroad</b></div></div>
          <div className="landing-art-caption">An illustrated journey · Scholarship scrutiny prototype</div>
        </div>
      </section>
      <section className="landing-schemes" aria-label="Scholarship pathways">
        <div className="landing-schemes-label">TWO PATHWAYS.<br /><b>ONE PLACE TO BEGIN.</b></div>
        <Link to="/schemes/NFST"><span className="landing-scheme-icon" aria-hidden="true">⌁</span><div><span className="landing-scheme-code">NFST</span><h2>National Fellowship for ST Students</h2><p>Take your research ambitions further.</p></div><span className="landing-scheme-arrow" aria-hidden="true">↗</span></Link>
        <Link to="/schemes/NOS"><span className="landing-scheme-icon" aria-hidden="true">◎</span><div><span className="landing-scheme-code">NOS</span><h2>National Overseas Scholarship</h2><p>Open a new chapter beyond borders.</p></div><span className="landing-scheme-arrow" aria-hidden="true">↗</span></Link>
      </section>
      <section className="landing-process" id="how-it-works" aria-labelledby="process-title">
        <div className="landing-section-heading"><div><p className="landing-eyebrow">LESS GUESSWORK. MORE DIRECTION.</p><h2 id="process-title">A clearer journey, at every step.</h2></div><p>From your first question to an informed review,<br />keep the important things connected.</p></div>
        <div className="landing-step-grid">{steps.map(([number, title, description]) => <article key={number}><span className="landing-step-number">{number}</span><h3>{title}</h3><p>{description}</p></article>)}</div>
      </section>
      <footer className="landing-footer">
        <div><b>Human decisions. AI-assisted clarity.</b><p>AI provides read-only guidance. Official scheme notifications always prevail.</p></div>
        <details className="landing-status"><summary><span className={isError ? 'landing-status-dot offline' : 'landing-status-dot'} />{isLoading ? 'Checking services' : isError ? 'Service unavailable' : 'Prototype service status'} <span aria-hidden="true">+</span></summary>
          <div className="landing-status-panel" aria-live="polite">
            {isLoading && <p>Checking API health...</p>}
            {isError && <p>API unreachable: {error?.message || 'Unknown error'}</p>}
            {health && <dl><div><dt>Service</dt><dd>{health.service} ({health.status})</dd></div><div><dt>Database</dt><dd>{health.db?.connected ? 'Connected' : health.db?.configured ? 'Configured' : 'Fixture mode (not configured)'}</dd></div><div><dt>AI Provider</dt><dd>{health.ai?.provider} ({health.ai?.enabled ? 'enabled' : 'disabled / fixture'})</dd></div></dl>}
          </div>
        </details>
      </footer>
    </div>
  );
}
