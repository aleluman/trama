import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Suspense, use, useLayoutEffect } from "react";
import { createForms, defineEndpoints, defineForm, endpoint, field } from "trama-forms/core";
import {
  createReactBinding,
  initialFromQuery,
  OutputBoundary,
  useOutputs,
  useRows,
} from "trama-forms/react";
import { act, createElement as h, deferred, flush, recording } from "./helpers/react.mjs";
import { scriptedLoader } from "./helpers/scripted-loader.mjs";
import { hydrate, noWarnings, serve, stream } from "./helpers/server.mjs";

const endpoints = defineEndpoints({
  contacts: endpoint.list(() => Promise.resolve([{ value: 1, label: "Ada" }])),
  price: endpoint.value(() => Promise.resolve(1001)),
});
const forms = createForms({ endpoints: [endpoints] });
const order = forms.defineForm({
  fields: { title: forms.field.text(), contact: forms.field.async("contacts") },
  collections: { lines: { fields: { description: forms.field.text() } } },
  outputs: ({ output }) => ({ heading: output(({ title }) => title.toUpperCase()) }),
});

function orderExample() {
  const { loader, calls } = scriptedLoader();
  const commits = [];
  const rowKeys = [];
  const binding = createReactBinding(
    {
      text: recording(commits),
      async: function Contact(props) {
        useLayoutEffect(() => {
          commits.push(props);
        });
        return h(
          "button",
          { id: props.id, type: "button", onClick: props.list.open },
          props.list.status,
        );
      },
    },
    { loader },
  );
  return { App: orderView(binding, rowKeys), calls, commits, rowKeys };
}

function orderView({ Field, useFormSession, useFormState }, rowKeys) {
  function Row({ row }) {
    const state = useFormState(row);
    return h("div", { "data-row-dirty": state.dirty }, h(Field, { row, name: "description" }));
  }
  function Rows({ session }) {
    const keys = useRows(session, "lines");
    const { dirty } = useFormState(session, "lines");
    useLayoutEffect(() => {
      rowKeys.push(keys);
    });
    return h(
      "div",
      { "data-lines-dirty": dirty },
      ...keys.map((key) => h(Row, { key, row: session.row("lines", key) })),
    );
  }
  function Content({ session }) {
    const { dirty } = useFormState(session);
    const { heading } = useOutputs(session);
    return h(
      "form",
      { "data-form-dirty": dirty },
      h("h2", null, heading),
      h(Field, { session, name: "title" }),
      h(Field, { session, name: "contact" }),
      h(Rows, { session }),
    );
  }
  return function App() {
    const { session } = useFormSession(order, {
      scope: "contacts",
      initial: { title: "Order", lines: [{ description: "Pencils" }] },
    });
    return h(Content, { session });
  };
}

