import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { use } from "react";
import { renderToPipeableStream, renderToString } from "react-dom/server";
import { act, deferred } from "./react.mjs";
import { hydrateRoot } from "react-dom/client";

export const serve = renderToString;

export function stream(element) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const sink = new Writable({
      write(chunk, _encoding, done) {
        chunks.push(chunk);
        done();
      },
    });
    sink.once("finish", () => resolve(Buffer.concat(chunks).toString("utf8")));
    sink.once("error", reject);
    const response = renderToPipeableStream(element, {
      onAllReady: () => response.pipe(sink),
      onError: reject,
    });
  });
}

export async function hydrate(html, element, during = () => {}) {
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  const recoverable = [];
  const errors = [];
  let root;
  const unmount = async () => {
    await act(() => root?.unmount());
    container.remove();
  };
  const original = console.error;
  console.error = (...args) => errors.push(args);
  try {
    await act(() => {
      root = hydrateRoot(container, element, {
        onRecoverableError: (error) => recoverable.push(error.message),
      });
    });
    await during(container);
  } catch (error) {
    await unmount();
    throw error;
  } finally {
    console.error = original;
  }
  return { container, recoverable, errors, unmount };
}

// A hydration that React neither recovered from nor reported.
export const noWarnings = ({ recoverable, errors }) => {
  assert.deepEqual(recoverable, []);
  assert.deepEqual(errors, []);
};

// A Suspense boundary can hydrate as soon as its containing tree commits.
// Hold it until the test has applied the changes it needs to observe.
export function gate() {
  const ready = Object.assign(Promise.resolve(), { status: "fulfilled", value: undefined });
  const pending = deferred();
  let promise = ready;
  return {
    Gate({ children }) {
      use(promise);
      return children;
    },
    close() {
      promise = pending.promise;
    },
    open() {
      pending.resolve();
      return pending.promise;
    },
  };
}
