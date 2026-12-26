"use client";

// The contact page: the form is the page — a visitor lands here to send
// something — followed by what helps us act on each kind of message and what
// the site cannot help with, ending back at the free score. The form posts
// to this site's own Worker (POST /api/_site/contact), which stores the
// message in D1 and says so in the status line.
import { useState, type FormEvent } from "react";
import { Closing, Points, Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SiteSkipLink } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

export function ContactPage({ route, content, config }: NativeRouteProps) {
  const strings = uiStringsFor(config.language);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();
    if (!cleanEmail || !cleanMessage) {
      setFailed(true);
      setStatus(strings.contactInvalid);
      return;
    }
    setFailed(false);
    setBusy(true);
    setStatus(strings.contactSending);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, message: cleanMessage }),
      });
      if (response.ok) {
        setStatus(strings.contactSent);
        setEmail("");
        setMessage("");
      } else {
        setStatus(strings.contactFailed);
      }
    } catch {
      setStatus(strings.contactFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SiteSkipLink language={config.language} />
      <SiteHeader config={config} route={route} />
      <main id="main">
        <div className="psl-page-head ss-container">
          <h1>{content.h1}</h1>
          <p className="psl-lead">{inline(content.heroText)}</p>
        </div>

        <Section id="write" band>
          <form
            data-shipsite-contact
            className="psl-form"
            onSubmit={(event) => {
              void submit(event);
            }}
          >
            <div className="psl-form-field">
              <label htmlFor="contact-email">{strings.contactEmailLabel}</label>
              <input
                id="contact-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className="psl-input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="psl-form-field">
              <label htmlFor="contact-message">{strings.contactMessageLabel}</label>
              <textarea
                id="contact-message"
                name="message"
                rows={6}
                required
                className="psl-input"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>
            <button type="submit" className="psl-btn" aria-busy={busy} disabled={busy}>
              {busy ? strings.contactSending : strings.contactSend}
            </button>
            <p
              data-shipsite-status
              role="status"
              aria-live="polite"
              className={failed ? "psl-form-status psl-error" : "psl-form-status"}
            >
              {status}
            </p>
          </form>
        </Section>

        {content.sections.map((section) => {
          if (section.items?.length) {
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
                <Points
                  items={section.items.map((item) => ({
                    key: item.title,
                    title: item.title,
                    text: item.body,
                  }))}
                />
              </Section>
            );
          }
          return (
            <Section key={section.id} id={section.id} title={section.title}>
              <p>{inline(section.body)}</p>
            </Section>
          );
        })}

        {content.ctas
          .filter((cta) => cta.primary)
          .map((cta) => (
            <Closing
              key={cta.href}
              id="back-to-tool"
              title={strings.contactCloseTitle}
              line={strings.contactCloseLine}
              action={<a className="psl-btn" href={cta.href}>{cta.label}</a>}
            />
          ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export default ContactPage;
