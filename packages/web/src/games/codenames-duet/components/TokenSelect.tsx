import { OptionControl } from "../../../components/setup";
import { MicroLabel } from "../../../components/ui";
import { tokenOptionField } from "./token-option";

export function TokenSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const field = tokenOptionField(value, onChange, disabled);
  return (
    <div className="flex flex-col items-center gap-1">
      <MicroLabel>{field.label}</MicroLabel>
      <OptionControl option={field} />
    </div>
  );
}
