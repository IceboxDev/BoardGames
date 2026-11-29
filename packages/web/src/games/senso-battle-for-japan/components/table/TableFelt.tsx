import { INDIGO_FELT, TableFelt as OvalFelt } from "../../../../components/card-table";
import type { TableLayout } from "./table-geometry";

/** The oval cloth on its lacquered rim. Purely decorative. */
export default function TableFelt({ layout }: { layout: TableLayout }) {
  return <OvalFelt layout={layout} palette={INDIGO_FELT} />;
}
