import { useEffect, useRef, useState } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { defineForm, field, type Session } from "trama-forms/core";
import { messageOf } from "../../lib/format";
import { Field, useFormSession, useFormState } from "../../ui/form-ui";

const contact = defineForm({ fields: { name: field.text({ label: "Name" }) } });
const initial = { name: "Ana Pérez" };
// The guide runs the server renderer in the browser to show the HTML it produces. It loads
// only with this demo.
const serverRenderer = () => import("react-dom/server");

function ContactForm() {
  const editor = useFormSession(contact, { initial });
  return editor.status === "ready" ? <ContactFields session={editor.session} /> : null;
}

function ContactFields({ session }: { session: Session<typeof contact> }) {
  const { dirty } = useFormState(session);
  return (
    <>
      <Field session={session} name="name" />
      <output>{dirty ? "Edited" : "Saved name"}</output>
    </>
  );
}

function ServerMarkup({ html }: { html: string | undefined }) {
  return html === undefined ? null : (
    <pre
      aria-label="Server-rendered HTML"
      style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
    >
      <code>{html}</code>
    </pre>
  );
}

export function Demo() {
  const [html, setHtml] = useState<string>();
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string>();
  const preview = useRef<HTMLDivElement>(null);
  const root = useRef<Root | null>(null);
  useEffect(() => {
    let active = true;
    void serverRenderer()
      .then(({ renderToString }) => {
        if (active) setHtml(renderToString(<ContactForm />));
      })
      .catch((cause: unknown) => {
        if (active) setError(messageOf(cause));
      });
    return () => {
      active = false;
      const mounted = root.current;
      // Let the guide finish removing the demo before unmounting the nested root.
      if (mounted !== null) queueMicrotask(() => mounted.unmount());
    };
  }, []);
  const hydrate = () => {
    const container = preview.current;
    if (container === null || html === undefined || root.current !== null) return;
    container.innerHTML = html;
    root.current = hydrateRoot(container, <ContactForm />, {
      onRecoverableError: (cause) => setError(messageOf(cause)),
    });
    setHydrated(true);
  };

  return (
    <>
      <ServerMarkup html={html} />
      <div className="actions">
        <button type="button" disabled={html === undefined || hydrated} onClick={hydrate}>
          Hydrate form
        </button>
      </div>
      <div ref={preview} />
      {error !== undefined && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
