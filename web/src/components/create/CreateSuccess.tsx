import { Link } from "react-router";
import { JOIN_WINDOW_SECONDS } from "../../config/markets";
import { useToast } from "../../hooks/useToast";
import { formatDuration } from "../../lib/time";

export function CreateSuccess({ id, onAnother }: { id: number; onAnother: () => void }) {
  const toast = useToast();
  const url = `${window.location.origin}/wager/${id}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Couldn't copy. Open the wager and copy the address bar.");
    }
  }

  return (
    <div className="card">
      <div className="ok-head">
        <i className="ti ti-circle-check" aria-hidden="true" />
        <span className="lbl">WAGER CREATED</span>
      </div>
      <p className="ok-title">Wager #{id} is open.</p>
      <p className="ok-sub">Joins close in {formatDuration(JOIN_WINDOW_SECONDS)}.</p>
      <div className="linkbox">
        <span className="m linkbox-url">{url.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="b linkbox-btn" onClick={copy}>
          <i className="ti ti-copy" aria-hidden="true" />
          Copy link
        </button>
      </div>
      <div className="actions">
        <Link className="b g" to={`/wager/${id}`}>
          View wager
        </Link>
        <button type="button" className="b g" onClick={onAnother}>
          Create another
        </button>
      </div>
    </div>
  );
}
