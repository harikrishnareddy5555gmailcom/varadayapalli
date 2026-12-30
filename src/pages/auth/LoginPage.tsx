import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Phone, Lock, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import varadayapalliLogo from '@/assets/varadayapalli-logo.png';
import { toast } from 'sonner';

const LoginPage: React.FC = () => {
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { signIn, user, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/feed';

  // Once auth resolves and user is active, navigate away
  useEffect(() => {
    if (!authLoading && user) {
      if (profile?.status === 'pending') {
        navigate('/pending-approval', { replace: true });
      } else if (profile?.status === 'active') {
        navigate(redirectTarget, { replace: true });
      }
    }
  }, [authLoading, user, profile, navigate, redirectTarget]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = mobile.trim();
    const isEmail = cleanId.includes('@');
    const digits = cleanId.replace(/\D/g, '');
    const normalizedMobile = digits.length > 10 ? digits.slice(-10) : digits;

    if (!isEmail && normalizedMobile.length !== 10) {
      toast.error('Please enter a valid 10-digit mobile number');
      return;
    }
    setLoading(true);
    const identifierToSend = isEmail ? cleanId : normalizedMobile;
    const { error } = await signIn(identifierToSend, password);
    setLoading(false);
    if (error) {
      const msg = (error.message || '').toLowerCase();
      if (
        msg.includes('invalid login credentials') ||
        msg.includes('invalid_grant') ||
        msg.includes('invalid credential')
      ) {
        toast.error('Invalid mobile number or password. Please check your credentials.');
      } else {
        toast.error(error.message || 'Invalid mobile number or password');
      }
    }
    // Navigation handled by the useEffect above once AuthContext resolves
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <img src={varadayapalliLogo} alt="Varadayapalli" className="w-20 h-20 mx-auto mb-4 drop-shadow-lg" />
          <h1 className="text-3xl font-bold text-foreground">వరదయపల్లి</h1>
          <p className="text-base text-muted-foreground font-medium">Varadayapalli</p>
          <p className="text-muted-foreground mt-1 text-sm">మన గ్రామం కోసం</p>
        </div>

        <div className="vcp-card p-8">
          <h2 className="text-xl font-bold text-foreground mb-1">Welcome Back</h2>
          <p className="text-muted-foreground text-sm mb-6">Sign in to your village community</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <Label htmlFor="mobile" className="text-sm font-medium">Mobile Number or Email</Label>
              <div className="relative mt-1.5">
                <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="mobile"
                  type="text"
                  placeholder="Enter 10-digit mobile number or email"
                  value={mobile}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.includes('@') || /[a-zA-Z]/.test(val)) {
                      setMobile(val.trim());
                    } else {
                      const digits = val.replace(/\D/g, '');
                      setMobile(digits.length > 10 ? digits.slice(-10) : digits);
                    }
                  }}
                  className="pl-9"
                  required
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="password" className="text-sm font-medium">Password</Label>
              <div className="relative mt-1.5">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 pr-10"
                  required
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground z-10"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <Link
                to={redirectTarget !== '/feed' ? `/forgot-password?redirect=${encodeURIComponent(redirectTarget)}` : '/forgot-password'}
                className="text-xs text-muted-foreground hover:text-primary transition-colors"
              >
                Forgot password?
              </Link>
            </div>

            <Button type="submit" className="w-full btn-primary-gradient" disabled={loading}>
              {loading ? (
                <><Loader2 size={16} className="mr-2 animate-spin" />Signing In...</>
              ) : (
                'Sign In'
              )}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-sm text-muted-foreground">
              Don't have an account?{' '}
              <Link
                to={redirectTarget !== '/feed' ? `/register?redirect=${encodeURIComponent(redirectTarget)}` : '/register'}
                className="text-primary font-semibold hover:underline"
              >
                Register
              </Link>
            </p>
          </div>

          <div className="mt-4 text-center">
            <Link to="/privacy" className="text-xs text-muted-foreground/80 hover:text-foreground underline">
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
