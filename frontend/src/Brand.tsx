import { Icon } from './Icon';

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Icon name="bank" />
      </span>
      <div>
        <strong>Credit Copilot</strong>
        <small>Delta Commercial Bank · fictional</small>
      </div>
    </div>
  );
}
