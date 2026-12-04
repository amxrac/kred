export function FieldError({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="err" role="alert">
      <i className="ti ti-alert-circle" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}
