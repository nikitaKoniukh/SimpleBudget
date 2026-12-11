import { useEffect, useState } from "react";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firebase";

type Raw = Record<string, unknown>;

export interface Live<T> {
  data: T;
  loading: boolean;
  error?: Error;
}

/** Live collection subscription. Pass null to stay idle (e.g. no household yet). */
export function useCollection<T>(path: string | null, parse: (id: string, raw: Raw) => T): Live<T[]> {
  const [state, setState] = useState<Live<T[]>>({ data: [], loading: path !== null });
  useEffect(() => {
    if (!path) {
      setState({ data: [], loading: false });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      collection(db, path),
      (snap) => setState({ data: snap.docs.map((d) => parse(d.id, d.data())), loading: false }),
      (error) => setState({ data: [], loading: false, error }),
    );
    // parse functions are module-level constants
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return state;
}

/** Live document subscription; data is null when the document doesn't exist. */
export function useDocument<T>(path: string | null, parse: (id: string, raw: Raw) => T): Live<T | null> {
  const [state, setState] = useState<Live<T | null>>({ data: null, loading: path !== null });
  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      doc(db, path),
      (snap) => setState({ data: snap.exists() ? parse(snap.id, snap.data()) : null, loading: false }),
      (error) => setState({ data: null, loading: false, error }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return state;
}
