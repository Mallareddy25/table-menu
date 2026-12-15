import { Suspense } from "react";
import { Board, type Filters } from "./Board";
export default function OrdersPage(props: Filters) {
  return <Suspense fallback={<p>Loading orders…</p>}><Board {...props}/></Suspense>;
}
