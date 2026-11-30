import { emailEnabled } from "@/lib/capabilities";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AuthAlert, AuthField, AuthLayout, authLinkClass } from "@/components/AuthLayout";

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function LoginPage() {
  useDocumentTitle("Login");
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      navigate("/");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Login failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      description="Track certificate expiry across all your domains."
      footer={
        emailEnabled ? (
          <>
            No account yet?{" "}
            <Link to="/signup" className={authLinkClass}>
              Create one
            </Link>
          </>
        ) : (
          "Contact your administrator for account access."
        )
      }
    >
      <form onSubmit={handleSubmit} className="grid gap-4">
        {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
        <AuthField
          label="Email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />
        <AuthField
          label="Password"
          type="password"
          placeholder="Enter your password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aside={
            emailEnabled && (
              <Link
                to="/forgot-password"
                className="text-[13px] font-normal text-zinc-500 hover:text-zinc-900"
              >
                Forgot password?
              </Link>
            )
          }
        />
        <button type="submit" disabled={loading} className="btn btn-primary h-10 w-full">
          {loading ? "Signing in…" : "Sign in"}
        </button>
        {emailEnabled && (
          <p className="text-center text-[13px] text-zinc-500">
            Didn&apos;t get the verification email?{" "}
            <Link
              to={`/verify-email${email ? `?email=${encodeURIComponent(email)}` : ""}`}
              className={authLinkClass}
            >
              Resend it
            </Link>
          </p>
        )}
      </form>
    </AuthLayout>
  );
}
