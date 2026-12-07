# trama-forms

## 0.2.0

### Minor Changes

- 6f72c78: The React binding renders on the server with `renderToString`, `renderToPipeableStream`, and the Next.js App Router, and hydrates without warnings. During hydration, the hooks read the session's opening snapshot. The React entry is a client module (`"use client"`).

## 0.1.2

### Patch Changes

- 8794b45: The README links to the interactive guide published on GitHub Pages.

## 0.1.1

### Patch Changes

- b3be474: The README describes how the tag-triggered workflow stages a release for maintainer approval. This was the first release through that workflow.

## 0.1.0

### Minor Changes

- b7b2283: First public release. `trama-forms/core` defines forms and opens independent sessions with value formulas, field events, field state, form locking, derived outputs, and async fields backed by an endpoint registry. `trama-forms/react` provides `Field`, `useFormSession`, outputs, loading with TanStack Query, and a loader that shares the query cache.
