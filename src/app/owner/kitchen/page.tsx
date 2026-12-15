import { Suspense } from "react";
import { Board, type Filters } from "../orders/Board";
export default function Kitchen(props: Filters) {
  return <Suspense fallback={<p>Loading kitchen…</p>}><Board kitchen {...props}/></Suspense>;
}
