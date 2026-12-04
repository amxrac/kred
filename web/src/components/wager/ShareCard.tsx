import { useToast } from "../../hooks/useToast";

export function ShareCard({ id }: { id: number }) {
  const toast = useToast();
  const url = `${window.location.origin}/wager/${id}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy. Copy it from the address bar.");
    }
  }

  return (
    <div className="card flat tight">
      <span className="lbl">SHARE</span>
      <div className="linkbox">
        <span className="m linkbox-url">{url.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="b g linkbox-btn" onClick={copy}>
          <i className="ti ti-copy" aria-hidden="true" />
          Copy
        </button>
      </div>
    </div>
  );
}
