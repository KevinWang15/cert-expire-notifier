import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AuthAlert, AuthField, AuthLayout, authLinkClass } from "@/components/AuthLayout";

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function ForgotPasswordPage() {
  useDocumentTitle("Forgot Password");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [devResetUrl, setDevResetUrl] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setDevResetUrl("");
    setLoading(true);
    try {
      const data = await api.post<{ message: string; devResetUrl?: string }>(
        "/auth/forgot-password",
        { email },
      );
      setMessage(data.message);
      setDevResetUrl(data.devResetUrl || "");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Failed to request password reset"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter your account email and we'll send you a reset link."
      footer={
        <Link to="/login" className={authLinkClass}>
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
        {message ? <AuthAlert tone="success">{message}</AuthAlert> : null}
        {devResetUrl ? (
          <a href={devResetUrl} className="btn btn-secondary w-full">
            Open development reset link
          </a>
        ) : null}
        <AuthField
          label="Email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
        />
        <button type="submit" disabled={loading} className="btn btn-primary h-10 w-full">
          {loading ? "Sending…" : "Send reset link"}
        </button>
      </form>
    </AuthLayout>
  );
}
