import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, GraduationCap, Lock, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { UserRole } from '../types';

function roleRedirectPath(role: UserRole) {
  if (role === 'ADMIN') return '/dashboard/admin';
  if (role === 'ARTISAN') return '/dashboard/artisan';
  if (role === 'STUDENT') return '/dashboard/student';
  return '/dashboard/buyer';
}

export function AuthPage() {
  const {
    user,
    authLoading,
    authReady,
    authError,
    loginWithCredentials,
    registerBuyer,
    registerStudent,
    loginWithGoogle,
    resetPassword,
  } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [signupType, setSignupType] = useState<'buyer' | 'student'>('buyer');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Account Sign Up fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [college, setCollege] = useState('');
  const [department, setDepartment] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('2nd Year');
  const [craftFocus, setCraftFocus] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const redirectTo = searchParams.get('redirect');

  useEffect(() => {
    if (authReady && user) {
      navigate(
        redirectTo && user.role === 'BUYER' ? redirectTo : roleRedirectPath(user.role),
        { replace: true }
      );
    }
  }, [authReady, user, navigate, redirectTo]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      const authed = await loginWithCredentials(identifier, password);
      navigate(redirectTo && authed.role === 'BUYER' ? redirectTo : roleRedirectPath(authed.role), {
        replace: true,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    try {
      const authed =
        signupType === 'student'
          ? await registerStudent({
              fullName,
              email,
              phone,
              password,
              college,
              department,
              yearOfStudy,
              craftFocus,
            })
          : await registerBuyer({ fullName, email, phone, password });
      navigate(redirectTo && authed.role === 'BUYER' ? redirectTo : roleRedirectPath(authed.role), {
        replace: true,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed.');
    }
  }

  async function handleGoogleLogin() {
    setErrorMsg('');
    try {
      const authed = await loginWithGoogle();
      if (authed?.role) {
        navigate(redirectTo && authed.role === 'BUYER' ? redirectTo : roleRedirectPath(authed.role), {
          replace: true,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In did not complete.');
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await resetPassword(forgotEmail);
      setForgotEmail('');
      setMode('login');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send password reset email.');
    }
  }

  function handleBack() {
    setErrorMsg('');
    if (mode !== 'login') {
      setMode('login');
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-4">
      <button
        type="button"
        onClick={handleBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#58635D] hover:text-[#1B3B2F] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{mode !== 'login' ? 'Back to Sign In' : 'Back'}</span>
      </button>

      <div className="bg-[#FFFFFF] border border-[#1B3B2F]/14 p-8 sm:p-10 space-y-6 shadow-sm">
        <div className="space-y-2 text-center">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            RUPANTARA Account Access
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
            {mode === 'login'
              ? 'Sign In to Your Account'
              : mode === 'signup'
                ? signupType === 'student'
                  ? 'Join Rupantara Campus Collective'
                  : 'Create Customer Account'
                : 'Reset Account Password'}
          </h1>
          <p className="text-xs text-[#58635D]">
            {mode === 'login'
              ? 'Sign in with your registered email and password. Your role-specific dashboard opens automatically.'
              : mode === 'signup'
                ? signupType === 'student'
                  ? 'Publish handmade campus creations with ₹0 listing fees and 0% commission.'
                  : 'Save AI designs, manage your wishlist, and track handcrafted orders.'
                : 'Enter your registered email address to receive a Firebase password reset link.'}
          </p>
        </div>

        {(errorMsg || authError) && (
          <div className="p-3.5 bg-[#B85A3F]/10 border border-[#B85A3F]/30 text-xs text-[#97462F]">
            {errorMsg || authError}
          </div>
        )}

        {!authReady && (
          <div className="py-6 text-center space-y-2">
            <div className="w-5 h-5 mx-auto border-2 border-[#1B3B2F] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-[#58635D]">Checking your saved session...</p>
          </div>
        )}

        {authReady && mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#1C2420]">Email Address</span>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#58635D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                />
              </div>
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#1C2420]">Password</span>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setMode('forgot');
                  }}
                  className="text-xs text-[#B85A3F] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#58635D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-11 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#1B3B2F] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] transition-colors"
            >
              {authLoading ? 'Signing In...' : 'Sign In'}
            </button>

            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#1B3B2F]/12" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-[#FFFFFF] px-3 text-[#58635D]">or</span>
              </div>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-2.5 border border-[#1B3B2F]/25 bg-[#F8F7F4] text-[#1C2420] text-sm font-medium hover:bg-[#F1EFEA] transition-colors"
            >
              Continue with Google
            </button>

            <p className="text-center text-xs text-[#58635D] pt-2">
              New to RUPANTARA?{' '}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setMode('signup');
                }}
                className="text-[#1B3B2F] font-semibold hover:underline"
              >
                Create an account
              </button>
            </p>
          </form>
        )}

        {authReady && mode === 'signup' && (
          <form onSubmit={handleSignUp} className="space-y-4">
            {/* Public Sign-Up Toggle: Customer vs Student Creator (No Admin/Artisan buttons) */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F1EFEA] border border-[#1B3B2F]/12">
              <button
                type="button"
                onClick={() => setSignupType('buyer')}
                className={`py-2 text-xs font-medium transition-colors ${
                  signupType === 'buyer'
                    ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                    : 'text-[#58635D] hover:text-[#1C2420]'
                }`}
              >
                Customer Account
              </button>
              <button
                type="button"
                onClick={() => setSignupType('student')}
                className={`py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                  signupType === 'student'
                    ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                    : 'text-[#58635D] hover:text-[#1C2420]'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-[#C8A253]" />
                <span>Student Creator (0% Fee)</span>
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#1C2420]">Full Name</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#1C2420]">Email Address</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#1C2420]">Phone Number</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98610 XXXXX"
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                />
              </label>
            </div>

            {signupType === 'student' && (
              <div className="space-y-3 p-4 bg-[#F8F7F4] border border-[#1B3B2F]/15">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C2420]">College / University *</span>
                  <input
                    type="text"
                    required
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    placeholder="e.g., MSCB University, Baripada"
                    className="w-full px-3.5 py-2 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#1C2420]">Department</span>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Fine Arts / Design"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#1C2420]">Year</span>
                    <select
                      value={yearOfStudy}
                      onChange={(e) => setYearOfStudy(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm"
                    >
                      <option>1st Year</option>
                      <option>2nd Year</option>
                      <option>3rd Year</option>
                      <option>Final Year</option>
                      <option>Postgraduate</option>
                    </select>
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#1C2420]">What Do You Craft?</span>
                  <input
                    type="text"
                    value={craftFocus}
                    onChange={(e) => setCraftFocus(e.target.value)}
                    placeholder="Canvas totes, clay earrings, Sabai coasters..."
                    className="w-full px-3.5 py-2 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm"
                  />
                </label>
                <p className="text-[11px] text-[#1B3B2F] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>0% Rupantara commission — keep 100% of your listed product price.</span>
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#1C2420]">Password</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full pl-3.5 pr-10 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#1B3B2F] transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#1C2420]">Confirm Password</span>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-3.5 pr-10 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm focus:outline-none focus:border-[#1B3B2F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    title={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#1B3B2F] transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] transition-colors"
            >
              {signupType === 'student' ? (
                <GraduationCap className="w-4 h-4 text-[#C8A253]" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
              {authLoading
                ? 'Creating Account...'
                : signupType === 'student'
                  ? 'Create Student Creator Studio'
                  : 'Create Customer Account'}
            </button>

            <p className="text-center text-xs text-[#58635D]">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setMode('login');
                }}
                className="text-[#1B3B2F] font-semibold hover:underline"
              >
                Sign in here
              </button>
            </p>
          </form>
        )}

        {authReady && mode === 'forgot' && (
          <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#1C2420]">Registered Email</span>
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] transition-colors disabled:opacity-60"
            >
              {authLoading ? 'Sending Reset Link...' : 'Send Password Reset Email'}
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setMode('login');
              }}
              className="w-full text-xs text-[#B85A3F] hover:underline"
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
