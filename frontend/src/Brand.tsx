/** The bank's logo with the product wordmark. */
export function Brand({ size = 'normal' }: { size?: 'normal' | 'large' }) {
  return (
    <div className={`brand ${size}`}>
      <img src="/logo.png" alt="" className="brand-logo" />
      <div>
        <span className="wordmark">Credit Copilot</span>
        <small>Delta Commercial Bank</small>
      </div>
    </div>
  );
}
