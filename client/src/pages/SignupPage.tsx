import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AuthAlert, AuthField, AuthLayout, authLinkClass } from "@/components/AuthLayout";

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function SignupPage() {
  useDocumentTitle("Sign Up");
  const { signup } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [successEmail, setSuccessEmail] = useState("");
  const [devVerificationUrl, setDevVerificationUrl] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    setDevVerificationUrl("");
    setDeliveryStatus("");

    const normalizedName = name.trim();
    if (!normalizedName) {
      setError("Name is required");
      return;
    }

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
      const result = await signup(email, password, normalizedName);
      setSuccessMessage(result.message);
      setSuccessEmail(result.email);
      setDevVerificationUrl(result.devVerificationUrl || "");
      setDeliveryStatus(result.emailDeliveryStatus || "");
      setPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Signup failed"));
    } finally {
      setLoading(false);
    }
  };

  if (successMessage) {
    return (
      <AuthLayout
        title="Check your inbox"
        description={
          <>
            We sent a verification link to{" "}
            <span className="font-medium text-zinc-800">{successEmail}</span>.
          </>
        }
        footer={
          <Link to="/login" className={authLinkClass}>
            Back to sign in
          </Link>
        }
      >
        <div className="space-y-3">
          <AuthAlert tone={deliveryStatus === "SENT" ? "success" : "info"}>
            {successMessage}
          </AuthAlert>
          {devVerificationUrl ? (
            <a href={devVerificationUrl} className="btn btn-secondary w-full">
              Open development verification link
            </a>
          ) : null}
          <Link
            to={`/verify-email?email=${encodeURIComponent(successEmail)}`}
            className="btn btn-primary h-10 w-full"
          >
            Resend verification email
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create an account"
      description="You'll verify your email before alerts start."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className={authLinkClass}>
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
        <AuthField
          label="Name"
          type="text"
          required
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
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
          required
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
        <AuthField
          label="Confirm password"
          type="password"
          required
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        <button type="submit" disabled={loading} className="btn btn-primary h-10 w-full">
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
