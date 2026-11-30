import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { api } from "@/lib/api";
import { AuthAlert, AuthField, AuthLayout, authLinkClass } from "@/components/AuthLayout";

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function VerifyEmailPage() {
  useDocumentTitle("Verify Email");
  const { verifyEmail } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const submittedRef = useRef(false);
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    token ? "verifying" : "idle",
  );
  const [email, setEmail] = useState(searchParams.get("email") || "");
  const [message, setMessage] = useState(
    token ? "Verifying your email…" : "Enter your email to request a fresh verification link.",
  );
  const [devVerificationUrl, setDevVerificationUrl] = useState("");
  const [resendLoading, setResendLoading] = useState(false);

  useEffect(() => {
    if (!token || submittedRef.current) {
      return;
    }

    submittedRef.current = true;
    setStatus("verifying");
    verifyEmail(token)
      .then(() => {
        setStatus("verified");
        setMessage("Email verified. Opening your dashboard…");
        setTimeout(() => navigate("/", { replace: true }), 800);
      })
      .catch((err: unknown) => {
        setStatus("error");
        setMessage(getErrorMessage(err, "Verification link is invalid or expired"));
      });
  }, [navigate, token, verifyEmail]);

  const handleResend = async (event: FormEvent) => {
    event.preventDefault();
    setResendLoading(true);
    setDevVerificationUrl("");
    try {
      const data = await api.post<{ message: string; devVerificationUrl?: string }>(
        "/auth/resend-verification",
        { email },
      );
      setStatus("idle");
      setMessage(data.message);
      setDevVerificationUrl(data.devVerificationUrl || "");
    } catch (err: unknown) {
      setStatus("error");
      setMessage(getErrorMessage(err, "Failed to resend verification email"));
    } finally {
      setResendLoading(false);
    }
  };

  const isPositive = status === "verified" || (!!message && status === "idle" && !token);

  return (
    <AuthLayout
      title="Verify your email"
      description="Confirm your address to start receiving certificate alerts."
      footer={
        <>
          Already verified?{" "}
          <Link to="/login" className={authLinkClass}>
            Sign in
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        <AuthAlert
          tone={
            status === "verifying"
              ? "pending"
              : status === "error"
                ? "error"
                : isPositive
                  ? "success"
                  : "info"
          }
        >
          {message}
        </AuthAlert>
        {devVerificationUrl ? (
          <a href={devVerificationUrl} className="btn btn-secondary w-full">
            Open development verification link
          </a>
        ) : null}
        {status !== "verifying" && status !== "verified" ? (
          <form onSubmit={handleResend} className="space-y-4">
            <AuthField
              label="Email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
            <button type="submit" disabled={resendLoading} className="btn btn-primary h-10 w-full">
              {resendLoading ? "Sending…" : "Send verification link"}
            </button>
          </form>
        ) : null}
      </div>
    </AuthLayout>
  );
}