test("a synchronous form renders its opening, hydrates once, and stays interactive", async (t) => {
  const { App, calls, commits, rowKeys } = orderExample();
  const html = serve(h(App));
  assert.match(html, /<h2>ORDER<\/h2>/u);
  assert.match(html, /value="Order"/u);
  assert.match(html, /value="Pencils"/u);
  assert.match(html, /data-form-dirty="false".*data-lines-dirty="false".*data-row-dirty="false"/u);
  assert.match(html, />idle<\/button>/u);
  assert.equal(calls.length, 0);

  const view = await hydrate(html, h(App));
  t.after(view.unmount);
  const parsed = document.createElement("template");
  parsed.innerHTML = html;
  assert.equal(view.container.innerHTML, parsed.innerHTML);
  noWarnings(view);
  assert.deepEqual(
    commits.map(({ name }) => name),
    ["title", "contact", "description"],
  );
  assert.equal(rowKeys.length, 1);
  assert.equal(calls.length, 0);

  await act(() => {
    const input = view.container.querySelector('input[name="title"]');
    input.value = "Updated";
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  assert.equal(view.container.querySelector("h2").textContent, "UPDATED");
  assert.equal(view.container.querySelector("form").dataset.formDirty, "true");
  assert.equal(rowKeys.length, 2);
  assert.equal(rowKeys[1], rowKeys[0]);
  assert.equal(calls.length, 0);

  await act(() => view.container.querySelector("button").click());
  assert.equal(calls.length, 1);
  await act(() => calls[0].resolve());
  assert.equal(view.container.querySelector("button").textContent, "ready");
});

test("initialFromQuery renders and hydrates loading before opening from TanStack Query data", async (t) => {
  const definition = defineForm({ fields: { title: field.text() } });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  t.after(() => client.clear());
  const pending = deferred();
  const commits = [];
  const { useFormSession } = createReactBinding({ text: () => null });
  function App() {
    const query = useQuery({
      queryKey: ["task"],
      queryFn: () => pending.promise,
      staleTime: Infinity,
    });
    const editor = useFormSession(definition, { initial: initialFromQuery(query) });
    useLayoutEffect(() => {
      commits.push(editor.status);
    });
    return h(
      "output",
      null,
      editor.status === "ready" ? editor.session.getSnapshot().values.title : editor.status,
    );
  }
  const element = h(QueryClientProvider, { client }, h(App));
  const html = serve(element);
  assert.equal(html, "<output>loading</output>");
  const view = await hydrate(html, element);
  t.after(view.unmount);
  assert.equal(view.container.innerHTML, html);
  assert.deepEqual(commits, ["loading"]);
  noWarnings(view);
  await act(() => pending.resolve({ title: "Saved task" }));
  await flush();
  assert.equal(view.container.textContent, "Saved task");
});

const priced = forms.defineForm({
  fields: { price: forms.field.number({ default: 5 }) },
  rules: { price: { query: { endpoint: "price", params: () => ({}) } } },
});

test("server rendering starts an opening query only when its field is omitted from initial", async () => {
  const { loader, calls } = scriptedLoader();
  const { Field, useFormSession } = createReactBinding(
    { number: ({ value }) => h("output", null, value) },
    { loader },
  );
  function App({ initial }) {
    const { session } = useFormSession(priced, { scope: "orders", initial });
    return h(Field, { session, name: "price" });
  }

  assert.equal(serve(h(App, { initial: { price: 7 } })), "<output>7</output>");
  assert.equal(calls.length, 0);
  const html = serve(h(App));
  assert.equal(calls.length, 1);
  assert.equal(await calls[0].resolve(), 1001);
  assert.equal(html, "<output>5</output>");
});

test("streaming renders the opening even if a query responds before a suspended field renders", async () => {
  const { loader, calls } = scriptedLoader();
  const { Field, useFormSession } = createReactBinding(
    { number: ({ value }) => h("output", null, value) },
    { loader },
  );
  const attempted = deferred();
  const pending = deferred();
  function Late({ session }) {
    attempted.resolve(session);
    use(pending.promise);
    return h(Field, { session, name: "price" });
  }
  function App() {
    const { session } = useFormSession(priced, { scope: "orders" });
    return h(
      "form",
      null,
      h(Field, { session, name: "price" }),
      h(Suspense, { fallback: "Waiting" }, h(Late, { session })),
    );
  }

  const html = stream(h(App));
  const session = await Promise.race([attempted.promise, html]);
  try {
    assert.equal(calls.length, 1);
    await calls[0].resolve();
    assert.equal(session.getSnapshot().values.price, 1001);
  } finally {
    pending.resolve();
  }
  const prices = [...(await html).matchAll(/<output>([^<]*)<\/output>/gu)].map(
    ([, price]) => price,
  );
  assert.deepEqual(prices, ["5", "5"]);
});

function Heading({ session }) {
  return h("h2", null, useOutputs(session).heading);
}

test("an output error reaches Suspense or escapes the server render", () => {
  const failing = defineForm({
    fields: { title: field.text() },
    outputs: ({ output }) => ({
      heading: output(() => {
        throw new Error("Missing heading");
      }),
    }),
  });
  const { useFormSession } = createReactBinding({ text: () => null });
  function App({ suspense }) {
    const { session } = useFormSession(failing);
    const output = h(
      OutputBoundary,
      { session, fallback: "Output fallback" },
      h(Heading, { session }),
    );
    return suspense ? h(Suspense, { fallback: h("p", null, "Suspense fallback") }, output) : output;
  }

  const html = serve(h(App, { suspense: true }));
  assert.match(html, /<p>Suspense fallback<\/p>/u);
  assert.doesNotMatch(html, /Output fallback/u);
  assert.throws(() => serve(h(App)), /Output "heading": calculation failed: Missing heading/u);
});

test("the built React entry starts with the client directive", async () => {
  const react = await readFile(new URL(import.meta.resolve("trama-forms/react")), "utf8");
  const core = await readFile(new URL(import.meta.resolve("trama-forms/core")), "utf8");
  assert.match(react, /^"use client";/u);
  assert.doesNotMatch(core, /^["']use client["']/u);
});
