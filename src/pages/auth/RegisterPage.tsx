import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Phone, Lock, User, Loader2, MapPin, Mail } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/services/supabaseService';
import { getVillageSummaries } from '@/services/villageDataService';
import varadayapalliLogo from '@/assets/varadayapalli-logo.png';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const GENDER_OPTIONS = [
  { value: 'Male', label: '👨 Male' },
  { value: 'Female', label: '👩 Female' },
  { value: 'Prefer not to say', label: '🤐 Prefer not to say' },
];

const RegisterPage: React.FC = () => {
  const [form, setForm] = useState({
    fullName: '',
    mobileNumber: '',
    email: '',
    password: '',
    confirmPassword: '',
    gender: '',
    villageId: '',
  });

  const [villages, setVillages] = useState<any[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/feed';

  // 🔥 LOAD VILLAGES
  useEffect(() => {
    const loadVillages = async () => {
      try {
        const data = await getVillageSummaries();
        setVillages(data);

        // Auto select if only one village
        if (data && data.length === 1) {
          setForm(prev => ({ ...prev, villageId: data[0].id }));
        }
      } catch (err) {
        console.warn('Failed to load villages for registration:', err);
      }
    };
    loadVillages();
  }, []);


  const isFormFilled = Boolean(
    form.fullName.trim() &&
    form.mobileNumber.trim() &&
    String(form.villageId).trim() &&
    form.gender.trim() &&
    form.email.trim() &&
    form.password.trim() &&
    form.confirmPassword.trim()
  );

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(p => ({ ...p, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = form.email.trim().toLowerCase();

    if (!form.fullName) return toast.error('Enter your name');
    if (form.mobileNumber.length !== 10) return toast.error('Enter valid 10 digit mobile number');
    if (!email) return toast.error('Email is required for password reset');
    if (!form.gender) return toast.error('Select gender');
    if (!form.villageId) return toast.error('Select village');

    if (form.password.length < 6) {
      return toast.error('Password must be at least 6 characters');
    }

    if (form.password !== form.confirmPassword) {
      return toast.error('Passwords do not match');
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return toast.error('Invalid email');
    }

    setLoading(true);

    const { error } = await signUp({
      fullName: form.fullName,
      mobileNumber: form.mobileNumber,
      email,
      password: form.password,
      gender: form.gender,
      villageId: form.villageId, // ✅ IMPORTANT
    });

    setLoading(false);

    if (error) {
      toast.error(error.message || 'Registration failed');
    } else {
      toast.success('Account created! Waiting for admin approval');
      navigate('/pending-approval');
    }
  };

  return (
    <div className="min-h-screen flex bg-background">
      
      {/* LEFT PANEL */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-primary to-purple-600 flex-col items-center justify-center p-12 text-white">
        <img src={varadayapalliLogo} className="w-28 h-28 mb-6" />
        <h1 className="text-4xl font-bold mb-2">వరదయపల్లి</h1>
        <p className="text-lg opacity-90">Connecting Villages</p>
      </div>

      {/* RIGHT PANEL */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">

          <div className="bg-card border border-border rounded-2xl shadow-lg p-6">

            <h2 className="text-2xl font-bold text-foreground mb-1">
              Create Account
            </h2>

            <p className="text-muted-foreground text-sm mb-6">
              Join your village community
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">

              {/* NAME */}
              <div>
                <Label>Full Name</Label>
                <Input value={form.fullName} onChange={set('fullName')} />
              </div>

              {/* MOBILE */}
              <div>
                <Label>Mobile</Label>
                <Input
                  type="tel"
                  autoComplete="tel"
                  inputMode="numeric"
                  value={form.mobileNumber}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    setForm(p => ({
                      ...p,
                      mobileNumber: digits.length > 10 ? digits.slice(-10) : digits,
                    }));
                  }}
                />
              </div>

              {/* VILLAGE */}
              <div>
                <Label>Village</Label>
                <select
                  value={form.villageId}
                  onChange={(e) => setForm(p => ({ ...p, villageId: e.target.value }))}
                  className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                >
                  <option value="">Select village</option>
                  {villages.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* GENDER */}
              <div>
                <Label>Gender</Label>
                <div className="grid grid-cols-3 gap-2">
                  {GENDER_OPTIONS.map(g => (
                    <button
                      type="button"
                      key={g.value}
                      onClick={() => setForm(p => ({ ...p, gender: g.value }))}
                      className={cn(
                        'border rounded-lg py-2 text-xs',
                        form.gender === g.value
                          ? 'bg-primary text-white'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>

                {form.gender === 'Female' && (
                  <p className="text-xs mt-2 text-blue-500">
                    🔒 Your mobile number will be private
                  </p>
                )}
              </div>

              {/* EMAIL */}
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  autoComplete="email"
                  placeholder="your@email.com"
                  value={form.email}
                  onChange={set('email')}
                />
              </div>

              {/* PASSWORD */}
              <div>
                <Label>Password</Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                    onChange={set('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2 top-2 z-10"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {/* CONFIRM */}
              <div>
                <Label>Confirm Password</Label>
                <Input
                  type="password"
                  value={form.confirmPassword}
                  onChange={set('confirmPassword')}
                />
              </div>

              <Button className="w-full" disabled={loading || !isFormFilled}>
                {loading ? <Loader2 className="animate-spin" /> : 'Register'}
              </Button>

            </form>

            <p className="text-sm text-center mt-4">
              Already have account?{' '}
              <Link
                to={redirectTarget !== '/feed' ? `/login?redirect=${encodeURIComponent(redirectTarget)}` : '/login'}
                className="text-primary font-medium"
              >
                Login
              </Link>
            </p>

            <p className="text-xs text-center text-muted-foreground mt-3">
              By registering, you agree to our{' '}
              <Link to="/privacy" className="text-primary underline">
                Privacy Policy
              </Link>
            </p>

          </div>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
