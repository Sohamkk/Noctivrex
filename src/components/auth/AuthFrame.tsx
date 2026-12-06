import type { ReactNode } from 'react';
import { PageHeader } from '../brand/PageHeader';

interface AuthFrameProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

export function AuthFrame({ eyebrow, title, description, children }: AuthFrameProps) {
  return (
    <div className="account-page">
      <PageHeader />
      <main className="account-layout page-width">
        <section className="account-intro">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p>{description}</p>
          <span className="account-mark" aria-hidden="true">NV</span>
        </section>
        <section className="account-card" aria-label="Account form">
          {children}
        </section>
      </main>
      <footer className="account-footer page-width">
        <span>Noctivrex · Set it once. We do the math.</span>
        <span>Estimates only. Not medical advice.</span>
      </footer>
    </div>
  );
}
