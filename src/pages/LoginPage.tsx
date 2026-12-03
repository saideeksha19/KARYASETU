import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { BrandMark } from '../components/layout/Brand';

interface FieldErrors {
  email?: string;
  password?: string;
}

function readFieldErrors(error: ApiError): FieldErrors {
  const details = error.details;
  if (!details || Array.isArray(details) || 'retryAfterSeconds' in details) {
    return {};
  }
  const fields = details as Record<string, string[]>;
  return {
    email: fields.email?.[0],
    password: fields.password?.[0],
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return 'Too many sign-in attempts. Wait a moment before trying again.';
    }
    if (error.status === 401) {
      return 'That email and password combination was not recognised.';
    }
    if (error.status === 403) {
      return 'This account is not active. Contact your administrator.';
    }
    if (error.status >= 500) {
      return 'The workspace service is unavailable right now. Try again shortly.';
    }
    return error.message;
  }
  return 'The workspace service could not be reached. Check your connection and try again.';
}

export function LoginPage({
  onAuthenticated,
  onBack,
}: {
  onAuthenticated: () => Promise<void>;
  onBack: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextFieldErrors: FieldErrors = {};
    if (!email.trim()) nextFieldErrors.email = 'Enter your work email address.';
    if (!password) nextFieldErrors.password = 'Enter your password.';
    setFieldErrors(nextFieldErrors);
    setFormError(null);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSubmitting(true);
    try {
      await api.login(email.trim(), password);
      onAuthenticated();
    } catch (error) {
      if (error instanceof ApiError) {
        setFieldErrors(readFieldErrors(error));
      }
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[#F8F9FC] lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-[#101B35] px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(248,231,161,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(248,231,161,0.055) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 top-24 h-80 w-80 rounded-full bg-[#F2C94C]/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative">
          <div className="flex items-center gap-3">
            <BrandMark size={36} />
            <div>
              <span className="block font-display text-lg font-extrabold tracking-[0.15em]">
                KARYASETU
              </span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9FB0CC]">
                Workforce Intelligence
              </span>
            </div>
          </div>

          <h1 className="mt-16 max-w-md font-display text-4xl font-extrabold leading-[1.12]">
            One connected workspace for your workforce.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-[#C6D1E4]">
            Sign in to review employee capability, growth plans, workload balance
            and internal opportunity matches across your organisation.
          </p>

          <ul className="mt-10 space-y-3 text-sm text-[#C6D1E4]">
            {[
              'Eight connected workforce modules',
              'Role-based access enforced by the API',
              'Deterministic, auditable opportunity matching',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F2C94C]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative mt-16 flex items-center gap-2 text-[11px] font-semibold text-[#9FB0CC]">
          <ShieldCheck size={13} className="text-[#F2C94C]" aria-hidden="true" />
          Session cookies are HTTP-only. No tokens are stored in the browser.
        </p>
      </aside>

      {/* Form panel */}
      <main className="flex min-h-screen flex-col justify-center px-5 py-12 sm:px-10 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <button
            type="button"
            onClick={onBack}
            className="mb-10 inline-flex items-center gap-2 text-xs font-bold text-[#243B63] transition-colors hover:text-[#101B35]"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to homepage
          </button>

          <div className="lg:hidden">
            <div className="flex items-center gap-2.5">
              <BrandMark size={36} />
              <span className="font-display text-base font-extrabold tracking-[0.15em] text-[#101B35]">
                KARYASETU
              </span>
            </div>
          </div>

          <h2 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-[#101B35] sm:text-[2.15rem]">
            Sign in to your workspace
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#5A6982]">
            Use the account issued by your KARYASETU administrator.
          </p>

          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[#243B63]"
              >
                Work email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                placeholder="name@organization.com"
                className="w-full rounded-xl border border-[#D5DDEA] bg-white px-4 py-3 text-sm text-[#101B35] shadow-sm transition-colors placeholder:text-[#8B97AD] focus:border-[#243B63] focus:outline-none focus:ring-2 focus:ring-[#F2C94C]/40"
              />
              {fieldErrors.email ? (
                <p id="email-error" className="mt-1.5 text-xs font-semibold text-[#B42318]">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.12em] text-[#243B63]"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  placeholder="Your password"
                  className="w-full rounded-xl border border-[#D5DDEA] bg-white px-4 py-3 pr-12 text-sm text-[#101B35] shadow-sm transition-colors placeholder:text-[#8B97AD] focus:border-[#243B63] focus:outline-none focus:ring-2 focus:ring-[#F2C94C]/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#5A6982] transition-colors hover:bg-[#F8F9FC] hover:text-[#101B35]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {fieldErrors.password ? (
                <p id="password-error" className="mt-1.5 text-xs font-semibold text-[#B42318]">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            {formError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#F2C94C] bg-[#F8E7A1]/40 px-4 py-3 text-xs font-semibold leading-relaxed text-[#101B35]"
              >
                {formError}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#101B35] px-6 py-3.5 text-sm font-bold text-white shadow-[0_10px_30px_-12px_rgba(16,27,53,0.6)] transition-all hover:bg-[#243B63] disabled:opacity-70"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                <>
                  <LockKeyhole size={15} aria-hidden="true" />
                  Sign in
                  <ArrowRight size={15} className="text-[#F2C94C]" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-xs leading-relaxed text-[#5A6982]">
            Need access? Ask your KARYASETU administrator to issue an account or a
            password reset.
          </p>
        </div>
      </main>
    </div>
  );
}
