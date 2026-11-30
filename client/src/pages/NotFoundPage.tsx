import { Link } from "react-router-dom";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

export function NotFoundPage() {
  useDocumentTitle("Not Found");

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 text-center">
      <p className="text-sm font-medium text-zinc-500">404</p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight text-zinc-950">Page not found</h1>
      <p className="mt-2 text-sm text-zinc-500">This page doesn&apos;t exist or was moved.</p>
      <Link className="btn btn-secondary mt-6" to="/">
        Back to dashboard
      </Link>
    </div>
  );
}
