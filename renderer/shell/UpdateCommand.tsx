import { useEffect, useState } from "react";
import { Button } from "../components/common/Button";

/** The terminal command and a button that copies it through main (the page has no clipboard of its own). */
export function UpdateCommand({ command, autoFocus = false }: { command: string; autoFocus?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);
  const copy = () => {
    setFailed(false);
    window.app.invoke("clipboard:write", command).then(() => setCopied(true), (e: unknown) => { console.warn("clipboard:write failed:", e); setFailed(true); });
  };
  return (
    <div className="update-command">
      <code className="update-code" aria-label="Install command">{command}</code>
      <div className="update-command-row">
        <Button variant="quiet" icon="clipboard" onClick={copy} data-autofocus={autoFocus ? "" : undefined}>Copy command</Button>
        <span className="update-command-note" role="status">
          {copied ? "Copied. Paste it into a terminal." : failed ? "Could not copy. Select the command and copy it by hand." : ""}
        </span>
      </div>
    </div>
  );
}
