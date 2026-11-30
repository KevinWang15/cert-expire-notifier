import { useEffect } from "react";
const APP_TITLE = "Cert Expire Notifier";

export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  }, [title]);
}
