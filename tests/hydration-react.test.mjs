import assert from "node:assert/strict";
import { test } from "node:test";
import { StrictMode, Suspense, useLayoutEffect } from "react";
import { createForms, defineEndpoints, endpoint } from "trama-forms/core";
import { createReactBinding, useOutputs, useRows } from "trama-forms/react";
import { act, createElement as h } from "./helpers/react.mjs";
import { scriptedLoader } from "./helpers/scripted-loader.mjs";
import { gate, hydrate, noWarnings, serve } from "./helpers/server.mjs";

const endpoints = defineEndpoints({
  price: endpoint.value(() => Promise.resolve(1001)),
  linePrice: endpoint.value((_, { quantity }) => Promise.resolve(quantity * 10)),
  contacts: endpoint.list(() => Promise.resolve([])),
});
const { defineForm, field } = createForms({ endpoints: [endpoints] });
const definition = defineForm({
  fields: {
    customer: field.number(),
    price: field.number({ default: 5 }),
    note: field.text(),
    contact: field.async("contacts"),
  },
  collections: {
    lines: { fields: { quantity: field.number(), amount: field.number({ default: 1 }) } },
  },
  outputs: ({ output }) => ({ caption: output(({ note }) => note.toUpperCase()) }),
  rules: {
    price: {
      query: { endpoint: "price", params: ({ customer }) => (customer === null ? undefined : {}) },
    },
    contact: { params: ({ price }) => (price > 100 ? { price } : undefined) },
    lines: {
      each: {
        amount: {
          query: {
            endpoint: "linePrice",
            params: ({ quantity }) => (quantity === null ? undefined : { quantity }),
          },
        },
      },
    },
  },
});

function order() {
  const { loader, calls } = scriptedLoader();
  const commits = [];
  function Renderer({ id, name, list, value }) {
    const text = list?.status ?? String(value);
    useLayoutEffect(() => {
      commits.push({ name, text });
    });
    return h("output", { id, "data-field": name }, text);
  }
  const binding = createReactBinding(
    { text: Renderer, number: Renderer, async: Renderer },
    { loader },
  );

  async function hydrateOrder(t, { Content, initial, controls, before, strict = false }) {
    const { Gate, close, open } = gate();
    function App() {
      const { session } = binding.useFormSession(definition, { scope: "orders", initial });
      return h(
        "div",
        null,
        controls?.(session),
        h(Suspense, { fallback: "Waiting" }, h(Gate, null, h(Content, { session }))),
      );
    }
    const element = strict ? h(StrictMode, null, h(App)) : h(App);
    const html = serve(element);
    const serverRequests = calls.length;
    close();
    const view = await hydrate(html, element, async (container) => {
      await before(container, calls.slice(serverRequests));
      assert.deepEqual(commits, [], "the field renderers have not hydrated yet");
      assert.equal(container.innerHTML, html, "the boundary still contains its server HTML");
      await act(open);
    });
    t.after(view.unmount);
    return view;
  }

  return { ...binding, hydrateOrder, commits };
}

async function resolveQueries(_container, requests) {
  assert.ok(requests.length > 0);
  await act(() => Promise.all(requests.map((request) => request.resolve())));
}

for (const strict of [false, true]) {
  test(`a deferred field hydrates after its opening query responds${strict ? " in StrictMode" : ""}`, async (t) => {
    const { Field, commits, hydrateOrder } = order();
    function Content({ session }) {
      return h(
        "section",
        null,
        h(Field, { session, name: "price" }),
        h(Field, { session, name: "note" }),
      );
    }
    const view = await hydrateOrder(t, {
      Content,
      initial: { customer: 1, note: "Unchanged" },
      before: resolveQueries,
      strict,
    });
    noWarnings(view);
    assert.equal(view.container.querySelector('[data-field="price"]').textContent, "1001");
    const prices = commits.filter(({ name }) => name === "price").map(({ text }) => text);
    assert.equal(prices[0], "5");
    assert.equal(prices.at(-1), "1001");
    if (!strict) assert.equal(commits.filter(({ name }) => name === "note").length, 1);
  });
}

test("a deferred form state updates an attribute after hydration", async (t) => {
  const { useFormState, hydrateOrder } = order();
  function Content({ session }) {
    const { dirty } = useFormState(session);
    return h("button", { disabled: !dirty }, "Save");
  }
  const view = await hydrateOrder(t, {
    Content,
    initial: { customer: 1 },
    before: resolveQueries,
  });
  assert.equal(view.container.querySelector("button").disabled, false);
  noWarnings(view);
});

test("a deferred row hydrates its field and state before showing its query response", async (t) => {
  const { Field, useFormState, hydrateOrder } = order();
  function Content({ session }) {
    const [key] = useRows(session, "lines");
    const row = session.row("lines", key);
    const { dirty } = useFormState(row);
    return h("div", { "data-dirty": dirty }, h(Field, { row, name: "amount" }));
  }
  const view = await hydrateOrder(t, {
    Content,
    initial: { lines: [{ quantity: 2 }] },
    before: resolveQueries,
  });
  noWarnings(view);
  assert.equal(view.container.querySelector("output").textContent, "20");
  assert.equal(view.container.querySelector("[data-dirty]").dataset.dirty, "true");
});

function Summary({ session }) {
  const keys = useRows(session, "lines");
  const { caption } = useOutputs(session);
  return h("section", null, h("h2", null, caption), h("output", null, keys.length));
}

test("deferred outputs and rows catch up with edits from the hydrated form", async (t) => {
  const { hydrateOrder } = order();
  const view = await hydrateOrder(t, {
    Content: Summary,
    initial: { note: "Order", lines: [{}] },
    controls: (session) =>
      h(
        "button",
        {
          onClick: () => {
            session.edit("note", "Updated");
            session.add("lines", [{}]);
          },
        },
        "Update",
      ),
    before: async (container) => {
      await act(() => container.querySelector("button").click());
    },
  });
  noWarnings(view);
  assert.equal(view.container.querySelector("h2").textContent, "UPDATED");
  assert.equal(view.container.querySelector("output").textContent, "2");
});

test("a deferred async option list hydrates suspended and then shows its new parameters", async (t) => {
  const { Field, commits, hydrateOrder } = order();
  const view = await hydrateOrder(t, {
    Content: ({ session }) => h(Field, { session, name: "contact" }),
    initial: { customer: 1 },
    before: resolveQueries,
  });
  noWarnings(view);
  assert.equal(view.container.querySelector("output").textContent, "idle");
  assert.deepEqual(
    commits.map(({ text }) => text),
    ["suspended", "idle"],
  );
});
