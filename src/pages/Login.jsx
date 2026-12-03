import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { User, Lock, LogIn, AlertCircle, Eye, EyeOff } from 'lucide-react';
import useAuthManagementStore, { useAuthStore } from '@/store/authManagementStore';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ThemeToggle from '@/components/ThemeToggle';
import { clearAccessToken, isApiModeEnabled } from '@/api/client';
import {
  applyLocalDevAuthBypass,
  isLocalDevAuthBypassEnabled,
} from '@/utils/localDevAuthBypass';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Blocks browser autofill until the user focuses a field
  const [allowAutofill, setAllowAutofill] = useState(false);
  // Return to the exact page (incl. ?tab=&emp=… query) the user was on before login.
  const fromLoc = location.state?.from;
  const from = fromLoc?.pathname
    ? `${fromLoc.pathname}${fromLoc.search || ''}${fromLoc.hash || ''}`
    : '/dashboard';

  useEffect(() => {
    // TODO(deploy): remove localhost login bypass
    if (isLocalDevAuthBypassEnabled()) {
      applyLocalDevAuthBypass(useAuthManagementStore.setState);
      navigate(from, { replace: true });
      return;
    }
    // Stale API token can make "logged out" pages still fire 401 refreshes
    if (isApiModeEnabled()) {
      try {
        clearAccessToken();
      } catch {
        /* ignore */
      }
    }
    // Always start blank — never prefill email/password or hints
    setEmail('');
    setPassword('');
  }, [from, navigate]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');

    const emailTrim = String(email || '').trim();
    const passwordTrim = String(password || '').replace(/^\s+|\s+$/g, '');
    if (!emailTrim || !passwordTrim) {
      setError('Email and password are required.');
      return;
    }

    setBusy(true);
    try {
      const loggedIn = await login(emailTrim, passwordTrim);
      if (loggedIn) {
        toast.success('Login Successful!');
        navigate(from, { replace: true });
      } else {
        setError('Invalid email or password. Please try again.');
        toast.error('Login Failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPin = () => {
    toast.warning('Contact Head Office for PIN reset.', {
      icon: <AlertCircle className="text-amber-500" />,
      duration: 5000,
    });
  };

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-dark-background flex items-center justify-center p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Card className="w-full max-w-md">
        <div className="text-center mb-6">
          <img
            src="https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhUspgoCiiYzdVTGXzZ_eGuIJ4DFg467VMmQwkaQgCwek_y_BYYegfR67o1gk2bXxPaWd6VhJoR-7npqySIzyK8IV7EY67YDAgviRmXwOA5FzauC4kmjeqe4C-y9Du6u5aOsZiPvRBv0xnoKb6Pi5KGlDs3KxoeyMT5oQYY5ffMBD9s412M4KrDevShgOw/s320/logo.png"
            alt="Malwa CRM Logo"
            className="mx-auto h-16 w-auto"
          />
          <h2 className="mt-4 text-2xl font-bold text-brand-dark dark:text-dark-text">
            Welcome to Malwa CRM
          </h2>
        </div>
        <form
          className="space-y-4"
          onSubmit={handleLogin}
          autoComplete="off"
          data-lpignore="true"
          data-1p-ignore="true"
        >
          {/* Dummy fields soak up browser autofill */}
          <input
            type="text"
            name="prevent_autofill_user"
            autoComplete="username"
            tabIndex={-1}
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', height: 0, width: 0, opacity: 0 }}
          />
          <input
            type="password"
            name="prevent_autofill_pass"
            autoComplete="current-password"
            tabIndex={-1}
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', height: 0, width: 0, opacity: 0 }}
          />

          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-dark-text-secondary">
              User ID / Email
            </label>
            <div className="relative mt-1">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
              <input
                type="email"
                name="crm_login_email"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="email"
                readOnly={!allowAutofill}
                onFocus={() => setAllowAutofill(true)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder=""
                className="w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red bg-transparent dark:text-dark-text dark:border-gray-600"
                required
              />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-dark-text-secondary">
              PIN / Password
            </label>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                name="crm_login_password"
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                readOnly={!allowAutofill}
                onFocus={() => setAllowAutofill(true)}
                placeholder=""
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-12 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-red bg-transparent dark:text-dark-text dark:border-gray-600"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>
          {error && <p className="text-sm text-red-600 text-center">{error}</p>}
          <div className="pt-2">
            <Button type="submit" className="w-full" disabled={busy}>
              <LogIn className="h-5 w-5 mr-2" /> {busy ? 'Signing in…' : 'Login'}
            </Button>
          </div>
          <div className="text-center">
            <Button type="button" variant="ghost" onClick={handleForgotPin}>
              Forgot PIN?
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};

export default Login;
