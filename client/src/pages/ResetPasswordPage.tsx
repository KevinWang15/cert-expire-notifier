import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "@/lib/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AuthAlert, AuthField, AuthLayout, authLinkClass } from "@/components/AuthLayout";

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function ResetPasswordPage() {
  useDocumentTitle("Reset Password");
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(token ? "" : "Reset token is missing. Request a new link.");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }

    setLoading(true);
    try {
      const data = await api.post<{ message: string }>("/auth/reset-password", {
        token,
        password,
      });
      setMessage(data.message);
      setPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Failed to reset password"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      description="Reset links work once and expire after a short time."
      footer={
        <Link to={message ? "/login" : "/forgot-password"} className={authLinkClass}>
          {message ? "Sign in" : "Request a new link"}
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
        {message ? <AuthAlert tone="success">{message}</AuthAlert> : null}
        <AuthField
          label="New password"
          type="password"
          required
          autoComplete="new-password"
          disabled={!token || !!message}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="At least 8 characters"
        />
        <AuthField
          label="Confirm password"
          type="password"
          required
          autoComplete="new-password"
          disabled={!token || !!message}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
        <button
          type="submit"
          disabled={loading || !token || !!message}
          className="btn btn-primary h-10 w-full"
        >
          {loading ? "Saving…" : "Reset password"}
        </button>
      </form>
    </AuthLayout>
  );
}
