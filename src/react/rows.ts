import { useCallback, useSyncExternalStore } from "react";
import type { CollectionName, FormDefinition, RowKey, Session, Snapshot } from "../core/index.js";
import { openedSnapshot } from "./field.js";

// The keys of the rows of a collection, in visual order. The array keeps its
// identity while the rows of the collection and their order do not change, so
// a table that renders them does not render again on every key stroke. The
// server and the hydration render the keys of the opening.
export const useRows = <D extends FormDefinition, N extends CollectionName<D>>(
  session: Session<D>,
  collection: N,
): readonly RowKey<N>[] => {
  const select = useCallback(
    () => keysOf(session.getSnapshot(), collection),
    [session, collection],
  );
  const server = useCallback(
    () =>
      keysOf(
        openedSnapshot(session, () => session.getSnapshot()),
        collection,
      ),
    [session, collection],
  );
  return useSyncExternalStore(session.subscribe, select, server);
};
const keysOf = <D extends FormDefinition, N extends CollectionName<D>>(
  snapshot: Snapshot<D>,
  collection: N,
) => {
  const keys = snapshot.rows[collection];
  if (keys === undefined) throw new Error(`Unknown collection "${collection}"`);
  return keys;
};
