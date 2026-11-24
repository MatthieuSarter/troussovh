import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export interface CopyBlockProps {
  text: string;
  /** When set, also offer to download the text as a file of this name. */
  downloadName?: string;
  testId?: string;
}

/** A block of text to hand over (credentials file, command), with Copy and optional Download buttons. */
export function CopyBlock({ text, downloadName, testId }: CopyBlockProps) {
  const { t } = useTranslation();
  const pre = useRef<HTMLPreElement>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      // No clipboard access (e.g. denied permission): select the text so Ctrl+C works.
      const selection = globalThis.getSelection();
      if (pre.current !== null && selection !== null) {
        selection.selectAllChildren(pre.current);
      }
      setStatus("failed");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName ?? "download.txt";
    link.click();
    // Revoking at once can cancel the download in some browsers: give it time to start.
    setTimeout(() => URL.revokeObjectURL(url), 200);
  }

  return (
    <div className="copy-block">
      <pre ref={pre} data-testid={testId}>
        {text}
      </pre>
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => void copy()}>
          {status === "copied" ? t("copy.copied") : t("copy.copy")}
        </button>
        {downloadName !== undefined && (
          <button type="button" className="btn" onClick={download}>
            {t("copy.download", { name: downloadName })}
          </button>
        )}
      </div>
      {status === "failed" && (
        <p className="error" role="alert">
          {t("copy.failed")}
        </p>
      )}
    </div>
  );
}
